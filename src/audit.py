"""Validate submissions and relay an email only through the configured SMTP."""
from dataclasses import dataclass
from datetime import datetime, timezone
from email.message import EmailMessage
from ipaddress import ip_address
import os
import re
import smtplib
import ssl
import uuid

from src.pages import CATALOG, CHANNELS, ROLE_ALIASES, selected_roles

MAIL_FROM = "neavos@neavos.ru"
LOCAL_MAIL_TO = "qa-recipient@example.test"
DEFAULT_CONSENT_REVISION = "draft-2026-12-04-v4"
SUBJECT = "neavos · заявка на аудит воронки"
EMAIL = re.compile(r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+")
TELEGRAM = re.compile(r"@?[A-Za-z][A-Za-z0-9_]{3,30}[A-Za-z0-9]")


VK = re.compile(r"(?:(?:https?://)?(?:www\.|m\.)?vk\.(?:com|ru)/)?(?:id[1-9][0-9]*|[A-Za-z0-9_][A-Za-z0-9_.-]{1,63})/?", re.I)
CONTACT_RULES = {
    "email": (EMAIL, "Укажите действующий адрес электронной почты."),
    "telegram": (TELEGRAM, "Укажите имя пользователя Telegram, например @username."),
    "vk": (VK, "Укажите ссылку или короткий адрес профиля ВКонтакте."),
}


def field(payload, key, limit):
    value = payload.get(key)
    return value.strip()[:limit + 1] if isinstance(value, str) else ""


def validate(payload):
    roles = payload.get("roles", [])
    valid_roles = isinstance(roles, list) and all(isinstance(item, str) for item in roles)
    selected = selected_roles(roles) if valid_roles else []
    normalized_roles = {ROLE_ALIASES.get(role, role) for role in roles} if valid_roles else set()
    values = {
        "name": field(payload, "name", 100), "company": field(payload, "company", 160),
        "task": field(payload, "task", 4000), "contact": field(payload, "contact", 254),
        "channel": field(payload, "channel", 20), "consent": field(payload, "consent", 3), "roles": selected,
    }
    error = ""
    if not 1 <= len(values["name"]) <= 100 or any(c in values["name"] for c in "\r\n"):
        error = "Укажите имя в пределах 100 символов."
    elif len(values["company"]) > 160 or any(c in values["company"] for c in "\r\n"):
        error = "Укажите название компании в пределах 160 символов."
    elif not 10 <= len(values["task"]) <= 4000:
        error = "Опишите задачу в 10–4000 символах."
    elif values["channel"] not in CHANNELS:
        error = "Выберите канал ответа."
    elif len(values["contact"]) > 254 or not CONTACT_RULES[values["channel"]][0].fullmatch(values["contact"]):
        error = CONTACT_RULES[values["channel"]][1]
    elif not valid_roles or len(normalized_roles) != len(selected):
        error = "Проверьте выбранные роли ИИ-отдела."
    elif values["consent"] != "yes":
        error = "Отметьте согласие на обработку данных для ответа на заявку."
    return values, error


@dataclass(frozen=True)
class MailSettings:
    host: str
    port: int
    mode: str
    username: str
    password: str
    to: str
    revision: str

    @classmethod
    def from_env(cls):
        host = os.environ.get("SMTP_HOST", "").strip()
        mode = os.environ.get("SMTP_MODE", "starttls").strip().lower()
        username = os.environ.get("SMTP_USERNAME", "").strip()
        password = os.environ.get("SMTP_PASSWORD", "")
        recipient = os.environ.get("MAIL_TO", LOCAL_MAIL_TO if mode == "plain" else "").strip()
        revision = os.environ.get("CONSENT_REVISION", DEFAULT_CONSENT_REVISION).strip()
        if not host or mode not in {"ssl", "starttls", "plain"} or not EMAIL.fullmatch(recipient) or not revision:
            raise ValueError("Invalid SMTP settings")
        if mode == "plain" and not is_loopback(host):
            raise ValueError("Plain SMTP is allowed only on loopback")
        if mode != "plain" and (not username or not password):
            raise ValueError("Domain SMTP requires credentials")
        port = int(os.environ.get("SMTP_PORT", {"ssl": "465", "starttls": "587", "plain": "1025"}[mode]))
        if not 1 <= port <= 65535:
            raise ValueError("Invalid SMTP port")
        return cls(host, port, mode, username, password, recipient, revision)


def is_loopback(host):
    if host == "localhost":
        return True
    try:
        return ip_address(host).is_loopback
    except ValueError:
        return False


def format_message(submission, request_id, settings):
    contact = submission["contact"]
    roles = [role["name"] for role in CATALOG if role["id"] == "base" or role["id"] in submission["roles"]]
    message = EmailMessage()
    message["Subject"] = SUBJECT
    message["From"] = MAIL_FROM
    message["To"] = settings.to
    message["Message-ID"] = f"<audit-{request_id}@neavos.ru>"
    if submission["channel"] == "email":
        message["Reply-To"] = contact
    timestamp = datetime.now(timezone.utc).isoformat(timespec="seconds")
    company = submission["company"] or "—"
    message.set_content(
        f'Имя: {submission["name"]}\nКомпания: {company}\n\n'
        f'Задача:\n{submission["task"]}\n\n'
        f'Канал ответа: {CHANNELS[submission["channel"]]}\nКонтакт: {contact}\n'
        f'Состав: {", ".join(roles)}\n\n'
        f'Согласие: да\nИдентификатор заявки: {request_id}\n'
        f'Дата и время (UTC): {timestamp}\nРедакция согласия: {settings.revision}\n'
    )
    return message


def deliver(submission, request_id):
    settings = MailSettings.from_env()
    tls = ssl.create_default_context()
    if settings.mode == "ssl":
        client = smtplib.SMTP_SSL(settings.host, settings.port, timeout=12, context=tls)
    else:
        client = smtplib.SMTP(settings.host, settings.port, timeout=12)
    try:
        if settings.mode == "starttls":
            client.starttls(context=tls)
        if settings.username:
            client.login(settings.username, settings.password)
        refused = client.send_message(format_message(submission, request_id, settings))
        if refused:
            raise smtplib.SMTPRecipientsRefused(refused)
    finally:
        client.close()


def normalize_id(candidate):
    try:
        return str(uuid.UUID(candidate)) if isinstance(candidate, str) else str(uuid.uuid4())
    except ValueError:
        return str(uuid.uuid4())
