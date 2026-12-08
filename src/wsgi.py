"""WSGI entry point for shared hosting."""
from contextlib import contextmanager
from hashlib import sha256
from http import HTTPStatus
from ipaddress import ip_address
import json
import mimetypes
import os
import secrets
from pathlib import Path
import sqlite3
import sys
from smtplib import SMTPException
from time import time
from urllib.parse import parse_qs

from build import DIST
from src.audit import deliver, normalize_id, validate
from src.pages import audit_page

PAGES = {"/", "/sales/", "/agency/", "/audit/", "/privacy/"}
LIMIT = 32768
RETRY = "Почтовый сервер не подтвердил приём заявки. Данные сохранены, попробуйте ещё раз."
BAD_REQUEST = "Не удалось прочитать заявку. Проверьте поля и повторите отправку."
HEADERS = [
    ("X-Content-Type-Options", "nosniff"),
    ("Referrer-Policy", "strict-origin-when-cross-origin"),
    ("Content-Security-Policy", "default-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'"),
]


def response(start_response, status, body, content_type="text/html; charset=utf-8", headers=(), head=False):
    if isinstance(body, str):
        body = body.encode("utf-8")
    fields = HEADERS + [("Content-Type", content_type), ("Content-Length", str(len(body)))] + list(headers)
    start_response("{} {}".format(status, HTTPStatus(status).phrase), fields)
    return [b"" if head else body]


def database_path():
    return Path(os.environ.get("NEAVOS_STATE_DB", str(Path.home() / ".config" / "neavos" / "state.sqlite3")))


@contextmanager
def database():
    path = database_path()
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    db = sqlite3.connect(str(path), timeout=10)
    db.execute("PRAGMA busy_timeout = 10000")
    db.execute("CREATE TABLE IF NOT EXISTS requests (id TEXT PRIMARY KEY, digest TEXT, status TEXT, updated REAL)")
    db.execute("CREATE TABLE IF NOT EXISTS attempts (client TEXT, created REAL)")
    db.execute("CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL)")
    db.execute("INSERT OR IGNORE INTO settings VALUES ('salt', ?)", (secrets.token_hex(32),))
    db.commit()
    try:
        os.chmod(str(path), 0o600)
    except OSError:
        pass
    try:
        with db:
            yield db
    finally:
        db.close()


def send_audit(data, request_id, client):
    now = time()
    digest = sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()
    # REMOTE_ADDR comes from the hosting web server. Never trust a client-supplied forwarding header.
    try:
        client = str(ip_address(client))
    except ValueError:
        client = "unknown"
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("DELETE FROM requests WHERE updated < ?", (now - 1800,))
        db.execute("DELETE FROM attempts WHERE created < ?", (now - 600,))
        old = db.execute("SELECT digest, status, updated FROM requests WHERE id = ?", (request_id,)).fetchone()
        if old:
            if old[0] != digest:
                return 409, "Измените заявку и повторите отправку."
            if old[1] == "sent":
                return 200, ""
            if now - old[2] < 60:
                return 409, "Заявка ещё отправляется. Подождите и повторите попытку."
            # A worker may have died after SMTP accepted the message. Avoid silently sending it twice.
            return 409, "Не удалось подтвердить предыдущую отправку. Свяжитесь с нами напрямую."
        salt = db.execute("SELECT value FROM settings WHERE name = 'salt'").fetchone()[0]
        client_key = sha256((salt + client).encode()).hexdigest()
        count = db.execute("SELECT COUNT(*) FROM attempts WHERE client = ?", (client_key,)).fetchone()[0]
        if count >= 12:
            return 429, "Слишком много попыток. Попробуйте снова через несколько минут."
        db.execute("INSERT INTO attempts VALUES (?, ?)", (client_key, now))
        db.execute("INSERT INTO requests VALUES (?, ?, 'pending', ?)", (request_id, digest, now))
    try:
        deliver(data, request_id)
    except (SMTPException, OSError, ValueError) as error:
        print("SMTP: {}".format(type(error).__name__), file=sys.stderr, flush=True)
        with database() as db:
            db.execute("DELETE FROM requests WHERE id = ? AND status = 'pending'", (request_id,))
        return 503, RETRY
    with database() as db:
        db.execute("UPDATE requests SET status = 'sent', updated = ? WHERE id = ?", (time(), request_id))
    return 200, ""


def application(environ, start_response):
    path = environ.get("PATH_INFO", "/")
    method = environ.get("REQUEST_METHOD", "GET").upper()
    head = method == "HEAD"
    if method in ("GET", "HEAD"):
        if path in ("/consent", "/consent/"):
            return response(start_response, 308, "", headers=(("Location", "/privacy/"),), head=head)
        if path == "/audit/":
            query = parse_qs(environ.get("QUERY_STRING", ""), max_num_fields=24)
            return response(start_response, 200, audit_page({"roles": query.get("role", [])}),
                            headers=(("Cache-Control", "no-store"),), head=head)
        if path + "/" in PAGES:
            destination = path + "/"
            if environ.get("QUERY_STRING"):
                destination += "?" + environ["QUERY_STRING"]
            return response(start_response, 308, "", headers=(("Location", destination),), head=head)
        if path in PAGES:
            target = DIST / path.strip("/") / "index.html"
        elif path.startswith("/assets/"):
            root = (DIST / "assets").resolve()
            target = (DIST / path.lstrip("/")).resolve()
            if target != root and root not in target.parents:
                return response(start_response, 404, "Страница не найдена", head=head)
        else:
            return response(start_response, 404, "Страница не найдена", head=head)
        if not target.is_file():
            return response(start_response, 404, "Страница не найдена", head=head)
        content_type = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        if content_type.startswith("text/"):
            content_type += "; charset=utf-8"
        return response(start_response, 200, target.read_bytes(), content_type, head=head)
    if method != "POST" or path != "/api/audit":
        return response(start_response, 404, "Страница не найдена")
    kind = environ.get("CONTENT_TYPE", "").split(";", 1)[0].strip().lower()
    wants_json = kind == "application/json"
    data = {}
    try:
        size = int(environ.get("CONTENT_LENGTH") or "0")
        if not 0 < size <= LIMIT:
            raise ValueError()
        raw = environ["wsgi.input"].read(size).decode("utf-8")
        if wants_json:
            payload = json.loads(raw)
            if not isinstance(payload, dict):
                raise ValueError()
        elif kind == "application/x-www-form-urlencoded":
            fields = parse_qs(raw, keep_blank_values=True, max_num_fields=24)
            payload = {key: values[0] for key, values in fields.items()}
            payload["roles"] = fields.get("role", [])
        else:
            raise ValueError()
        data, error = validate(payload)
        if error:
            status = 422
        else:
            status, error = send_audit(data, normalize_id(payload.get("requestId")), environ.get("REMOTE_ADDR", ""))
    except (ValueError, RecursionError, UnicodeError):
        status, error = 400, BAD_REQUEST
    except (OSError, sqlite3.Error):
        status, error = 503, RETRY
    if wants_json:
        return response(start_response, status, json.dumps({"ok": not error, "error": error}, ensure_ascii=False),
                        "application/json; charset=utf-8", (("Cache-Control", "no-store"),))
    return response(start_response, status, audit_page(data, error=error, success=not error),
                    headers=(("Cache-Control", "no-store"),))
