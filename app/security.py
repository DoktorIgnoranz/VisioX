"""Passwort-Hashing (scrypt), TOTP (RFC 6238), Wiederherstellungscodes, Login-Drosselung."""
import base64
import hashlib
import hmac
import io
import secrets
import struct
import threading
import time
import urllib.parse

import qrcode
import qrcode.image.svg

_N, _R, _P = 2 ** 14, 8, 1


def hash_password(pw: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.scrypt(pw.encode(), salt=salt, n=_N, r=_R, p=_P, dklen=32)
    return f"scrypt${_N}${_R}${_P}${base64.b64encode(salt).decode()}${base64.b64encode(dk).decode()}"


def verify_password(pw: str, stored: str | None) -> bool:
    if not stored:
        # gleiche Rechenzeit wie bei echtem Hash -> keine Benutzer-Enumeration über Timing
        hashlib.scrypt(pw.encode(), salt=b"0" * 16, n=_N, r=_R, p=_P, dklen=32)
        return False
    try:
        _, n, r, p, salt, dk = stored.split("$")
        calc = hashlib.scrypt(pw.encode(), salt=base64.b64decode(salt), n=int(n), r=int(r), p=int(p),
                              dklen=len(base64.b64decode(dk)))
        return hmac.compare_digest(calc, base64.b64decode(dk))
    except Exception:
        return False


def password_problem(pw: str) -> str | None:
    if len(pw) < 10:
        return "Das Passwort muss mindestens 10 Zeichen lang sein."
    if pw.lower() == pw or pw.upper() == pw or not any(c.isdigit() for c in pw):
        return "Das Passwort braucht Groß- und Kleinbuchstaben sowie eine Ziffer."
    return None


# ------------------------------------------------------------------ TOTP
def new_totp_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")


def _hotp(secret: str, counter: int) -> str:
    key = base64.b32decode(secret + "=" * (-len(secret) % 8), casefold=True)
    h = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    o = h[-1] & 0x0F
    code = (struct.unpack(">I", h[o:o + 4])[0] & 0x7FFFFFFF) % 1_000_000
    return f"{code:06d}"


def totp_now(secret: str, t: float | None = None) -> str:
    return _hotp(secret, int((t or time.time()) // 30))


def verify_totp(secret: str, code: str, last_step: int = 0) -> int | None:
    """Gibt den genutzten Zeitschritt zurück (gegen Wiederverwendung) oder None."""
    code = "".join(c for c in (code or "") if c.isdigit())
    if len(code) != 6 or not secret:
        return None
    now = int(time.time() // 30)
    for step in (now - 1, now, now + 1):
        if step > last_step and hmac.compare_digest(_hotp(secret, step), code):
            return step
    return None


def otpauth_uri(secret: str, account: str, issuer: str) -> str:
    label = urllib.parse.quote(f"{issuer}:{account}")
    return f"otpauth://totp/{label}?" + urllib.parse.urlencode(
        {"secret": secret, "issuer": issuer, "algorithm": "SHA1", "digits": 6, "period": 30})


def qr_svg(data: str) -> str:
    img = qrcode.make(data, image_factory=qrcode.image.svg.SvgPathImage, border=2)
    buf = io.BytesIO()
    img.save(buf)
    svg = buf.getvalue().decode()
    return svg[svg.find("<svg"):]


# ------------------------------------------------------------------ Wiederherstellungscodes
def new_recovery_codes(n: int = 10) -> list[str]:
    alphabet = "abcdefghjkmnpqrstuvwxyz23456789"
    return ["-".join("".join(secrets.choice(alphabet) for _ in range(4)) for _ in range(2)) for _ in range(n)]


def hash_code(code: str) -> str:
    return hashlib.sha256(code.strip().lower().replace(" ", "").encode()).hexdigest()


# ------------------------------------------------------------------ Login-Drosselung
class Throttle:
    def __init__(self, max_fails: int = 5, window: int = 600):
        self.max_fails, self.window = max_fails, window
        self._fails: dict[str, list[float]] = {}
        self._lock = threading.Lock()

    def blocked(self, key: str, max_fails: int | None = None) -> bool:
        with self._lock:
            now = time.time()
            lst = [t for t in self._fails.get(key, []) if now - t < self.window]
            self._fails[key] = lst
            return len(lst) >= (max_fails or self.max_fails)

    def reset_prefix(self, prefix: str):
        with self._lock:
            for k in [k for k in self._fails if k.startswith(prefix)]:
                self._fails.pop(k, None)

    def fail(self, key: str):
        with self._lock:
            self._fails.setdefault(key, []).append(time.time())

    def reset(self, key: str):
        with self._lock:
            self._fails.pop(key, None)


throttle = Throttle()
