"""Passenger entry point for REG.RU. Keep the application directory outside the web root."""
import json
import os
from pathlib import Path
import sys

APP_ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(APP_ROOT))

# Set NEAVOS_CONFIG when the hosting control panel supports environment variables.
# The default is outside the public directory and outside the Git checkout.
config = Path(os.environ.get("NEAVOS_CONFIG", str(Path.home() / ".config" / "neavos" / "mail.json")))
if config.is_file():
    with config.open(encoding="utf-8") as file:
        settings = json.load(file)
    for name in ("SMTP_HOST", "SMTP_PORT", "SMTP_MODE", "SMTP_USERNAME", "SMTP_PASSWORD", "MAIL_TO", "CONSENT_REVISION"):
        if name in settings:
            os.environ.setdefault(name, str(settings[name]))

from src.wsgi import application
