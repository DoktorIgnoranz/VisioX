import sqlite3
from .config import settings

DB_PATH = settings.DATA_DIR / "visiox.db"

SCHEMA = """
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY,
  subject TEXT UNIQUE NOT NULL,
  email TEXT,
  name TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS api_tokens(
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT,
  token_hash TEXT UNIQUE NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  last_used TEXT
);
CREATE TABLE IF NOT EXISTS trainings(
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  target_type TEXT NOT NULL,
  scoring TEXT NOT NULL DEFAULT 'ring',
  caliber REAL,
  location TEXT,
  weapon TEXT,
  notes TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ix_trainings_user ON trainings(user_id, date);
CREATE TABLE IF NOT EXISTS series(
  id INTEGER PRIMARY KEY,
  training_id INTEGER NOT NULL REFERENCES trainings(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 1,
  has_image INTEGER NOT NULL DEFAULT 0,
  calib TEXT,
  detect_info TEXT,
  manual_total REAL,
  manual_shots INTEGER,
  notes TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ix_series_training ON series(training_id);
CREATE TABLE IF NOT EXISTS hits(
  id INTEGER PRIMARY KEY,
  series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  x REAL NOT NULL,
  y REAL NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual'
);
CREATE INDEX IF NOT EXISTS ix_hits_series ON hits(series_id);
"""


def connect() -> sqlite3.Connection:
    con = sqlite3.connect(DB_PATH, check_same_thread=False, timeout=15)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    return con


def init_db():
    con = connect()
    con.execute("PRAGMA journal_mode = WAL")
    con.executescript(SCHEMA)
    con.commit()
    con.close()


def get_db():
    con = connect()
    try:
        yield con
        con.commit()
    finally:
        con.close()
