"""SPIRO API.  Run:  uvicorn app.main:app --app-dir backend --reload"""
import csv
import io
import json
import logging
from datetime import date, datetime, timezone
from typing import Literal, Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, ValidationError, model_validator

from . import auth, coach, config, db, llm, ml, rag
from .sports import ML_SPORT, SPORTS

app = FastAPI(title="SPIRO")


def start_database():
    """Return None, or a safe explanation. Never returns the raw error: it can hold secrets."""
    try:
        db.init()
        return None
    except Exception as exc:  # keep the site up so the cause can be read
        logging.getLogger("spiro").exception("Database start failed")
        text = str(exc).lower()
        for needle, reason in (
                ("password authentication failed", "the database password is wrong"),
                ("tenant or user not found", "the user name in DATABASE_URL is wrong"),
                ("translate host", "the host name in DATABASE_URL was not found"),
                ("resolve", "the host name in DATABASE_URL was not found"),
                ("network is unreachable", "use the Transaction pooler string, not Direct"),
                ("assign requested address", "use the Transaction pooler string, not Direct"),
                ("timeout", "the database did not answer (is the project paused?)"),
                ("missing \"=\"", "DATABASE_URL is not a valid connection string"),
                ("invalid", "DATABASE_URL is not a valid connection string")):
            if needle in text:
                return reason
        return f"unexpected {type(exc).__name__} (see Vercel logs)"


db_error = start_database()


class ProfileIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    age: int = Field(ge=8, le=80)
    height_cm: float = Field(ge=90, le=240)
    weight_kg: float = Field(ge=20, le=200)
    playing_role: Literal["Batter", "Bowler", "All-rounder", "Not a cricketer"]


class MatchIn(BaseModel):
    match_date: date
    runs: int = Field(0, ge=0, le=500)
    balls: int = Field(0, ge=0, le=1000)
    dismissed: bool = False
    fours: int = Field(0, ge=0, le=100)
    sixes: int = Field(0, ge=0, le=80)
    balls_bowled: int = Field(0, ge=0, le=600)
    runs_conceded: int = Field(0, ge=0, le=500)
    wickets: int = Field(0, ge=0, le=10)

    @model_validator(mode="after")
    def check(self):
        if self.match_date > date.today():
            raise ValueError("match date is in the future")
        if 4 * self.fours + 6 * self.sixes > self.runs:
            raise ValueError("boundary runs exceed total runs")
        if self.runs and not self.balls:
            raise ValueError("balls faced is required when runs are scored")
        if not self.balls and not self.balls_bowled:
            raise ValueError("enter balls faced or balls bowled")
        return self


class CsvIn(BaseModel):
    csv: str = Field(max_length=200_000)


class ChatIn(BaseModel):
    question: str = Field(min_length=3, max_length=500)


class SportsIn(BaseModel):
    sports: list[str] = Field(min_length=1, max_length=20)


class SessionIn(BaseModel):
    sport: str
    session_date: date
    minutes: int = Field(ge=1, le=900)
    rating: int = Field(ge=1, le=10)
    result: Literal["", "Win", "Loss", "Draw"] = ""
    score: Optional[float] = Field(None, ge=-1_000_000, le=1_000_000)
    notes: str = Field("", max_length=500)


class GoalEditIn(BaseModel):
    target: float = Field(ge=0, le=1_000_000)
    due_date: date


class GoalIn(GoalEditIn):
    sport: str
    metric: str
    horizon: Literal["Short term", "Long term"]


class BlockIn(BaseModel):
    blocked: bool


def current_user(request: Request, authorization: Optional[str] = Header(None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Sign in required")
    host = request.client.host if request.client else ""
    try:
        who = auth.identify(authorization[7:], host)
    except auth.AuthError as exc:
        raise HTTPException(401, str(exc))
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    row = db.one(
        "INSERT INTO users (uid, email, name, photo, provider, email_verified, first_seen, "
        "last_seen) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT (uid) DO UPDATE SET "
        "email=excluded.email, photo=excluded.photo, provider=excluded.provider, "
        "email_verified=excluded.email_verified, last_seen=excluded.last_seen, "
        "first_seen=COALESCE(users.first_seen, excluded.first_seen) RETURNING blocked",
        (who["uid"], who["email"], who["name"], who["photo"], who["provider"],
         int(who["email_verified"]), now, now))
    who["admin"] = auth.is_admin(who)
    if not who["admin"] and row["blocked"]:
        raise HTTPException(403, "This account has been blocked by an administrator")
    return who


def require_admin(user):
    if not user["admin"]:
        raise HTTPException(403, "Admins only")


def public(player):
    return {**player, "sports": json.loads(player["sports"] or "[]")}


def player_or_403(uid: str, user: dict):
    """Players reach only their own record; admins reach every record."""
    if uid != user["uid"] and not user["admin"]:
        raise HTTPException(403, "Not allowed")
    player = db.one("SELECT * FROM users WHERE uid=?", (uid,))
    if not player:
        raise HTTPException(404, "Player not found")
    return player


def matches_of(uid):
    return db.query("SELECT * FROM matches WHERE uid=? ORDER BY match_date, id", (uid,))


def insert_match(uid, m: MatchIn):
    db.execute(
        "INSERT INTO matches (uid, match_date, runs, balls, dismissed, fours, sixes, "
        "balls_bowled, runs_conceded, wickets) VALUES (?,?,?,?,?,?,?,?,?,?)",
        (uid, m.match_date.isoformat(), m.runs, m.balls, int(m.dismissed), m.fours,
         m.sixes, m.balls_bowled, m.runs_conceded, m.wickets))


@app.get("/api/config")
def public_config():
    """Firebase web config is public by design; secret keys are never returned."""
    return {"firebase": {"apiKey": config.env("FIREBASE_API_KEY"),
                         "authDomain": config.env("FIREBASE_AUTH_DOMAIN"),
                         "projectId": config.env("FIREBASE_PROJECT_ID"),
                         "appId": config.env("FIREBASE_APP_ID")},
            "devAuth": config.env("DEV_AUTH") == "1" and not config.env("VERCEL"),
            "temporaryStorage": config.temporary_storage(), "dbError": db_error, "llm": llm.provider()}


@app.get("/api/me")
def me(user=Depends(current_user)):
    player = db.one("SELECT * FROM users WHERE uid=?", (user["uid"],))
    return {**public(player), "email_verified": user["email_verified"], "admin": user["admin"], "complete": player["age"] is not None}


@app.put("/api/players/{uid}/profile")
def save_profile(uid: str, body: ProfileIn, user=Depends(current_user)):
    player_or_403(uid, user)
    db.execute("UPDATE users SET name=?, age=?, height_cm=?, weight_kg=?, playing_role=? "
               "WHERE uid=?", (body.name, body.age, body.height_cm, body.weight_kg,
                               body.playing_role, uid))
    return {"ok": True}


@app.get("/api/sports")
def list_sports():
    return {"sports": SPORTS, "ml_sport": ML_SPORT}


@app.put("/api/players/{uid}/sports")
def save_sports(uid: str, body: SportsIn, user=Depends(current_user)):
    player_or_403(uid, user)
    chosen = sorted(set(body.sports))
    if any(s not in SPORTS for s in chosen):
        raise HTTPException(422, "Unknown sport")
    db.execute("UPDATE users SET sports=? WHERE uid=?", (json.dumps(chosen), uid))
    return {"sports": chosen}


def check_sport(sport):
    if sport not in SPORTS:
        raise HTTPException(422, "Unknown sport")


def sessions_of(uid, sport):
    return db.query("SELECT * FROM sessions WHERE uid=? AND sport=? ORDER BY session_date, id",
                    (uid, sport))


def metrics_of(uid, sport):
    """Current value of every goal metric for one sport."""
    if sport == ML_SPORT:
        result = ml.profile(matches_of(uid))
        return {m["key"]: m["value"]
                for d in result["disciplines"].values() for m in d["metrics"]}
    return coach.sport_metrics(sessions_of(uid, sport))


def labels_for(sport):
    return ml.LABELS if sport == ML_SPORT else coach.SPORT_LABELS


@app.get("/api/players/{uid}/dashboard")
def dashboard(uid: str, sport: str = ML_SPORT, user=Depends(current_user)):
    player = player_or_403(uid, user)
    check_sport(sport)
    current, labels = metrics_of(uid, sport), labels_for(sport)
    goals = db.query("SELECT * FROM goals WHERE uid=? AND sport=? ORDER BY id", (uid, sport))
    for g in goals:
        g["label"] = labels.get(g["metric"], g["metric"])
        g["current"] = current.get(g["metric"])
        g["progress"] = coach.progress(g, g["current"])
        g["drill"] = coach.DRILLS.get(g["metric"], "")
    saved = db.one("SELECT created, body FROM sport_analyses WHERE uid=? AND sport=?",
                   (uid, sport))
    out = {"player": public(player), "sport": sport, "goals": goals, "goal_metrics": labels,
           "analysis": {**json.loads(saved["body"]), "created": saved["created"]} if saved else None}
    if sport == ML_SPORT:
        matches = matches_of(uid)
        out.update(matches=matches, profile=ml.profile(matches), min_matches=ml.MIN_MATCHES)
    else:
        out.update(sessions=sessions_of(uid, sport), metrics=current)
    return out


@app.post("/api/players/{uid}/matches")
def add_match(uid: str, body: MatchIn, user=Depends(current_user)):
    player_or_403(uid, user)
    insert_match(uid, body)
    return {"added": 1}


@app.post("/api/players/{uid}/matches/csv")
def add_csv(uid: str, body: CsvIn, user=Depends(current_user)):
    player_or_403(uid, user)
    rows = list(csv.DictReader(io.StringIO(body.csv.lstrip("\ufeff").strip())))
    if not rows or len(rows) > 500:
        raise HTTPException(422, "CSV needs a header row and 1 to 500 matches")
    parsed = []
    for number, row in enumerate(rows, 2):
        try:
            parsed.append(MatchIn(**{k.strip(): v.strip() for k, v in row.items()
                                     if k and v and v.strip()}))
        except (ValidationError, AttributeError) as exc:
            raise HTTPException(422, f"Line {number} is invalid. Nothing was imported.") from exc
    for match in parsed:
        insert_match(uid, match)
    return {"added": len(parsed)}


@app.delete("/api/players/{uid}/matches/{match_id}")
def delete_match(uid: str, match_id: int, user=Depends(current_user)):
    player_or_403(uid, user)
    db.execute("DELETE FROM matches WHERE id=? AND uid=?", (match_id, uid))
    return {"ok": True}


@app.post("/api/players/{uid}/sessions")
def add_session(uid: str, body: SessionIn, user=Depends(current_user)):
    player_or_403(uid, user)
    check_sport(body.sport)
    if body.sport == ML_SPORT:
        raise HTTPException(422, "Cricket uses match entries")
    if body.session_date > date.today():
        raise HTTPException(422, "Session date is in the future")
    db.execute("INSERT INTO sessions (uid, sport, session_date, minutes, rating, result, score, "
               "notes) VALUES (?,?,?,?,?,?,?,?)",
               (uid, body.sport, body.session_date.isoformat(), body.minutes, body.rating,
                body.result, body.score, body.notes))
    return {"added": 1}


@app.delete("/api/players/{uid}/sessions/{session_id}")
def delete_session(uid: str, session_id: int, user=Depends(current_user)):
    player_or_403(uid, user)
    db.execute("DELETE FROM sessions WHERE id=? AND uid=?", (session_id, uid))
    return {"ok": True}


@app.post("/api/players/{uid}/analysis")
def run_analysis(uid: str, sport: str = ML_SPORT, user=Depends(current_user)):
    player = player_or_403(uid, user)
    check_sport(sport)
    if sport == ML_SPORT:
        result = ml.profile(matches_of(uid))
        if not result["disciplines"]:
            raise HTTPException(422, f"Add at least {ml.MIN_MATCHES} matches first")
        analysis = coach.analyse(result, player)
    else:
        sessions = sessions_of(uid, sport)
        if not sessions:
            raise HTTPException(422, "Add a session first")
        analysis = coach.analyse_sport(sport, coach.sport_metrics(sessions), sessions, player)
    db.execute("INSERT INTO sport_analyses (uid, sport, created, body) VALUES (?,?,?,?) "
               "ON CONFLICT (uid, sport) DO UPDATE SET created=excluded.created, body=excluded.body",
               (uid, sport, datetime.now(timezone.utc).date().isoformat(), json.dumps(analysis)))
    return analysis


def insert_goal(uid, sport, g):
    db.execute("INSERT INTO goals (uid, sport, metric, horizon, baseline, target, due_date) "
               "VALUES (?,?,?,?,?,?,?)", (uid, sport, g["metric"], g["horizon"], g["baseline"],
                                          g["target"], g["due_date"]))


@app.post("/api/players/{uid}/plan")
def make_plan(uid: str, sport: str = ML_SPORT, user=Depends(current_user)):
    player_or_403(uid, user)
    check_sport(sport)
    if sport == ML_SPORT:
        result = ml.profile(matches_of(uid))
        goals = coach.build_goals(result) if result["disciplines"] else []
    else:
        metrics = metrics_of(uid, sport)
        goals = coach.sport_goals(metrics) if metrics else []
    if not goals:
        raise HTTPException(422, "Not enough data for a new plan yet")
    db.execute("DELETE FROM goals WHERE uid=? AND sport=?", (uid, sport))
    for g in goals:
        insert_goal(uid, sport, g)
    return {"ok": True}


@app.post("/api/chat")
def chat(body: ChatIn, user=Depends(current_user)):
    return rag.answer(body.question)


@app.get("/api/admin/players")
def admin_players(user=Depends(current_user)):
    require_admin(user)
    out, by_player = [], {}
    for m in db.query("SELECT * FROM matches ORDER BY match_date, id"):
        by_player.setdefault(m["uid"], []).append(m)
    counts = {r["uid"]: r["n"] for r in
              db.query("SELECT uid, COUNT(*) AS n FROM sessions GROUP BY uid")}
    for p in db.query("SELECT * FROM users ORDER BY name"):
        matches = by_player.get(p["uid"], [])
        result = ml.profile(matches) if len(matches) >= ml.MIN_MATCHES else {"disciplines": {}}
        out.append({**public(p), "entries": len(matches) + counts.get(p["uid"], 0),
                    "admin": bool(p["email_verified"]) and p["email"] in config.admin_emails(),
                    "tiers": {d: v["tier"] for d, v in result["disciplines"].items()}})
    return out


def managed_player(uid, user):
    """A player an admin may block or delete: exists and is not an admin."""
    require_admin(user)
    player = player_or_403(uid, user)
    if uid == user["uid"] or player["email"] in config.admin_emails():
        raise HTTPException(422, "Admin accounts cannot be blocked or deleted here")
    return player


@app.put("/api/admin/players/{uid}/block")
def block_player(uid: str, body: BlockIn, user=Depends(current_user)):
    managed_player(uid, user)
    db.execute("UPDATE users SET blocked=? WHERE uid=?", (int(body.blocked), uid))
    return {"ok": True}


@app.delete("/api/admin/players/{uid}")
def delete_player(uid: str, user=Depends(current_user)):
    managed_player(uid, user)
    for table in ("matches", "sessions", "goals", "sport_analyses", "users"):
        db.execute(f"DELETE FROM {table} WHERE uid=?", (uid,))
    return {"ok": True}


@app.post("/api/admin/players/{uid}/goals")
def admin_add_goal(uid: str, body: GoalIn, user=Depends(current_user)):
    require_admin(user)
    player_or_403(uid, user)
    check_sport(body.sport)
    if body.metric not in labels_for(body.sport):
        raise HTTPException(422, "Unknown goal metric")
    insert_goal(uid, body.sport, {
        "metric": body.metric, "horizon": body.horizon, "target": body.target,
        "baseline": metrics_of(uid, body.sport).get(body.metric, 0),
        "due_date": body.due_date.isoformat()})
    return {"ok": True}


@app.put("/api/admin/goals/{goal_id}")
def admin_edit_goal(goal_id: int, body: GoalEditIn, user=Depends(current_user)):
    require_admin(user)
    if not db.execute("UPDATE goals SET target=?, due_date=? WHERE id=?",
                      (body.target, body.due_date.isoformat(), goal_id)):
        raise HTTPException(404, "Goal not found")
    return {"ok": True}


@app.delete("/api/admin/goals/{goal_id}")
def admin_delete_goal(goal_id: int, user=Depends(current_user)):
    require_admin(user)
    db.execute("DELETE FROM goals WHERE id=?", (goal_id,))
    return {"ok": True}


app.mount("/", StaticFiles(directory=config.ROOT / "frontend", html=True), name="frontend")
