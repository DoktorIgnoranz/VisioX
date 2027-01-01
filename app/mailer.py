"""E-Mail-Versand (SMTP). Einstellungen werden in der Datenbank gespeichert und im Admin-Bereich gepflegt."""
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr, make_msgid

MAIL_KEYS = ("smtp_host", "smtp_port", "smtp_security", "smtp_user", "smtp_password", "smtp_from", "smtp_from_name")


def get_setting(db, key: str, default=None):
    r = db.execute("SELECT value FROM app_settings WHERE key=?", (key,)).fetchone()
    return r[0] if r and r[0] is not None else default


def set_setting(db, key: str, value):
    db.execute("INSERT INTO app_settings(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
               (key, value))


def mail_config(db) -> dict:
    cfg = {k: get_setting(db, k) for k in MAIL_KEYS}
    cfg["smtp_port"] = int(cfg["smtp_port"] or 587)
    cfg["smtp_security"] = cfg["smtp_security"] or "starttls"
    return cfg


def mail_configured(db) -> bool:
    c = mail_config(db)
    return bool(c["smtp_host"] and c["smtp_from"])


def send_mail(cfg: dict, to: str, subject: str, text: str, html: str | None = None):
    if not cfg.get("smtp_host") or not cfg.get("smtp_from"):
        raise RuntimeError("E-Mail-Versand ist nicht eingerichtet")
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = formataddr((cfg.get("smtp_from_name") or "VisioX", cfg["smtp_from"]))
    msg["To"] = to
    msg["Message-ID"] = make_msgid(domain=cfg["smtp_from"].split("@")[-1])
    msg.set_content(text)
    if html:
        msg.add_alternative(html, subtype="html")
    ctx = ssl.create_default_context()
    host, port, sec = cfg["smtp_host"], int(cfg["smtp_port"]), cfg["smtp_security"]
    if sec == "ssl":
        server = smtplib.SMTP_SSL(host, port, timeout=20, context=ctx)
    else:
        server = smtplib.SMTP(host, port, timeout=20)
    try:
        server.ehlo()
        if sec == "starttls":
            server.starttls(context=ctx)
            server.ehlo()
        if cfg.get("smtp_user"):
            server.login(cfg["smtp_user"], cfg.get("smtp_password") or "")
        server.send_message(msg)
    finally:
        try:
            server.quit()
        except Exception:
            pass


def html_mail(title: str, body_html: str) -> str:
    return f"""<!doctype html><html><body style="margin:0;background:#f4f5f7;font-family:Segoe UI,Arial,sans-serif;color:#1b1f24">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;border:1px solid #dde1e6">
<tr><td style="background:#1d3557;color:#fff;padding:16px 24px;border-radius:12px 12px 0 0;font-size:20px;font-weight:bold">VisioX</td></tr>
<tr><td style="padding:24px"><h2 style="margin-top:0;font-size:18px">{title}</h2>{body_html}</td></tr>
<tr><td style="padding:12px 24px;color:#667085;font-size:12px;border-top:1px solid #dde1e6">Made by Behle-Tech</td></tr>
</table></td></tr></table></body></html>"""
