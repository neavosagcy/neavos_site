from email import policy
from email.parser import BytesParser
import json
from threading import Thread
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen
import uuid

from build import build
from server import AuditServer
from src.audit import LOCAL_MAIL_TO, MAIL_FROM, SUBJECT
from src.pages import CATALOG
from tests.smtp_sink import Receiver


class AuditIntegration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        build()
        cls.sink = Receiver()
        cls.web = AuditServer(("127.0.0.1", 0))
        for service in (cls.sink, cls.web):
            Thread(target=service.serve_forever, daemon=True).start()
        cls.environ = patch.dict("os.environ", {
            "SMTP_HOST": "127.0.0.1", "SMTP_PORT": str(cls.sink.server_address[1]), "SMTP_MODE": "plain",
            "SMTP_USERNAME": "", "SMTP_PASSWORD": "", "MAIL_TO": LOCAL_MAIL_TO,
        })
        cls.environ.start()
        cls.base_url = f"http://127.0.0.1:{cls.web.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.environ.stop()
        for service in (cls.sink, cls.web):
            service.shutdown()
            service.server_close()

    def send(self, payload):
        request = Request(self.base_url + "/api/audit", data=json.dumps(payload).encode(),
                          headers={"Content-Type": "application/json"})
        try:
            with urlopen(request, timeout=5) as response:
                return response.status, json.load(response)
        except HTTPError as error:
            with error:
                return error.code, json.load(error)

    def payload(self, **overrides):
        return {
            "name": "Анна", "company": "Учебная студия",
            "task": "Проверка аудита. Теряются заявки после отправки КП.", "contact": "visitor@example.test",
            "channel": "email", "roles": ["hunter", "lead"], "consent": "yes", "requestId": str(uuid.uuid4()),
        } | overrides

    def test_delivery_metadata_and_idempotency(self):
        data = self.payload()
        initial = len(self.sink.messages)
        self.assertEqual(self.send(data), (200, {"ok": True, "error": ""}))
        self.assertEqual(self.send(data)[0], 200)
        self.assertEqual(len(self.sink.messages), initial + 1)
        sender, recipient, raw = self.sink.messages[-1]
        self.assertIn(MAIL_FROM.encode(), sender)
        self.assertIn(LOCAL_MAIL_TO.encode(), recipient)
        message = BytesParser(policy=policy.default).parsebytes(raw)
        self.assertEqual(message["Subject"], SUBJECT)
        self.assertEqual(message["From"], MAIL_FROM)
        self.assertEqual(message["To"], LOCAL_MAIL_TO)
        self.assertEqual(message["Reply-To"], data["contact"])
        for value in ("Имя: Анна", "Компания: Учебная студия", data["task"], data["contact"], "База, Хантер, Помощник РОПа", data["requestId"], "Согласие: да"):
            self.assertIn(value, message.get_content())

    def test_smtp_failure_allows_same_request_to_retry(self):
        data = self.payload(channel="telegram", contact="@qa_visitor")
        initial = len(self.sink.messages)
        self.sink.reject = True
        try:
            status, body = self.send(data)
            self.assertEqual(status, 503)
            self.assertFalse(body["ok"])
            self.assertEqual(len(self.sink.messages), initial)
        finally:
            self.sink.reject = False
        self.assertEqual(self.send(data)[0], 200)
        message = BytesParser(policy=policy.default).parsebytes(self.sink.messages[-1][2])
        self.assertIsNone(message["Reply-To"])
        self.assertIn("@qa_visitor", message.get_content())

    def test_server_validation_before_smtp(self):
        initial = len(self.sink.messages)
        for override in ({"name": " "}, {"company": "x" * 161}, {"consent": "no"}, {"contact": "bad\r\nheader"}, {"roles": ["unknown"]}, {"task": "коротко"}):
            self.assertEqual(self.send(self.payload(**override))[0], 422)
        self.assertEqual(len(self.sink.messages), initial)

    def test_vk_profile_is_delivered_as_contact(self):
        for contact in ("https://vk.com/id123456", "demo_profile"):
            status, body = self.send(self.payload(channel="vk", contact=contact))
            self.assertEqual((status, body["ok"]), (200, True))
            message = BytesParser(policy=policy.default).parsebytes(self.sink.messages[-1][2])
            self.assertIsNone(message["Reply-To"])
            self.assertIn("Канал ответа: ВКонтакте", message.get_content())
            self.assertIn(contact, message.get_content())
        status, _ = self.send(self.payload(channel="vk", contact="https://example.test/demo_profile"))
        self.assertEqual(status, 422)

    def test_form_route_restores_selected_roles(self):
        with urlopen(self.base_url + "/audit/?role=hunter&role=lead&role=account") as result:
            html = result.read().decode()
        self.assertIn('value="hunter" checked', html)
        self.assertIn('value="lead" checked', html)
        self.assertIn('value="farmer" checked', html)
        self.assertNotIn(LOCAL_MAIL_TO, html)

    def test_catalog_totals(self):
        self.assertEqual((CATALOG[0]["setup"], CATALOG[0]["monthly"]), (120000, 30000))
        self.assertEqual(sum(role["setup"] for role in CATALOG), 350000)
        self.assertEqual(sum(role["monthly"] for role in CATALOG), 115000)
