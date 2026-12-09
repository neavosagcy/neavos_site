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
ROLE_ALIASES = {"account": "farmer"}
CHANNELS = {"email": "Электронная почта", "telegram": "Telegram", "vk": "ВКонтакте"}


def component(name, **values):
    return Template((SOURCE / "components" / f"{name}.html").read_text()).substitute(values)


def rubles(value):
    return f"{value:,}".replace(",", " ") + " ₽"


def selected_roles(values):
    ids = {ROLE_ALIASES.get(value, value) for value in values}
    return [role["id"] for role in ADDONS if role["id"] in ids]


def shell(route, title, description, content):
    links = []
    for path, label in (("/sales/", "ИИ-отдел продаж"), ("/agency/", "О нас"), ("/audit/", "Аудит")):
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


def demo():
    steps = "".join(
        f'<li><button type="button" data-step="{index}" aria-label="{escape(name)}">{index + 1:02}</button></li>'
        for index, name in enumerate(DEAL["steps"])
    )
    return component("deal", steps=steps)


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
        rows.append(f'<div class="role" id="module-{role["id"]}">{heading}<p class="role-unit">'
                    f'{rubles(role["setup"])} / {rubles(role["monthly"])} в мес.</p>'
                    f'<details class="role-details" data-disclosure><summary>Подробнее</summary>'
                    f'<div class="disclosure-body"><dl>{details}</dl></div></details></div>')
    return "".join(rows)


def audit_page(values=None, error="", success=False):
    values = values or {}
    selected = selected_roles(values.get("roles", ()))
    options = '<option value="">Выберите</option>' + "".join(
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
        applicant_name=escape(values.get("name", "")), company=escape(values.get("company", "")),
        task=escape(values.get("task", "")),
        contact=escape(values.get("contact", "")),
        consent_checked="checked" if values.get("consent") == "yes" else "",
        form_visibility="hidden" if success else "", success_visibility="" if success else "hidden",
        error_visibility="" if error else "hidden", error=escape(error),
    )
    return shell("/audit/", "Аудит воронки продаж — neavos",
                 "Оставьте заявку на аудит воронки продаж с основателем neavos.", content)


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
    home_lanes = "".join(
        f'<li><a href="/sales/#composition"><span>{escape(role["scope"])}</span>'
        f'<strong>{escape(role["name"])}</strong></a></li>'
        for role in ADDONS
    )
    base_setup, base_monthly = CATALOG[0]["setup"], CATALOG[0]["monthly"]
    # Four sales at 50% margin in the illustrative calculator scenario.
    example_ticket = 45000
    example_revenue = 4 * example_ticket
    base_net = example_revenue // 2 - base_monthly
    base_payback = f"{base_setup / base_net:.2f}".rstrip("0").rstrip(".").replace(".", ",")
    return {
        "/": shell("/", "neavos",
                   "Проектируем систему продаж и внедряем ИИ-отдел. Пройдите учебную сделку и запишитесь на разбор воронки.",
                   component("home", demo=demo(), overview_lanes=home_lanes)),
        "/sales/": shell("/sales/", "ИИ-отдел продаж — neavos",
                         "Как ИИ-отдел neavos ведёт заявки и передаёт сделки менеджерам. Состав, цены и расчёт окупаемости.",
                         component("sales", roles=role_rows(),
                                   base_setup=base_setup, base_monthly=base_monthly,
                                   base_setup_label=rubles(base_setup), base_monthly_label=rubles(base_monthly),
                                   example_ticket=example_ticket, example_ticket_label=rubles(example_ticket),
                                   example_revenue_label=rubles(example_revenue), base_net_label=rubles(base_net),
                                   base_payback_label=base_payback + " мес.")),
        "/agency/": shell("/agency/", "О нас — neavos", "Как neavos проектирует системы продаж и помогает ИИ и менеджерам работать в одной воронке.",
                          component("agency")),
        "/audit/": audit_page(), "/privacy/": legal_page("privacy"),
    }
