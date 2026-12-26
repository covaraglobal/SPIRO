"""All settings come from environment variables (see .env.example)."""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def _load_env_file():
    path = ROOT / ".env"
    if not path.exists():
        return
    for line in path.read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"'))


_load_env_file()


def env(name, default=""):
    return os.environ.get(name, default)


def sqlite_path():
    """Vercel's disk is read-only except /tmp, and /tmp is wiped without notice."""
    if env("SQLITE_PATH"):
        return Path(env("SQLITE_PATH"))
    folder = Path("/tmp") if env("VERCEL") else ROOT / "data"
    folder.mkdir(parents=True, exist_ok=True)
    return folder / "spiro.db"


def temporary_storage():
    return bool(env("VERCEL")) and not env("DATABASE_URL")


def admin_emails():
    return {e.strip().lower() for e in env("ADMIN_EMAILS").split(",") if e.strip()}
