import os
import secrets
from pathlib import Path


def _bool(v: str | None, default: bool = False) -> bool:
    if v is None:
        return default
    return v.strip().lower() in ("1", "true", "yes", "on")


class Settings:
    DATA_DIR = Path(os.getenv("DATA_DIR", "/data"))
    BASE_URL = os.getenv("BASE_URL", "http://localhost:8080").rstrip("/")

    # oidc  = Login per OpenID Connect (Entra ID, Authentik, Keycloak, Authelia, ...)
    # header = Benutzer kommt per Header vom Reverse-Proxy (z. B. Authentik/Authelia Forward-Auth)
    # none  = kein Login (nur zum Testen / rein lokal!)
    AUTH_MODE = os.getenv("AUTH_MODE", "oidc").lower()

    OIDC_DISCOVERY_URL = os.getenv("OIDC_DISCOVERY_URL", "")
    OIDC_CLIENT_ID = os.getenv("OIDC_CLIENT_ID", "")
    OIDC_CLIENT_SECRET = os.getenv("OIDC_CLIENT_SECRET", "")
    OIDC_SCOPES = os.getenv("OIDC_SCOPES", "openid email profile")
    OIDC_ALLOWED_EMAILS = [e.strip().lower() for e in os.getenv("OIDC_ALLOWED_EMAILS", "").split(",") if e.strip()]
    OIDC_ALLOWED_GROUPS = [g.strip() for g in os.getenv("OIDC_ALLOWED_GROUPS", "").split(",") if g.strip()]
    OIDC_GROUPS_CLAIM = os.getenv("OIDC_GROUPS_CLAIM", "groups")

    HEADER_USER = os.getenv("HEADER_USER", "X-Forwarded-Email")
    HEADER_NAME = os.getenv("HEADER_NAME", "X-Forwarded-Preferred-Username")

    MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "15"))
    COOKIE_SECURE = _bool(os.getenv("COOKIE_SECURE"), BASE_URL.startswith("https://"))
    SESSION_DAYS = int(os.getenv("SESSION_DAYS", "30"))

    def __init__(self):
        self.DATA_DIR.mkdir(parents=True, exist_ok=True)
        (self.DATA_DIR / "images").mkdir(exist_ok=True)
        secret = os.getenv("SESSION_SECRET")
        if not secret:
            f = self.DATA_DIR / ".session_secret"
            if not f.exists():
                f.write_text(secrets.token_urlsafe(48))
                f.chmod(0o600)
            secret = f.read_text().strip()
        self.SESSION_SECRET = secret


settings = Settings()
