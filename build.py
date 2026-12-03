from pathlib import Path
import shutil

from src.pages import SOURCE, static_pages

DIST = Path(__file__).parent / "dist"


def build():
    DIST.mkdir(exist_ok=True)
    shutil.copytree(SOURCE / "static", DIST / "assets", dirs_exist_ok=True)
    shutil.copyfile(SOURCE / "deal.json", DIST / "assets" / "deal.json")
    for route, body in static_pages().items():
        target = DIST / route.strip("/") / "index.html"
        target.parent.mkdir(exist_ok=True)
        target.write_text(body, encoding="utf-8")


if __name__ == "__main__":
    build()
    print(f"Готово: {DIST}")
