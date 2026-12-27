"""SQLite by default; PostgreSQL / Supabase when DATABASE_URL is set."""
import sqlite3
import threading
import time
from contextlib import contextmanager

from . import config

SCHEMA = [
    """CREATE TABLE IF NOT EXISTS users (
        uid TEXT PRIMARY KEY, email TEXT, name TEXT, photo TEXT,
        age INTEGER, height_cm REAL, weight_kg REAL, playing_role TEXT)""",
    """CREATE TABLE IF NOT EXISTS matches (
        id {pk}, uid TEXT NOT NULL, match_date TEXT NOT NULL,
        runs INTEGER, balls INTEGER, dismissed INTEGER, fours INTEGER, sixes INTEGER,
        balls_bowled INTEGER, runs_conceded INTEGER, wickets INTEGER)""",
    """CREATE TABLE IF NOT EXISTS goals (
        id {pk}, uid TEXT NOT NULL, metric TEXT, horizon TEXT,
        baseline REAL, target REAL, due_date TEXT)""",
    """CREATE TABLE IF NOT EXISTS sport_analyses (
        uid TEXT, sport TEXT, created TEXT, body TEXT, PRIMARY KEY (uid, sport))""",
    """CREATE TABLE IF NOT EXISTS sessions (
        id {pk}, uid TEXT NOT NULL, sport TEXT NOT NULL, session_date TEXT NOT NULL,
        minutes INTEGER, rating INTEGER, result TEXT, score REAL, notes TEXT)""",
]


NEW_COLUMNS = [
    ("users", "sports", "TEXT DEFAULT '[]'"),
    ("users", "provider", "TEXT"),
    ("users", "email_verified", "INTEGER"),
    ("users", "first_seen", "TEXT"),
    ("users", "last_seen", "TEXT"),
    ("users", "blocked", "INTEGER DEFAULT 0"),
    ("goals", "sport", "TEXT DEFAULT 'Cricket'"),
]


def _is_postgres():
    return config.env("DATABASE_URL").startswith(("postgres://", "postgresql://"))


_local = threading.local()


def _postgres_connection():
    """Reuse this thread's connection: opening one per query costs several round trips."""
    import psycopg
    from psycopg.rows import dict_row
    conn = getattr(_local, "conn", None)
    if conn is not None and time.time() - _local.used > 20:  # may have been dropped while idle
        try:
            conn.execute("SELECT 1")
        except psycopg.Error:
            conn = None
    if conn is None or conn.closed or conn.broken:
        # prepare_threshold=None: Supabase's pooler does not support prepared statements
        conn = psycopg.connect(config.env("DATABASE_URL"), row_factory=dict_row,
                               prepare_threshold=None, autocommit=True, connect_timeout=10)
        _local.conn = conn
    _local.used = time.time()
    return conn


@contextmanager
def connect():
    if _is_postgres():
        yield _postgres_connection()
        return
    conn = sqlite3.connect(config.sqlite_path())
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def _sql(query):
    return query.replace("?", "%s") if _is_postgres() else query


def _is_current():
    """One cheap check, so an up-to-date database is not set up again on every cold start."""
    try:
        with connect() as c:
            for table in ("matches", "sessions", "sport_analyses"):
                c.execute(f"SELECT uid FROM {table} LIMIT 0")
            for table, column, _ in NEW_COLUMNS:
                c.execute(f"SELECT {column} FROM {table} LIMIT 0")
            if not _is_postgres():
                return True
            return c.execute(
                "SELECT COUNT(*) AS n FROM pg_class WHERE relrowsecurity AND relname IN "
                "('users','matches','goals','sessions','sport_analyses')").fetchone()["n"] >= 5
    except Exception as exc:
        if "does not exist" in str(exc) or "no such" in str(exc):
            return False
        raise


def init():
    if _is_current():
        return
    pk = "SERIAL PRIMARY KEY" if _is_postgres() else "INTEGER PRIMARY KEY AUTOINCREMENT"
    with connect() as c:
        for statement in SCHEMA:
            c.execute(statement.format(pk=pk))
    for table, column, kind in NEW_COLUMNS:
        _add_column(table, column, kind)
    if _is_postgres():  # block Supabase's public data API; the app connects as owner
        with connect() as c:
            for table in ("users", "matches", "goals", "sessions", "sport_analyses"):
                c.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")


def _add_column(table, column, kind):
    """Upgrade a database created by an earlier version."""
    with connect() as c:
        if _is_postgres():
            c.execute(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {column} {kind}")
        elif column not in {r[1] for r in c.execute(f"PRAGMA table_info({table})")}:
            c.execute(f"ALTER TABLE {table} ADD COLUMN {column} {kind}")


def query(sql, params=()):
    with connect() as c:
        return [dict(r) for r in c.execute(_sql(sql), params).fetchall()]


def one(sql, params=()):
    rows = query(sql, params)
    return rows[0] if rows else None


def execute(sql, params=()):
    with connect() as c:
        return c.execute(_sql(sql), params).rowcount
