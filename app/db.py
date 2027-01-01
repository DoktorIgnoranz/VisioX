import sqlite3
from .config import settings

DB_PATH = settings.DATA_DIR / "visiox.db"
_LEGACY = settings.DATA_DIR / "schiesstracker.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, subject TEXT UNIQUE NOT NULL, email TEXT, name TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS api_tokens(
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT, token_hash TEXT UNIQUE NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, last_used TEXT);
CREATE TABLE IF NOT EXISTS trainings(
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL, target_type TEXT NOT NULL, scoring TEXT NOT NULL DEFAULT 'ring', caliber REAL,
  location TEXT, weapon TEXT, notes TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS series(
  id INTEGER PRIMARY KEY, training_id INTEGER NOT NULL REFERENCES trainings(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 1, has_image INTEGER NOT NULL DEFAULT 0, calib TEXT, detect_info TEXT,
  manual_total REAL, manual_shots INTEGER, notes TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS hits(
  id INTEGER PRIMARY KEY, series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  x REAL NOT NULL, y REAL NOT NULL, source TEXT NOT NULL DEFAULT 'manual');
CREATE TABLE IF NOT EXISTS weapons(
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, manufacturer TEXT, model TEXT, category TEXT NOT NULL DEFAULT 'LW',
  caliber TEXT, caliber_mm REAL, default_target TEXT, default_distance REAL, serial TEXT, notes TEXT,
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS ammo(
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, manufacturer TEXT, caliber TEXT, bullet TEXT, stock INTEGER NOT NULL DEFAULT 0,
  min_stock INTEGER, notes TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS ammo_moves(
  id INTEGER PRIMARY KEY, ammo_id INTEGER NOT NULL REFERENCES ammo(id) ON DELETE CASCADE,
  delta INTEGER NOT NULL, reason TEXT, training_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
"""

# Spalten, die in späteren Versionen dazugekommen sind (automatische Migration bestehender Datenbanken)
MIGRATIONS = {
    "users": {
        "username": "TEXT", "password_hash": "TEXT", "is_admin": "INTEGER NOT NULL DEFAULT 0",
        "active": "INTEGER NOT NULL DEFAULT 1", "totp_secret": "TEXT", "totp_enabled": "INTEGER NOT NULL DEFAULT 0",
        "totp_last_step": "INTEGER NOT NULL DEFAULT 0", "recovery_codes": "TEXT",
        "must_change_pw": "INTEGER NOT NULL DEFAULT 0", "session_epoch": "INTEGER NOT NULL DEFAULT 0",
        "last_login": "TEXT", "settings": "TEXT",
    },
    "trainings": {
        "weapon_id": "INTEGER", "ammo_id": "INTEGER", "distance": "REAL", "category": "TEXT",
        "ammo_booked": "INTEGER NOT NULL DEFAULT 0",
    },
}

INDEXES = """
CREATE UNIQUE INDEX IF NOT EXISTS ux_users_username ON users(username COLLATE NOCASE) WHERE username IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_trainings_user ON trainings(user_id, date);
CREATE INDEX IF NOT EXISTS ix_trainings_weapon ON trainings(weapon_id);
CREATE INDEX IF NOT EXISTS ix_series_training ON series(training_id);
CREATE INDEX IF NOT EXISTS ix_hits_series ON hits(series_id);
CREATE INDEX IF NOT EXISTS ix_weapons_user ON weapons(user_id);
CREATE INDEX IF NOT EXISTS ix_ammo_user ON ammo(user_id);
CREATE INDEX IF NOT EXISTS ix_ammo_moves ON ammo_moves(ammo_id);
"""


def connect() -> sqlite3.Connection:
    # Autocommit: jede Änderung ist sofort gespeichert, bevor die Antwort beim Client ankommt
    con = sqlite3.connect(DB_PATH, check_same_thread=False, timeout=15, isolation_level=None)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    return con


def init_db():
    if not DB_PATH.exists() and _LEGACY.exists():
        _LEGACY.rename(DB_PATH)  # Datenbank der Vorversion übernehmen
    con = connect()
    con.execute("PRAGMA journal_mode = WAL")
    con.executescript(SCHEMA)
    for table, cols in MIGRATIONS.items():
        have = {r["name"] for r in con.execute(f"PRAGMA table_info({table})")}
        for col, typ in cols.items():
            if col not in have:
                con.execute(f"ALTER TABLE {table} ADD COLUMN {col} {typ}")
    con.executescript(INDEXES)
    con.commit()
    con.close()


def get_db():
    con = connect()
    try:
        yield con
    finally:
        con.close()
