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
CREATE TABLE IF NOT EXISTS weapon_care(
  id INTEGER PRIMARY KEY, weapon_id INTEGER NOT NULL REFERENCES weapons(id) ON DELETE CASCADE,
  date TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'cleaning', shots_total INTEGER NOT NULL DEFAULT 0, note TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS app_settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS reset_tokens(
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT UNIQUE NOT NULL, expires_at REAL NOT NULL, used INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS ammo_moves(
  id INTEGER PRIMARY KEY, ammo_id INTEGER NOT NULL REFERENCES ammo(id) ON DELETE CASCADE,
  delta INTEGER NOT NULL, reason TEXT, training_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
"""
SCHEMA += """
CREATE TABLE IF NOT EXISTS ranges(
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, address TEXT, range_code TEXT, max_distance REAL, notes TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS weapon_docs(
  id INTEGER PRIMARY KEY, weapon_id INTEGER NOT NULL REFERENCES weapons(id) ON DELETE CASCADE,
  name TEXT NOT NULL, mime TEXT, size INTEGER, kind TEXT DEFAULT 'other', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
"""
SCHEMA += """
CREATE TABLE IF NOT EXISTS disciplines(
  id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL,
  target_type TEXT, category TEXT, distance REAL, shots INTEGER, series_count INTEGER, time_limit INTEGER,
  scoring TEXT, notes TEXT);
CREATE TABLE IF NOT EXISTS goals(
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, title TEXT NOT NULL,
  metric TEXT NOT NULL, target REAL NOT NULL, discipline_id INTEGER, weapon_id INTEGER,
  start_date TEXT, due_date TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS groups(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS group_members(
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member', status TEXT NOT NULL DEFAULT 'invited', PRIMARY KEY(group_id, user_id));
CREATE TABLE IF NOT EXISTS events(
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, date TEXT NOT NULL,
  time TEXT, title TEXT NOT NULL, kind TEXT DEFAULT 'training', range_id INTEGER, notes TEXT);
CREATE TABLE IF NOT EXISTS sight_settings(
  id INTEGER PRIMARY KEY, weapon_id INTEGER NOT NULL REFERENCES weapons(id) ON DELETE CASCADE, date TEXT,
  distance REAL, elevation TEXT, windage TEXT, optic TEXT, ammo_id INTEGER, note TEXT);
CREATE TABLE IF NOT EXISTS audit_log(
  id INTEGER PRIMARY KEY, ts TEXT DEFAULT CURRENT_TIMESTAMP, actor_id INTEGER, actor TEXT, action TEXT,
  target TEXT, status INTEGER, ip TEXT);
CREATE TABLE IF NOT EXISTS passkeys(
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, cred_id TEXT UNIQUE NOT NULL,
  public_key BLOB NOT NULL, sign_count INTEGER DEFAULT 0, name TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  last_used TEXT);
CREATE TABLE IF NOT EXISTS calib_learn(
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, target_type TEXT,
  ratio REAL, dx REAL, dy REAL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS notif_sent(
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, key TEXT NOT NULL,
  sent_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(user_id, key));
"""
# Spalten, die in späteren Versionen dazugekommen sind (automatische Migration bestehender Datenbanken)
MIGRATIONS = {
    "users": {
        "username": "TEXT", "password_hash": "TEXT", "is_admin": "INTEGER NOT NULL DEFAULT 0",
        "active": "INTEGER NOT NULL DEFAULT 1", "totp_secret": "TEXT", "totp_enabled": "INTEGER NOT NULL DEFAULT 0",
        "totp_last_step": "INTEGER NOT NULL DEFAULT 0", "recovery_codes": "TEXT",
        "must_change_pw": "INTEGER NOT NULL DEFAULT 0", "session_epoch": "INTEGER NOT NULL DEFAULT 0",
        "last_login": "TEXT", "settings": "TEXT", "terms_version": "TEXT", "terms_accepted_at": "TEXT",
        "lang": "TEXT", "notify": "TEXT", "cal_token": "TEXT",
    },
    "trainings": {
        "weapon_id": "INTEGER", "ammo_id": "INTEGER", "distance": "REAL", "category": "TEXT",
        "ammo_booked": "INTEGER NOT NULL DEFAULT 0", "event_type": "TEXT NOT NULL DEFAULT 'training'",
        "event_name": "TEXT", "ammo_auto": "INTEGER NOT NULL DEFAULT 1", "range_id": "INTEGER", "discipline_id": "INTEGER", "outdoor": "INTEGER NOT NULL DEFAULT 0",
        "weather": "TEXT", "wind": "REAL", "temp": "REAL",
    },
    "series": {"scoring": "TEXT", "auto_calib": "TEXT"},
    "ranges": {"lat": "REAL", "lon": "REAL"},
    "weapons": {"purchase_date": "TEXT", "optics": "TEXT", "accessories": "TEXT",
                "initial_shots": "INTEGER NOT NULL DEFAULT 0", "clean_interval": "INTEGER",
                "loan": "INTEGER NOT NULL DEFAULT 0", "lender": "TEXT"},  # 5.0: Leihwaffen
    "ammo": {"lot": "TEXT", "price_per_round": "REAL", "reload": "INTEGER NOT NULL DEFAULT 0", "powder": "TEXT",
             "charge": "TEXT", "primer": "TEXT", "oal": "TEXT", "case_info": "TEXT"},
    "ammo_moves": {"cost": "REAL"},
    "api_tokens": {"expires_at": "TEXT"},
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
CREATE INDEX IF NOT EXISTS ix_weapon_care ON weapon_care(weapon_id);
CREATE INDEX IF NOT EXISTS ix_ranges_user ON ranges(user_id);
CREATE INDEX IF NOT EXISTS ix_events_user ON events(user_id, date);
CREATE INDEX IF NOT EXISTS ix_audit_ts ON audit_log(ts);
CREATE INDEX IF NOT EXISTS ix_goals_user ON goals(user_id);
CREATE INDEX IF NOT EXISTS ix_weapon_docs ON weapon_docs(weapon_id);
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
                if (table, col) == ("trainings", "ammo_auto"):
                    # bestehende Einträge: nur automatisch weiterführen, wenn bereits manuell abgebucht wurde
                    con.execute("UPDATE trainings SET ammo_auto = CASE WHEN ammo_booked > 0 THEN 1 ELSE 0 END")
    con.executescript(INDEXES)
    con.commit()
    con.close()
def get_db():
    con = connect()
    try:
        yield con
    finally:
        con.close()
