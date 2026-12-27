"""Features, simulated training data, model training and prediction (cricket)."""
from . import config
from .lazy import Lazy

joblib, np, pd = Lazy("joblib"), Lazy("numpy"), Lazy("pandas")

MODEL_PATH = config.ROOT / "data" / "model.joblib"
TIERS = ["Developing", "Promising", "Advanced", "Elite"]
MIN_MATCHES = 5
FEATURES = {
    "batting": ["batting_average", "strike_rate", "consistency", "boundary_pct"],
    "bowling": ["economy", "bowling_average", "wickets_per_match"],
}
LOWER_IS_BETTER = {"economy", "bowling_average"}
LABELS = {
    "batting_average": "Batting average", "strike_rate": "Strike rate",
    "consistency": "Consistency", "boundary_pct": "Boundary runs %",
    "economy": "Economy rate", "bowling_average": "Bowling average",
    "wickets_per_match": "Wickets per match",
}


def features(matches):
    """Turn raw match rows into model inputs. Returns {discipline: {feature: value}}."""
    out = {}
    bat = [m for m in matches if m["balls"] > 0]
    if len(bat) >= MIN_MATCHES:
        runs = np.array([m["runs"] for m in bat], dtype=float)
        total = runs.sum()
        outs = sum(1 for m in bat if m["dismissed"])
        boundary = sum(4 * m["fours"] + 6 * m["sixes"] for m in bat)
        cv = runs.std() / runs.mean() if total else 0
        out["batting"] = {
            "batting_average": total / max(outs, 1),
            "strike_rate": 100 * total / sum(m["balls"] for m in bat),
            "consistency": 100 / (1 + cv) if total else 0.0,
            "boundary_pct": 100 * boundary / total if total else 0.0,
        }
    bowl = [m for m in matches if m["balls_bowled"] > 0]
    if len(bowl) >= MIN_MATCHES:
        balls = sum(m["balls_bowled"] for m in bowl)
        conceded = sum(m["runs_conceded"] for m in bowl)
        wickets = sum(m["wickets"] for m in bowl)
        out["bowling"] = {
            "economy": 6 * conceded / balls,
            "bowling_average": conceded / max(wickets, 1),
            "wickets_per_match": wickets / len(bowl),
        }
    return {d: {k: round(float(v), 2) for k, v in f.items()} for d, f in out.items()}


def simulate_match(rng, skill):
    """One T20-style match for a player of the given hidden skill (roughly -3..3)."""
    mean_runs = max(4.0, 22 + 9 * skill)
    runs = int(rng.gamma(np.clip(1.3 + 0.3 * skill, 0.6, 2.5), 1) * mean_runs
               / np.clip(1.3 + 0.3 * skill, 0.6, 2.5))
    rate = max(60.0, rng.normal(115 + 13 * skill, 18))
    balls = max(1, int(round(100 * runs / rate)) or int(rng.integers(1, 8)))
    share = np.clip(rng.normal(0.52 + 0.04 * skill, 0.12), 0, 0.85)
    sixes = int(runs * share * 0.35 // 6)
    fours = int((runs * share - 6 * sixes) // 4)
    balls_bowled = 24
    conceded = max(6, int(rng.normal(30 - 3.5 * skill, 6)))
    wickets = int(min(6, rng.poisson(max(0.15, 1.1 + 0.4 * skill))))
    return {"runs": runs, "balls": balls, "dismissed": int(rng.random() < 0.82),
            "fours": max(0, fours), "sixes": sixes, "balls_bowled": balls_bowled,
            "runs_conceded": conceded, "wickets": wickets}


def simulated_dataset(players=3000, seed=42):
    """Label = tier of the hidden skill; inputs = noisy stats that skill produced."""
    rng = np.random.default_rng(seed)
    rows = []
    for _ in range(players):
        skill = float(rng.normal())
        matches = [simulate_match(rng, skill) for _ in range(int(rng.integers(8, 61)))]
        row = {}
        for f in features(matches).values():
            row.update(f)
        row["skill"] = skill
        rows.append(row)
    frame = pd.DataFrame(rows)
    frame["tier"] = pd.qcut(frame.pop("skill"), 4, labels=TIERS).astype(str)
    return frame


def train(frame, source="simulated"):
    """Compare two models by cross-validation per discipline, keep the better one."""
    from sklearn.ensemble import RandomForestClassifier
    from sklearn.linear_model import LogisticRegression
    from sklearn.model_selection import cross_val_score, train_test_split
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler

    bundle = {"source": source, "models": {}}
    for discipline, cols in FEATURES.items():
        data = frame.dropna(subset=cols + ["tier"])
        x_train, x_test, y_train, y_test = train_test_split(
            data[cols], data["tier"], test_size=0.2, random_state=1, stratify=data["tier"])
        candidates = {
            "logistic_regression": make_pipeline(
                StandardScaler(), LogisticRegression(max_iter=2000)),
            "random_forest": RandomForestClassifier(
                n_estimators=150, min_samples_leaf=5, random_state=1),
        }
        scores = {n: float(cross_val_score(m, x_train, y_train, cv=5).mean())
                  for n, m in candidates.items()}
        best = max(scores, key=scores.get)
        model = candidates[best].fit(x_train, y_train)
        bundle["models"][discipline] = {
            "model": model, "name": best, "cv_accuracy": round(scores[best], 3),
            "test_accuracy": round(float(model.score(x_test, y_test)), 3),
            "reference": {c: np.sort(data[c].to_numpy()) for c in cols},
        }
    return bundle


def save(bundle):
    MODEL_PATH.parent.mkdir(exist_ok=True)
    joblib.dump(bundle, MODEL_PATH)


_bundle = None


def load():
    """Load the local model file, training it first if it does not exist."""
    global _bundle
    if _bundle is None:
        if MODEL_PATH.exists():
            _bundle = joblib.load(MODEL_PATH)  # only ever load files this app wrote
        else:
            _bundle = train(simulated_dataset())
            try:
                save(_bundle)
            except OSError:  # read-only host: keep the model in memory
                pass
    return _bundle


def percentile(reference, value, lower_is_better):
    pct = 100 * np.searchsorted(reference, value) / len(reference)
    return int(round(100 - pct if lower_is_better else pct))


def profile(matches):
    """ML prediction plus percentile strengths and weaknesses."""
    bundle = load()
    result = {"data_source": bundle["source"], "disciplines": {},
              "strengths": [], "weaknesses": []}
    for discipline, values in features(matches).items():
        entry = bundle["models"][discipline]
        model = entry["model"]
        probs = model.predict_proba(pd.DataFrame([values])[FEATURES[discipline]])[0]
        chances = {str(t): round(float(p), 3) for t, p in zip(model.classes_, probs)}
        metrics = []
        for name, value in values.items():
            pct = percentile(entry["reference"][name], value, name in LOWER_IS_BETTER)
            item = {"key": name, "label": LABELS[name], "value": value, "percentile": pct}
            metrics.append(item)
            if pct >= 65:
                result["strengths"].append(item)
            elif pct <= 40:
                result["weaknesses"].append(item)
        result["disciplines"][discipline] = {
            "tier": max(chances, key=chances.get), "probabilities": chances,
            "metrics": metrics, "model": entry["name"],
            "test_accuracy": entry["test_accuracy"],
        }
    return result
