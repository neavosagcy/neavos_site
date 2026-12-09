from pathlib import Path
import shutil

from src.pages import SOURCE, static_pages

ROOT = Path(__file__).parent
DIST = ROOT / "dist"
VENDOR = {
    "gsap.min.js": "gsap/dist/gsap.min.js",
    "ScrollTrigger.min.js": "gsap/dist/ScrollTrigger.min.js",
    "lenis.mjs": "lenis/dist/lenis.mjs",
    "lenis.css": "lenis/dist/lenis.css",
    "three.min.js": "three/build/three.min.js",
    "vanta.fog.min.js": "vanta/dist/vanta.fog.min.js",
    "lenis-LICENSE.txt": "lenis/LICENSE",
    "three-LICENSE.txt": "three/LICENSE",
    "vanta-LICENSE.txt": "vanta/LICENSE.md",
}


def build():
    modules = ROOT / "node_modules"
    if any(not (modules / path).is_file() for path in VENDOR.values()):
        raise SystemExit("Установите зависимости командой npm ci перед сборкой сайта.")
    DIST.mkdir(exist_ok=True)
    shutil.copytree(SOURCE / "static", DIST / "assets", dirs_exist_ok=True)
    shutil.copyfile(SOURCE / "deal.json", DIST / "assets" / "deal.json")
    vendor = DIST / "assets" / "vendor"
    vendor.mkdir(exist_ok=True)
    for name, path in VENDOR.items():
        shutil.copyfile(modules / path, vendor / name)
    for route, body in static_pages().items():
        target = DIST / route.strip("/") / "index.html"
        target.parent.mkdir(exist_ok=True)
        target.write_text(body, encoding="utf-8")


if __name__ == "__main__":
    build()
    print(f"Готово: {DIST}")
