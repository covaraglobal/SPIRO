"""SQLite by default; PostgreSQL / Supabase when DATABASE_URL is set."""
import sqlite3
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


@contextmanager
def connect():
    if _is_postgres():
        import psycopg
        from psycopg.rows import dict_row
        # prepare_threshold=None: Supabase's pooler does not support prepared statements
        conn = psycopg.connect(config.env("DATABASE_URL"), row_factory=dict_row,
                               prepare_threshold=None)
    else:
        conn = sqlite3.connect(config.sqlite_path())
        conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def _sql(query):
    return query.replace("?", "%s") if _is_postgres() else query


def init():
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
