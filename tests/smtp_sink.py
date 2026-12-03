"""Minimal loopback SMTP receiver for manual preview and integration checks."""
import argparse
from datetime import datetime, timezone
from pathlib import Path
from socketserver import StreamRequestHandler, ThreadingTCPServer
from threading import Lock


class Receiver(ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True

    def __init__(self, path=None, port=0):
        self.path = path
        self.messages = []
        self.reject = False
        self.delay = 0
        self.lock = Lock()
        super().__init__(("127.0.0.1", port), SMTPSession)

    def store(self, sender, recipient, message):
        with self.lock:
            self.messages.append((sender, recipient, message))
            if self.path:
                self.path.mkdir(exist_ok=True, parents=True)
                name = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%f.eml")
                (self.path / name).write_bytes(message)


class SMTPSession(StreamRequestHandler):
    def send(self, line):
        self.wfile.write(line + b"\r\n")

    def handle(self):
        from time import sleep

        self.send(b"220 loopback SMTP test receiver")
        sender, recipient = b"", b""
        while line := self.rfile.readline():
            command = line.strip()
            keyword = command.split(b" ", 1)[0].upper()
            if keyword in {b"EHLO", b"HELO", b"RSET", b"NOOP"}:
                self.send(b"250 loopback")
            elif keyword == b"MAIL":
                sender = command.partition(b":")[2]
                self.send(b"250 sender accepted")
            elif keyword == b"RCPT":
                recipient = command.partition(b":")[2]
                self.send(b"250 recipient accepted")
            elif keyword == b"DATA":
                self.send(b"354 end with a dot")
                body = bytearray()
                while message_line := self.rfile.readline():
                    if message_line == b".\r\n":
                        break
                    body.extend(message_line[1:] if message_line.startswith(b"..") else message_line)
                if self.server.delay:
                    sleep(self.server.delay)
                if self.server.reject or (self.server.path and (self.server.path / "reject").exists()):
                    self.send(b"451 test receiver refused message")
                else:
                    self.server.store(sender, recipient, bytes(body))
                    self.send(b"250 message accepted")
            elif keyword == b"QUIT":
                self.send(b"221 bye")
                return
            else:
                self.send(b"502 command unavailable")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=1025)
    parser.add_argument("--out", type=Path, default=Path("/tmp/neavos-web-mail"))
    args = parser.parse_args()
    with Receiver(args.out, args.port) as receiver:
        print(f"Тестовый SMTP: 127.0.0.1:{receiver.server_address[1]} → {args.out}", flush=True)
        try:
            receiver.serve_forever()
        except KeyboardInterrupt:
            pass
