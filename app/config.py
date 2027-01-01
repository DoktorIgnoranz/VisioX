import os
import secrets
from pathlib import Path


def _bool(v: str | None, default: bool = False) -> bool:
    if v is None or v.strip() == "":
        return default
    return v.strip().lower() in ("1", "true", "yes", "on", "ja")


def _list(name: str, lower: bool = False) -> list[str]:
    items = [e.strip() for e in os.getenv(name, "").split(",") if e.strip()]
    return [i.lower() for i in items] if lower else items


class Settings:
    APP_NAME = "VisioX"

    def __init__(self):
        self.DATA_DIR = Path(os.getenv("DATA_DIR", "/data"))
        self.BASE_URL = os.getenv("BASE_URL", "http://localhost:8080").rstrip("/")
        # app    = integrierte Benutzerverwaltung (+ optional SSO per OIDC, wenn konfiguriert)
        # header = Benutzer kommt per Header vom Reverse-Proxy (Forward-Auth)
        # none   = kein Login (nur zum Testen / rein lokal!)
        mode = os.getenv("AUTH_MODE", "app").lower()
        self.AUTH_MODE = "app" if mode == "oidc" else mode
        self.LOCAL_LOGIN = _bool(os.getenv("LOCAL_LOGIN"), True)
        self.REQUIRE_MFA = _bool(os.getenv("REQUIRE_MFA"), False)

        self.OIDC_DISCOVERY_URL = os.getenv("OIDC_DISCOVERY_URL", "")
        self.OIDC_CLIENT_ID = os.getenv("OIDC_CLIENT_ID", "")
        self.OIDC_CLIENT_SECRET = os.getenv("OIDC_CLIENT_SECRET", "")
        self.OIDC_SCOPES = os.getenv("OIDC_SCOPES", "openid email profile")
        self.OIDC_BUTTON = os.getenv("OIDC_BUTTON", "Mit SSO anmelden")
        self.OIDC_AUTO_CREATE = _bool(os.getenv("OIDC_AUTO_CREATE"), True)
        self.OIDC_ALLOWED_EMAILS = _list("OIDC_ALLOWED_EMAILS", lower=True)
        self.OIDC_ALLOWED_GROUPS = _list("OIDC_ALLOWED_GROUPS")
        self.OIDC_ADMIN_GROUPS = _list("OIDC_ADMIN_GROUPS")
        self.OIDC_GROUPS_CLAIM = os.getenv("OIDC_GROUPS_CLAIM", "groups")

        self.HEADER_USER = os.getenv("HEADER_USER", "X-Forwarded-Email")
        self.HEADER_NAME = os.getenv("HEADER_NAME", "X-Forwarded-Preferred-Username")

        self.MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "15"))
        self.COOKIE_SECURE = _bool(os.getenv("COOKIE_SECURE"), self.BASE_URL.startswith("https://"))
        self.SESSION_DAYS = int(os.getenv("SESSION_DAYS", "30"))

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

    @property
    def OIDC_ENABLED(self) -> bool:
        return self.AUTH_MODE == "app" and bool(self.OIDC_DISCOVERY_URL and self.OIDC_CLIENT_ID)


settings = Settings()
