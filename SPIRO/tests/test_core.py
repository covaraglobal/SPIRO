import sys
import time
from datetime import date
from pathlib import Path

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app import auth, coach, ml, rag  # noqa: E402


@pytest.fixture(autouse=True)
def no_keys(monkeypatch):
    for name in ("GEMINI_API_KEY", "GROQ_API_KEY", "DEV_AUTH"):
        monkeypatch.delenv(name, raising=False)


def player(skill, n=20):
    rng = ml.np.random.default_rng(1)
    return [ml.simulate_match(rng, skill) for _ in range(n)]


def test_strong_player_ranks_above_weak():
    strong, weak = ml.profile(player(2)), ml.profile(player(-2))
    order = ml.TIERS.index
    assert order(strong["disciplines"]["batting"]["tier"]) > order(weak["disciplines"]["batting"]["tier"])


def test_too_few_matches_gives_no_profile():
    assert ml.profile(player(0, n=3))["disciplines"] == {}


def test_goals_move_in_the_right_direction():
    for goal in coach.build_goals(ml.profile(player(-1)), today=date(2026, 1, 1)):
        down = goal["metric"] in ml.LOWER_IS_BETTER
        assert (goal["target"] < goal["baseline"]) == down
        assert coach.progress(goal, goal["baseline"]) == 0
        assert coach.progress(goal, goal["target"]) == 100


def test_retrieval_finds_the_right_note():
    hits = rag.search("How can I improve my batting consistency?")
    assert hits[0]["title"].endswith("Improving batting consistency")
    assert rag.search("quantum chromodynamics")== []


def test_firebase_token_checks(monkeypatch):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    monkeypatch.setenv("FIREBASE_PROJECT_ID", "demo")
    monkeypatch.setattr(auth, "_public_keys", lambda: {"k1": key.public_key()})

    def token(aud="demo", exp=3600):
        now = int(time.time())
        claims = {"sub": "u1", "email": "A@x.com", "email_verified": True, "aud": aud,
                  "iss": "https://securetoken.google.com/demo", "iat": now, "exp": now + exp}
        return jwt.encode(claims, key, algorithm="RS256", headers={"kid": "k1"})

    assert auth.verify_firebase_token(token())["email"] == "a@x.com"
    for bad in (token(aud="other"), token(exp=-10), "junk"):
        with pytest.raises(auth.AuthError):
            auth.verify_firebase_token(bad)


def test_demo_login_is_off_by_default_and_local_only(monkeypatch):
    with pytest.raises(auth.AuthError):
        auth.identify("dev:a@x.com", "127.0.0.1")
    monkeypatch.setenv("DEV_AUTH", "1")
    with pytest.raises(auth.AuthError):
        auth.identify("dev:a@x.com", "8.8.8.8")
