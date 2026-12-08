from concurrent.futures import ThreadPoolExecutor
from email import policy
from email.parser import BytesParser
from io import BytesIO
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
import unittest
from unittest.mock import patch
from urllib.parse import urlencode
import uuid
from wsgiref.util import setup_testing_defaults

from build import build
from src.wsgi import application
from tests.smtp_sink import Receiver


class PassengerIntegration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        build()
        cls.sink = Receiver()
        Thread(target=cls.sink.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.sink.shutdown()
        cls.sink.server_close()

    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        environ = patch.dict(os.environ, {
            "NEAVOS_STATE_DB": str(Path(self.temp.name) / "state.sqlite3"),
            "SMTP_HOST": "127.0.0.1",
            "SMTP_PORT": str(self.sink.server_address[1]),
            "SMTP_MODE": "plain",
            "SMTP_USERNAME": "",
            "SMTP_PASSWORD": "",
            "MAIL_TO": "qa-recipient@example.test",
        })
        environ.start()
        self.addCleanup(environ.stop)

    def call(self, path, method="GET", data=b"", content_type="application/json", query=""):
        env = {}
        setup_testing_defaults(env)
        env.update({
            "PATH_INFO": path, "QUERY_STRING": query, "REQUEST_METHOD": method,
            "CONTENT_TYPE": content_type, "CONTENT_LENGTH": str(len(data)),
            "REMOTE_ADDR": "198.51.100.10", "wsgi.input": BytesIO(data),
        })
        result = {}
        def start_response(status, headers):
            result.update(status=int(status.split()[0]), headers=dict(headers))
        result["body"] = b"".join(application(env, start_response))
        return result

    def test_delivery_retry_and_validation(self):
        request_id = str(uuid.uuid4())
        payload = {
            "name": "Анна", "company": "Учебная студия",
            "task": "Проверка аудита. Теряются заявки после отправки КП.",
            "contact": "visitor@example.test", "channel": "email",
            "roles": ["hunter", "lead"], "consent": "yes", "requestId": request_id,
        }
        body = json.dumps(payload).encode()
        before = len(self.sink.messages)
        self.sink.reject = True
        try:
            self.assertEqual(self.call("/api/audit", "POST", body)["status"], 503)
        finally:
            self.sink.reject = False
        self.assertEqual(self.call("/api/audit", "POST", body)["status"], 200)
        self.assertEqual(self.call("/api/audit", "POST", body)["status"], 200)
        self.assertEqual(len(self.sink.messages), before + 1)
        message = BytesParser(policy=policy.default).parsebytes(self.sink.messages[-1][2])
        self.assertEqual(message["From"], "neavos@neavos.ru")
        self.assertEqual(message["To"], "qa-recipient@example.test")
        self.assertEqual(message["Reply-To"], "visitor@example.test")
        self.assertIn("Хантер, Помощник РОПа", message.get_content())
        payload["consent"] = "no"
        self.assertEqual(self.call("/api/audit", "POST", json.dumps(payload).encode())["status"], 422)

    def test_parallel_duplicate_is_delivered_once(self):
        payload = {
            "name": "Анна", "company": "Учебная студия",
            "task": "Проверка одновременной отправки заявки",
            "contact": "visitor@example.test", "channel": "email",
            "roles": [], "consent": "yes", "requestId": str(uuid.uuid4()),
        }
        body = json.dumps(payload).encode()
        before = len(self.sink.messages)
        with ThreadPoolExecutor(max_workers=8) as pool:
            statuses = list(pool.map(lambda _: self.call("/api/audit", "POST", body)["status"], range(8)))
        self.assertIn(200, statuses)
        self.assertTrue(all(status in (200, 409) for status in statuses), statuses)
        self.assertEqual(len(self.sink.messages), before + 1)

    def test_routes_and_html_form(self):
        self.assertEqual(self.call("/")["status"], 200)
        self.assertEqual(self.call("/sales")["headers"]["Location"], "/sales/")
        self.assertEqual(self.call("/assets/../server.py")["status"], 404)
        self.assertIn(b'value="hunter" checked', self.call("/audit/", query="role=hunter")["body"])
        payload = urlencode({"name": "Анна", "company": "Учебная студия", "task": "Проверка заявки с сайта", "contact": "@qa_visitor",
                             "channel": "telegram", "role": "hunter", "consent": "yes"}).encode()
        result = self.call("/api/audit", "POST", payload, "application/x-www-form-urlencoded")
        self.assertEqual(result["status"], 200)
        self.assertIn("Заявка отправлена", result["body"].decode())
