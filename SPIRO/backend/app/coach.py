"""Written analysis and development goals built on top of the ML profile."""
import json
from datetime import date, timedelta

from . import llm, ml

SYSTEM = (
    "You are a cricket development coach. Use only the numbers given. "
    "Write plain text with these headings: Strengths, Weaknesses, Observations, "
    "Areas to improve, Development suggestions. Be specific and encouraging, under 300 words. "
    "Do not diagnose injuries or prescribe diets or weight targets. If the player is under 18, "
    "say training should be supervised by a coach or parent.")

DRILLS = {
    "batting_average": "Shot-selection nets: score each ball as a good or poor decision.",
    "strike_rate": "Strike rotation: in match simulation, aim to score off most balls.",
    "consistency": "Fix a pre-ball routine and a plan for your first 10 balls.",
    "boundary_pct": "Range hitting off throwdowns, keeping head still and balance at contact.",
    "economy": "Target bowling: hit a marked good-length area over after over.",
    "bowling_average": "Plan each over around one wicket-taking ball and a set field.",
    "wickets_per_match": "Practise one variation until it lands reliably.",
}


def fallback_text(result):
    def names(items):
        return ", ".join(f"{i['label']} ({i['value']})" for i in items) or "none stand out yet"
    lines = [f"{d.title()}: predicted tier {v['tier']}." for d, v in result["disciplines"].items()]
    lines += ["", "Strengths: " + names(result["strengths"]),
              "Weaknesses: " + names(result["weaknesses"]), "", "Development suggestions:"]
    lines += [f"- {DRILLS[i['key']]}" for i in result["weaknesses"]] or [
        "- Keep your current routine and log more matches."]
    return "\n".join(lines)


def analyse(result, player):
    """Only cricket numbers and body basics go to the LLM: no name, email or uid."""
    payload = {"age": player.get("age"), "height_cm": player.get("height_cm"),
               "weight_kg": player.get("weight_kg"), "role": player.get("playing_role"),
               "profile": result}
    text = llm.generate(SYSTEM, json.dumps(payload))
    if text:
        return {"text": text, "source": llm.provider()}
    return {"text": fallback_text(result), "source": "built-in rules"}


def build_goals(result, today=None):
    """Two goals (6 weeks, 6 months) for up to three of the weakest metrics."""
    today = today or date.today()
    metrics = [m for d in result["disciplines"].values() for m in d["metrics"]]
    weakest = sorted(metrics, key=lambda m: m["percentile"])[:3]
    goals = []
    for m in weakest:
        sign = -1 if m["key"] in ml.LOWER_IS_BETTER else 1
        for horizon, change, days in (("Short term", 0.07, 42), ("Long term", 0.18, 182)):
            goals.append({"metric": m["key"], "horizon": horizon, "baseline": m["value"],
                          "target": round(m["value"] * (1 + sign * change), 2),
                          "due_date": (today + timedelta(days=days)).isoformat()})
    return goals


def progress(goal, current):
    gap = goal["target"] - goal["baseline"]
    if current is None or gap == 0:
        return 0
    return int(max(0, min(100, 100 * (current - goal["baseline"]) / gap)))


SPORT_LABELS = {"avg_rating": "Average self-rating", "sessions_per_week": "Sessions per week",
                "avg_score": "Average score"}
SPORT_SYSTEM = SYSTEM.replace("cricket development coach", "sports development coach")


def sport_metrics(sessions, today=None):
    """Summary numbers for sports without an ML model. Uses the last 10 entries."""
    today = today or date.today()
    if not sessions:
        return {}
    recent = sessions[-10:]
    month_ago = (today - timedelta(days=28)).isoformat()
    out = {"avg_rating": round(sum(s["rating"] for s in recent) / len(recent), 2),
           "sessions_per_week": round(sum(s["session_date"] > month_ago for s in sessions) / 4, 2)}
    scores = [s["score"] for s in recent if s["score"] is not None]
    if scores:
        out["avg_score"] = round(sum(scores) / len(scores), 2)
    return out


def sport_goals(metrics, today=None):
    today = today or date.today()
    goals = []
    for horizon, days, rating, weekly in (("Short term", 42, 0.5, 0.5), ("Long term", 182, 1.5, 1)):
        due = (today + timedelta(days=days)).isoformat()
        for key, target in (("avg_rating", min(10, metrics["avg_rating"] + rating)),
                            ("sessions_per_week", min(6, metrics["sessions_per_week"] + weekly))):
            if target > metrics[key]:
                goals.append({"metric": key, "horizon": horizon, "baseline": metrics[key],
                              "target": round(target, 2), "due_date": due})
    return goals


def analyse_sport(sport, metrics, sessions, player):
    payload = {"sport": sport, "age": player.get("age"), "metrics": metrics,
               "recent_sessions": [{k: s[k] for k in ("session_date", "minutes", "rating",
                                                      "result", "score")} for s in sessions[-10:]]}
    text = llm.generate(SPORT_SYSTEM, json.dumps(payload))
    if text:
        return {"text": text, "source": llm.provider()}
    lines = [f"{sport}: summary of your recent sessions."]
    lines += [f"- {SPORT_LABELS[k]}: {v}" for k, v in metrics.items()]
    lines.append("Add a Gemini or Groq key for written coaching notes.")
    return {"text": "\n".join(lines), "source": "built-in rules"}
