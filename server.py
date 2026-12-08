import argparse
from collections import deque
from errno import EADDRINUSE
from hashlib import sha256
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
import os
import secrets
from smtplib import SMTPException
from threading import Lock
from time import monotonic
from urllib.parse import parse_qs, unquote, urlsplit

from build import DIST, build
from src.audit import deliver, normalize_id, validate
from src.pages import audit_page

PAGES = {"/", "/sales/", "/agency/", "/audit/", "/privacy/"}
LIMIT = 32768
RETRY = "Почтовый сервер не подтвердил приём заявки. Данные сохранены, попробуйте ещё раз."
MAX_REQUESTS = 12
WINDOW = 600


class AuditServer(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, address):
        self.lock = Lock()
        self.requests = {}
        self.sent = {}
        self.pending = set()
        self.salt = secrets.token_bytes(32)
        super().__init__(address, Handler)

    def send_audit(self, data, request_id, client):
        stamp = monotonic()
        client_key = sha256(self.salt + client.encode()).digest()
        digest = sha256(json.dumps(data, sort_keys=True).encode()).digest()
        with self.lock:
            self.sent = {key: value for key, value in self.sent.items() if stamp - value[1] < 1800}
            if request_id in self.sent:
                return (200, "") if self.sent[request_id][0] == digest else (409, "Измените заявку и повторите отправку.")
            if request_id in self.pending:
                return 409, "Заявка ещё отправляется. Подождите и повторите попытку."
            for key, times in tuple(self.requests.items()):
                while times and stamp - times[0] >= WINDOW:
                    times.popleft()
                if not times:
                    del self.requests[key]
            history = self.requests.setdefault(client_key, deque())
            if len(history) >= MAX_REQUESTS:
                return 429, "Слишком много попыток. Попробуйте снова через несколько минут."
            history.append(stamp)
            self.pending.add(request_id)
        try:
            deliver(data, request_id)
        except (SMTPException, OSError, ValueError) as error:
            print(f"SMTP: {type(error).__name__}", flush=True)
            return 503, RETRY
        else:
            with self.lock:
                self.sent[request_id] = (digest, monotonic())
            return 200, ""
        finally:
            with self.lock:
                self.pending.discard(request_id)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        # The request line and contact data are not written to a log.
        pass

    def respond(self, code, body, content_type="text/html; charset=utf-8", headers=()):
        if isinstance(body, str):
            body = body.encode()
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'")
        for key, value in headers:
            self.send_header(key, value)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        parsed = urlsplit(self.path)
        route = unquote(parsed.path)
        if route in ("/consent", "/consent/"):
            self.respond(308, "", headers=(("Location", "/privacy/"),))
            return
        if route == "/audit/":
            query = parse_qs(parsed.query)
            self.respond(200, audit_page({"roles": query.get("role", [])}), headers=(("Cache-Control", "no-store"),))
            return
        if route + "/" in PAGES:
            destination = route + "/"
            if parsed.query:
                destination += "?" + parsed.query
            self.respond(308, "", headers=(("Location", destination),))
            return
        if route in PAGES:
            target = DIST / route.strip("/") / "index.html"
        elif route.startswith("/assets/"):
            target = (DIST / route.lstrip("/")).resolve()
            if target != (DIST / "assets").resolve() and (DIST / "assets").resolve() not in target.parents:
                self.send_error(404)
                return
        else:
            self.send_error(404)
            return
        if not target.is_file():
            self.send_error(404)
            return
        content_type = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        self.respond(200, target.read_bytes(), content_type + ("; charset=utf-8" if content_type.startswith("text/") else ""))

    def do_POST(self):
        if self.path != "/api/audit":
            self.send_error(404)
            return
        kind = self.headers.get_content_type()
        wants_json = kind == "application/json"
        data = {}
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= LIMIT:
                raise ValueError
            raw = self.rfile.read(size).decode()
            if wants_json:
                payload = json.loads(raw)
                if not isinstance(payload, dict):
                    raise ValueError
            elif kind == "application/x-www-form-urlencoded":
                fields = parse_qs(raw, keep_blank_values=True, max_num_fields=24)
                payload = {key: values[0] for key, values in fields.items()}
                payload["roles"] = fields.get("role", [])
            else:
                raise ValueError
            data, error = validate(payload)
            if error:
                status = HTTPStatus.UNPROCESSABLE_ENTITY
            else:
                status, error = self.server.send_audit(data, normalize_id(payload.get("requestId")), self.client_address[0])
        except (ValueError, RecursionError):
            status, error = HTTPStatus.BAD_REQUEST, "Не удалось прочитать заявку. Проверьте поля и повторите отправку."
        headers = (("Cache-Control", "no-store"),)
        if wants_json:
            self.respond(status, json.dumps({"ok": not error, "error": error}, ensure_ascii=False),
                         "application/json; charset=utf-8", headers)
        else:
            self.respond(status, audit_page(data, error=error, success=not error), headers=headers)


def main():
    parser = argparse.ArgumentParser(description="Сервер сайта neavos")
    parser.add_argument("--host", default=os.environ.get("HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "4173")))
    parser.add_argument("--built", action="store_true", help="использовать готовый dist")
    args = parser.parse_args()
    if not args.built:
        build()
    try:
        server = AuditServer((args.host, args.port))
    except OSError as error:
        if error.errno != EADDRINUSE:
            raise
        parser.exit(1, f"Порт {args.port} на {args.host} уже занят. Проверьте запущенный предпросмотр или укажите свободный порт через --port.\n")
    with server:
        print(f"neavos: http://{args.host}:{server.server_port}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
