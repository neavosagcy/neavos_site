"""Render static pages and the audit form with server-provided values."""
from html import escape
import json
from pathlib import Path
import re
from string import Template

SOURCE = Path(__file__).parent
CATALOG = json.loads((SOURCE / "catalog.json").read_text())
DEAL = json.loads((SOURCE / "deal.json").read_text())
ADDONS = CATALOG[1:]
CHANNELS = {"email": "Электронная почта", "telegram": "Telegram", "vk": "ВКонтакте"}


def component(name, **values):
    return Template((SOURCE / "components" / f"{name}.html").read_text()).substitute(values)


def rubles(value):
    return f"{value:,}".replace(",", " ") + " ₽"


def shell(route, title, description, content):
    links = []
    for path, label in (("/sales/", "ИИ-отдел продаж"), ("/agency/", "Агентство"), ("/audit/", "Созвон")):
        current = ' aria-current="page"' if path == route else ""
        nav_class = ' class="nav-audit"' if path == "/audit/" else ""
        links.append(f'<a{nav_class} href="{path}"{current}>{label}</a>')
    closing = ""
    if route in ("/", "/sales/", "/agency/"):
        closing = component("closing", **{
            side: escape((SOURCE / "components" / f"hand-{side}.txt").read_text().rstrip("\n"))
            for side in ("left", "right")
        })
    return component(
        "layout", title=escape(title), description=escape(description), nav="".join(links),
        preload='<link rel="preload" href="/assets/fonts/bricolage-grotesque-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>',
        content=content, transition_word=(SOURCE / "components" / "transition-word.svg").read_text(),
        footer=component("footer", closing=closing, reveal=" footer-reveal" if closing else ""),
    )


def demo(product=False):
    steps = "".join(
        f'<li><button type="button" data-step="{index}" aria-label="{escape(name)}">{index + 1:02}</button></li>'
        for index, name in enumerate(DEAL["steps"])
    )
    hint = ("Выберите сценарий и переключайте шаги. Посмотрите, как переписка меняет карточку в CRM."
            if product else "Прокрутите сцену или переключите шаг вручную. Посмотрите, как переписка меняет карточку в CRM.")
    return component("deal", steps=steps, mode="data-product-deal" if product else "data-scroll-deal", hint=hint)


def role_rows():
    rows = []
    for role in CATALOG:
        heading = f'<h3>{role["name"]}</h3>'
        if role["id"] != "base":
            heading = (f'<label><input type="checkbox" name="role" value="{role["id"]}"'
                       f' data-setup="{role["setup"]}" data-monthly="{role["monthly"]}">'
                       f'<span class="role-name">{role["name"]}</span></label>')
        details = "".join(
            f'<div><dt>{label}</dt><dd>{escape(role[key])}</dd></div>'
            for label, key in (("Вход", "input"), ("Действие", "action"), ("Итог", "result"))
        )
        rows.append(f'<div class="role">{heading}<p class="role-unit">'
                    f'{rubles(role["setup"])} / {rubles(role["monthly"])} в мес.</p>'
                    f'<details class="role-details"><summary>Подробнее</summary><dl>{details}</dl></details></div>')
    return "".join(rows)


def audit_page(values=None, error="", success=False):
    values = values or {}
    selected = values.get("roles", ())
    options = '<option value="">Выберите канал</option>' + "".join(
        f'<option value="{ident}"{" selected" if values.get("channel") == ident else ""}>{name}</option>'
        for ident, name in CHANNELS.items()
    )
    roles = "".join(
        f'<label><input type="checkbox" name="role" value="{role["id"]}"'
        f'{" checked" if role["id"] in selected else ""}> {role["name"]}</label>'
        for role in ADDONS
    )
    content = component(
        "audit", channel_options=options, role_options=roles,
        selected_addons=f" + доп. роли ({len(selected)})" if selected else "",
        task=escape(values.get("task", "")),
        contact=escape(values.get("contact", "")),
        consent_checked="checked" if values.get("consent") == "yes" else "",
        form_visibility="hidden" if success else "", success_visibility="" if success else "hidden",
        error_visibility="" if error else "hidden", error=escape(error),
    )
    return shell("/audit/", "Разобрать мою воронку — neavos",
                 "Оставьте задачу и контакт, чтобы согласовать созвон с основателем neavos.", content)


def legal_page(slug):
    raw = (SOURCE / "legal" / f"{slug}.md").read_text()
    title, body = raw.split("\n", 1)
    title = title[2:] if title.startswith("# ") else title
    blocks = []
    for block in re.split(r"\n\s*\n", body.strip()):
        if block.startswith("## "):
            blocks.append(f"<h2>{escape(block[3:] if block.startswith('## ') else block)}</h2>")
        elif block.startswith("|"):
            cells = [[escape(value.strip()) for value in line.strip("|").split("|")] for line in block.splitlines()]
            heading = "<thead><tr>" + "".join(f'<th scope="col">{value}</th>' for value in cells[0]) + "</tr></thead>"
            rows = "".join("<tr>" + "".join(f"<td>{value}</td>" for value in row) + "</tr>" for row in cells[2:])
            blocks.append(f"<table>{heading}<tbody>{rows}</tbody></table>")
        else:
            blocks.append("<p>" + escape(block).replace("neavos@neavos.ru", '<a href="mailto:neavos@neavos.ru">neavos@neavos.ru</a>') + "</p>")
    content = (f'<article class="wrap legal-page"><div class="page-trail"><a href="/">Главная</a>'
               f'<span aria-hidden="true">/</span><span>Документы</span></div><h1>{escape(title)}</h1>'
               f'<div class="legal-prose">{"".join(blocks)}</div></article>')
    return shell(f"/{slug}/", title + " — neavos", title, content)


def static_pages():
    return {
        "/": shell("/", "neavos",
                   "Проектируем систему продаж и внедряем ИИ-отдел. Пройдите учебную сделку и запишитесь на разбор воронки.",
                   component("home", demo=demo())),
        "/sales/": shell("/sales/", "ИИ-отдел продаж — neavos",
                         "Как работает ИИ-отдел продаж neavos. Учебная сделка, подбор ролей, стоимость и расчёт эффекта.",
                         component("sales", demo=demo(product=True), roles=role_rows(),
                                   base_setup=CATALOG[0]["setup"], base_monthly=CATALOG[0]["monthly"])),
        "/agency/": shell("/agency/", "Агентство — neavos", "Как проходит разбор заявки, внедрение и приёмка ИИ-отдела продаж.",
                          component("agency")),
        "/audit/": audit_page(), "/privacy/": legal_page("privacy"), "/consent/": legal_page("consent"),
    }
