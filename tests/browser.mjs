import assert from "node:assert/strict";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");

const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ["--enable-unsafe-swiftshader"] });
const url = process.env.QA_URL || "http://127.0.0.1:4173";
const output = resolve(process.env.QA_OUTPUT || fileURLToPath(new URL("../qa/", import.meta.url)));
const mail = process.env.QA_SMTP_DIR || "/tmp/neavos-web-mail";
await mkdir(output, { recursive: true });
await mkdir(mail, { recursive: true });
const pageErrors = [];
const maxWait = 10000;
const consoleErrors = [];
const layout = [];
const observe = (page) => {
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error" && !message.text().includes("503")) consoleErrors.push(message.text()); });
};
const stable = async (page, path = "/") => {
  await page.goto(url + path);
  await page.evaluate(() => document.fonts.ready);
  await page.locator("[data-page-transition]").waitFor({state:"hidden"});
};
const screenshot = (page, name) => page.screenshot({path: `${output}/${name}.png`});
const visible = async (locator) => { await locator.waitFor({state:"visible", timeout:maxWait}); assert(await locator.isVisible()); };
const canvasSignature = (page, selector) => page.locator(selector).evaluate(node => node.toDataURL());
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const paths = ["/", "/sales/", "/agency/", "/audit/", "/privacy/"];
const auditCta = "Разобрать мою воронку";
const auditHeading = "Обсудим вашу задачу за 30 минут";
const scroll = (page, top) => page.evaluate(async top => {
  scrollTo({top, behavior:"instant"});
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}, top);
const connector = page => page.locator(".connector-route[d]");
const connectorAligned = () => {
  const stage = document.querySelector(".editor-stage").getBoundingClientRect();
  const buyer = document.querySelector("[data-buyer]").getBoundingClientRect();
  const field = document.querySelector("[data-field]").getBoundingClientRect();
  const path = document.querySelector(".connector-route");
  const first = path.getPointAtLength(0);
  const last = path.getPointAtLength(path.getTotalLength());
  return Math.abs(first.x - (buyer.right - stage.left)) < 1 &&
    Math.abs(first.y - (buyer.top + buyer.height / 2 - stage.top)) < 1 &&
    Math.abs(last.x - ((field.left < buyer.right ? field.right : field.left) - stage.left)) < 1 &&
    Math.abs(last.y - (field.top + field.height / 2 - stage.top)) < 1;
};
async function checkSignal(page) {
  const report = await page.locator(".connector").evaluate(svg => new Promise(resolve => {
    const route = svg.querySelector(".connector-route");
    const trail = svg.querySelector(".connector-trail");
    const signal = svg.querySelector(".connector-signal");
    const pulse = svg.querySelector(".connector-pulse");
    const arrival = svg.querySelector(".connector-arrival");
    const deadline = performance.now() + 3200;
    const progress = [];
    let error = 0;
    function sample() {
      if (Number(getComputedStyle(signal).opacity) > .1) {
        const tail = parseFloat(trail.getAttribute("stroke-dasharray"));
        const distance = tail - Number(trail.getAttribute("stroke-dashoffset"));
        const point = route.getPointAtLength(distance);
        progress.push(distance / route.getTotalLength());
        error = Math.max(error, Math.hypot(point.x - pulse.cx.baseVal.value, point.y - pulse.cy.baseVal.value));
      }
      if (Number(getComputedStyle(arrival).opacity) > .1 || performance.now() > deadline) {
        resolve({progress, error, reached: Number(getComputedStyle(arrival).opacity) > .1});
      } else {
        requestAnimationFrame(sample);
      }
    }
    sample();
  }));
  assert(report.progress.length >= 3 && report.progress[0] < .6 && report.progress.at(-1) > .98 && report.reached);
  assert(report.progress.every((progress, index) => !index || progress >= report.progress[index - 1] - .005));
  assert(report.error < .75, `Pulse leaves SVG route by ${report.error}px`);
}

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  observe(page);
  await page.goto(url);
  const intro = page.locator('[data-page-transition][data-phase="intro"]');
  await visible(intro);
  assert.equal(await intro.locator(".transition-contour use").count(), 6);
  assert.equal(await intro.locator("radialGradient").count(), 3);
  assert.notEqual(await intro.locator(".transition-contour use").first().evaluate(node => getComputedStyle(node).animationName), "none");
  await delay(240);
  await screenshot(page, "intro-contour");
  await delay(1110);
  await screenshot(page, "intro-color");
  await intro.waitFor({state:"hidden"});
  await visible(page.locator(".word-frame .word-stage.is-drawn canvas"));
  await visible(page.locator(".hero-atmosphere canvas"));
  await delay(800);
  const openingHeader = page.locator(".header");
  assert.equal(await openingHeader.evaluate(node => getComputedStyle(node).backgroundColor), "rgba(0, 0, 0, 0)");
  assert.equal(await openingHeader.locator(".brand").innerText(), "neavos");
  assert.equal(await page.locator(".hero-copy > p").count(), 0);
  assert.equal(await page.locator(".word-frame").evaluate(node => getComputedStyle(node).backgroundImage), "none");
  const cta = page.getByRole("link", { name: auditCta }).first();
  assert.equal(await page.title(), "neavos");
  assert.deepEqual(await page.locator('footer nav[aria-label="Соцсети"] a').allTextContents(), ["YouTube", "Telegram"]);
  assert.equal(await page.locator('footer a[href="https://t.me/nagornykhcorporation"]').count(), 0);
  assert.equal(await page.locator(".brand img").count(), 0);
  assert.equal(await page.locator('link[rel="icon"]').getAttribute("href"), "/assets/mark.svg");
  assert.equal(await page.locator(".nav-audit .icon, footer .footer-email, .word-key, .example-list, .hands-trigger").count(), 0);
  const ctaBox = await cta.boundingBox();
  assert(ctaBox.y + ctaBox.height <= 900);
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), "К содержанию");
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute("href")), "/");
  await page.locator("body").click({position:{x:1,y:1}});
  await screenshot(page, "desktop");
  const word = page.locator(".word-frame .word-stage");
  const wordBox = await word.boundingBox();
  const resting = await canvasSignature(page, ".word-frame .word-stage canvas");
  await page.mouse.move(wordBox.x + wordBox.width * .58, wordBox.y + wordBox.height * .61);
  await delay(175);
  assert.notEqual(await canvasSignature(page, ".word-frame .word-stage canvas"), resting);
  await screenshot(page, "desktop-pointer");
  await page.mouse.move(2, 2);
  await delay(400);
  assert.notEqual(await canvasSignature(page, ".word-frame .word-stage canvas"), resting);
  const frame = page.locator(".word-frame");
  await frame.evaluate(node => {
    document.addEventListener("keydown", () => { node.dataset.qaShift = node.style.getPropertyValue("--frame-x"); }, {once:true});
  });
  await frame.focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await frame.getAttribute("data-qa-shift"), "13px");
  await page.mouse.click(1, 1);
  const dragBox = await frame.boundingBox();
  await page.mouse.move(dragBox.x + dragBox.width * .55, dragBox.y + dragBox.height * .55);
  await page.mouse.down();
  await page.mouse.move(dragBox.x + dragBox.width * .62, dragBox.y + dragBox.height * .60);
  await page.waitForFunction(() => parseFloat(document.querySelector(".word-frame").style.getPropertyValue("--frame-x")) > 1);
  await page.mouse.up();

  await page.mouse.wheel(0, 110);
  await page.waitForFunction(() => window.scrollY > 100 && !document.documentElement.classList.contains("lenis-smooth") &&
    document.querySelector(".header").getBoundingClientRect().bottom < 1);
  await scroll(page, 630);
  await scroll(page, 568);
  assert.equal(await openingHeader.getAttribute("data-revealed"), null);
  await scroll(page, 504);
  assert.equal(await openingHeader.getAttribute("data-revealed"), null);
  await scroll(page, 468);
  await page.waitForFunction(() => document.querySelector(".header[data-revealed]")?.getBoundingClientRect().top > -2);
  await scroll(page, 510);
  await page.waitForFunction(() => document.querySelector(".header").getBoundingClientRect().bottom < 1);

  const homeDeal = page.locator("[data-deal][data-ready]");
  await visible(homeDeal);
  await connector(page).waitFor({state:"attached"});
  await page.waitForFunction(connectorAligned);
  const restingPath = await connector(page).getAttribute("d");
  await scroll(page, 620);
  await scroll(page, 535);
  assert.equal(await connector(page).getAttribute("d"), restingPath);
  await page.setViewportSize({width: 1024, height: 768});
  await page.waitForFunction(connectorAligned);
  assert.notEqual(await connector(page).getAttribute("d"), restingPath);
  await page.setViewportSize({width: 1440, height: 900});
  await page.waitForFunction(connectorAligned);
  assert.equal(await page.getByRole("link", {name:"Посмотреть сделку"}).count(), 0);
  assert.equal(await page.locator("a .diagonal, button .diagonal").count(), 0);
  assert(await page.evaluate(() => Boolean(window.gsap && window.lenisVersion)));
  await homeDeal.evaluate(node => node.scrollIntoView({block:"center"}));
  await page.evaluate(() => scrollBy(0, 100));
  assert.match(await homeDeal.locator("[data-step-label]").innerText(), /01 \/ 05/);
  const forward = homeDeal.getByRole("button", {name:"Дальше"});
  await forward.scrollIntoViewIfNeeded();
  const nextBefore = await forward.boundingBox();
  const scrollBefore = await page.evaluate(() => scrollY);
  const startSlide = async (control) => control.evaluate(node => {
    node.click();
    const deal = node.closest("[data-deal]");
    const snapshots = [...deal.querySelectorAll(".deal-outgoing")];
    return {
      offset: window.gsap.getProperty(deal.querySelector("[data-deal-slide]"), "x"),
      hiddenSnapshots: snapshots.filter(slide => slide.inert && slide.getAttribute("aria-hidden") === "true").length,
    };
  });
  const forwardSlide = await startSlide(forward);
  assert(forwardSlide.offset > 0);
  assert.equal(forwardSlide.hiddenSnapshots, 2);
  assert.match(await homeDeal.locator("[data-step-label]").innerText(), /02 \/ 05/);
  await checkSignal(page);
  await page.waitForFunction(connectorAligned);
  assert.equal((await forward.boundingBox()).y, nextBefore.y);
  assert.equal(await page.evaluate(() => scrollY), scrollBefore);
  const backSlide = await startSlide(homeDeal.getByRole("button", {name:"Назад"}));
  assert(backSlide.offset < 0);
  assert.equal(backSlide.hiddenSnapshots, 2);
  assert.match(await homeDeal.locator("[data-step-label]").innerText(), /01 \/ 05/);
  assert.equal(await homeDeal.evaluate(node => {
    for (const selector of ["[data-next]", "[data-next]", "[data-prev]", "[data-next]", "[data-prev]"]) node.querySelector(selector).click();
    return node.querySelectorAll(".deal-outgoing").length;
  }), 2);
  await homeDeal.locator(".deal-outgoing").first().waitFor({state:"detached"});
  assert.match(await homeDeal.locator("[data-step-label]").innerText(), /02 \/ 05/);
  assert.equal((await forward.boundingBox()).y, nextBefore.y);
  await page.waitForFunction(connectorAligned);
  await screenshot(page, "desktop-editor");
  await page.locator(".handoff").evaluate(node => node.scrollIntoView());
  await page.locator(".transfer[data-entered]").waitFor();
  await delay(650);
  await screenshot(page, "desktop-handoff");
  await page.locator(".process").evaluate(node => node.scrollIntoView());
  await page.locator(".process-list li[data-entered]").first().waitFor();
  let trackY = 0;
  for (let index = 0; index < 5; index++) {
    await page.locator(".process-list li").nth(index).evaluate(node => node.scrollIntoView({block:"center"}));
    await page.waitForFunction(index => document.querySelectorAll(".process-list li")[index].hasAttribute("data-current"), index);
    const travelled = Number(await page.locator(".route-point").getAttribute("cy"));
    assert(travelled > trackY);
    trackY = travelled;
    assert.equal(await page.locator(".process-list li[data-reached]").count(), index + 1);
    if (index === 2) {
      await delay(340);
      assert(await page.locator(".process-list li[data-current] h3").evaluate(node => {
        const { x, y, width, height } = node.getBoundingClientRect();
        return document.elementFromPoint(x + width / 2, y + height / 2) === node;
      }));
      await screenshot(page, "desktop-process");
    }
  }
  const processPath = await page.locator(".route-back").getAttribute("d");
  await page.locator(".process-list li").nth(1).evaluate(node => node.scrollIntoView({block:"center"}));
  await page.waitForFunction(() => document.querySelectorAll(".process-list li")[1].hasAttribute("data-current"));
  assert(Number(await page.locator(".route-point").getAttribute("cy")) < trackY);
  assert.equal(await page.locator(".route-back").getAttribute("d"), processPath);
  const closingCta = page.locator("[data-closing-cta]");
  assert.equal(await closingCta.innerText(), auditCta);
  assert.equal(await closingCta.getAttribute("href"), "/audit/");
  await homeDeal.locator(".editor-bottom button:enabled").last().evaluate(node => node.focus({ preventScroll: true }));
  for (const link of await page.locator("#sales-overview a").all()) {
    await page.keyboard.press("Tab");
    assert(await link.evaluate(node => document.activeElement === node));
  }
  await page.keyboard.press("Tab");
  assert(await closingCta.evaluate(node => document.activeElement === node));
  await page.waitForFunction(() => {
    const link = document.querySelector("[data-closing-cta]");
    const { x, y, width, height } = link.getBoundingClientRect();
    return document.elementFromPoint(x + width / 2, y + height / 2) === link;
  });
  await page.locator(".hands-scene[data-contact]").waitFor();
  await closingCta.blur();
  await page.locator(".hands-scene[data-contact]").waitFor({state:"detached"});
  await visible(page.locator(".hands-art.is-drawn canvas"));
  assert.equal(await page.getByRole("link", {name:"Наверх"}).count(), 0);
  const handsBounds = await page.locator(".hands-art").boundingBox();
  assert(Math.abs(handsBounds.width - 1440) < 1);
  assert(Math.abs(handsBounds.height - 1440 * 459 / 1920) < 1);
  assert(handsBounds.y >= 0 && handsBounds.y + handsBounds.height <= 902);
  const handsRest = await canvasSignature(page, ".hands-art canvas");
  await delay(580);
  assert.notEqual(await canvasSignature(page, ".hands-art canvas"), handsRest);
  await screenshot(page, "desktop-finale");
  await screenshot(page, "desktop-footer-full");
  await closingCta.hover();
  await page.locator(".hands-scene[data-contact]").waitFor();
  assert(await page.locator(".hands-art canvas").evaluate(canvas => {
    const { width, height } = canvas;
    const pixels = canvas.getContext("2d").getImageData(width * .46, height * .37, width * .09, height * .15).data;
    return pixels.some((channel, index) => index % 4 === 1 && channel > 110 && channel > pixels[index - 1] + 25 && pixels[index + 2] > 45);
  }));
  await screenshot(page, "desktop-hands-contact");
  const footerMark = page.locator(".footer-mark");
  await footerMark.scrollIntoViewIfNeeded();
  await visible(footerMark.locator(".is-drawn canvas"));
  await page.mouse.move(8, 8);

  await page.evaluate(() => scrollTo(0,0));
  const navigation = [
    [".desktop-nav a[href='/sales/']", "/sales/", "slide"],
    [".desktop-nav a[href='/agency/']", "/agency/", "focus"],
    [".desktop-nav a[href='/audit/']", "/audit/", "bands"],
    [".brand", "/", "outline"],
    [".desktop-nav a[href='/sales/']", "/sales/", "slide"],
  ];
  let cover;
  for (const [selector, destination, variant] of navigation) {
    await page.evaluate(() => scrollTo(0,0));
    await page.locator(selector).click();
    const departing = page.locator('[data-phase="depart"]');
    await visible(departing);
    cover = await departing.evaluate(node => getComputedStyle(node).backgroundColor);
    await page.waitForURL(url + destination);
    const overlay = page.locator(`[data-variant="${variant}"][data-phase="arrive"]`);
    await visible(overlay);
    assert.equal(await overlay.evaluate(node => getComputedStyle(node).backgroundColor), cover);
    assert(await overlay.evaluate(node => node.getAnimations().some(animation => animation.effect.getTiming().duration > 1500)));
    if (variant === "slide" && destination === "/sales/") {
      await overlay.evaluate(node => {
        for (const animation of node.getAnimations({subtree: true})) {
          animation.pause();
          animation.currentTime = 315;
        }
      });
      await screenshot(page, "desktop-transition");
    }
    await overlay.waitFor({state:"hidden"});
    if (variant === "slide" && destination === "/sales/") {
      await page.locator(".pipeline[data-entered]").waitFor();
      await delay(450);
      await screenshot(page, "desktop-sales");
    }
    if (destination === "/agency/") {
      await visible(page.getByRole("heading", {name:"Система продаж для бизнеса"}));
      await visible(page.locator(".agency-method"));
      assert.equal(await page.getByText("Открыть учебную сделку", {exact:true}).count(), 0);
      await delay(330);
      await screenshot(page, "desktop-agency");
    }
  }
  const activation = await closingCta.evaluate(node => {
    const original = getComputedStyle(node).color;
    node.click();
    return { original, pressed: node.hasAttribute("data-pressed") };
  });
  assert(activation.pressed);
  assert.notEqual(activation.original, "rgb(255, 243, 220)");
  await page.waitForFunction(() => getComputedStyle(document.querySelector("[data-closing-cta]")).color === "rgb(255, 243, 220)");
  await page.waitForURL(url + "/audit/");
  await page.locator("[data-page-transition]").waitFor({state:"hidden"});

  await page.locator("footer a[href='/privacy/']").click();
  await page.waitForURL(url + "/privacy/");
  assert(await page.locator("[data-page-transition]").isHidden());
  assert.equal(await page.locator("footer nav[aria-label='Документы'] a").count(), 1);
  await stable(page, "/consent/");
  assert.equal(page.url(), url + "/privacy/");

  const overview = await page.goto(url + "/#sales-overview");
  assert(overview.ok());
  await visible(page.getByRole("heading", {name: "ИИ-отдел продаж", exact:true}));
  assert.deepEqual(await page.locator(".overview-lanes strong").allTextContents(),
    ["Хантер", "Клоузер", "Оператор", "Фермер", "Помощник РОПа"]);
  await page.locator('.overview-lanes a[href="/sales/#composition"]').nth(2).click();
  await page.waitForURL(url + "/sales/#composition");
  await visible(page.locator("#composition:target"));
  await page.locator("[data-page-transition]").waitFor({state:"hidden"});
  await page.goBack();
  assert.equal(page.url(), url + "/#sales-overview");
  await page.goForward();
  await visible(page.locator("#composition:target"));
  await page.evaluate(() => scrollTo({top:0, behavior:"instant"}));
  await page.getByRole("link", {name:"Как работает ИИ"}).click();
  await page.waitForURL(url + "/sales/#demo");
  await visible(page.locator("#demo:target"));
  assert(await page.locator("[data-page-transition]").isHidden());

  await stable(page, "/#demo");
  const demo = page.locator("[data-deal]");
  await visible(demo.getByRole("button", {name:"Дальше"}));
  const controlsPosition = () => demo.locator(".editor-bottom").evaluate(node =>
    node.getBoundingClientRect().top - node.closest("[data-deal]").getBoundingClientRect().top);
  const controlsStart = await controlsPosition();
  for (const name of ["Типовая заявка", "Дальше"]) {
    const control = demo.getByRole("button", {name});
    await control.focus();
    assert.equal(await control.evaluate(node => getComputedStyle(node).outlineColor), "rgb(230, 142, 96)");
  }
  for (let index = 0; index < 4; index++) await page.keyboard.press("Enter");
  await visible(demo.getByText("Запись подтверждена", {exact:true}));
  await page.locator(".demo-section > .wrap").evaluate(node => node.scrollIntoView());
  await delay(375);
  await screenshot(page, "deal-standard");
  await demo.getByRole("button", {name:"Сложная заявка"}).click();
  assert.match(await demo.locator("[data-step-label]").innerText(), /01 \/ 05/);
  for (let step = 2; step <= 5; step++) {
    await demo.getByRole("button", {name:"Дальше"}).click();
    assert.match(await demo.locator("[data-step-label]").innerText(), new RegExp(`0${step} / 05`));
    assert.equal(await controlsPosition(), controlsStart);
  }
  await visible(demo.locator("[data-deal-slide]").getByText("Индивидуальные условия и счёт на компанию", {exact:true}));
  await visible(demo.getByText("Менеджер ответит сегодня до 18:00", {exact:true}));
  await delay(375);
  await screenshot(page, "deal-complex");
  await page.getByText("Посмотреть переписку целиком").click();
  assert.equal(await page.locator("[data-history] li").count(), 5);
  assert.equal(await controlsPosition(), controlsStart);
  await demo.getByRole("button", {name:"Назад"}).click();
  assert.match(await demo.locator("[data-step-label]").innerText(), /04 \/ 05/);

  await stable(page, "/sales/");
  assert.equal(await page.locator("[data-deal]").count(), 0);
  const cases = page.locator(".insight-case summary");
  const escalation = page.getByText("Передать переписку и задачу проверить другой склад.", {exact:true});
  await cases.nth(1).press("Enter");
  await cases.nth(2).press("Space");
  await cases.nth(2).press("Enter");
  await cases.nth(2).press("Enter");
  await visible(escalation);
  await page.locator(".insight-case .disclosure-body[data-sliding]").first().waitFor({state:"detached"});
  assert.equal(await page.locator(".insight-case[open]").count(), 1);
  assert.equal(await cases.nth(2).getAttribute("aria-expanded"), "true");
  await cases.nth(2).blur();
  await page.locator(".sales-insight").evaluate(node => scrollTo({top:scrollY + node.getBoundingClientRect().top, behavior:"instant"}));
  await screenshot(page, "desktop-sales-insight");

  const role = page.locator(".role-details").first();
  const roleSummary = role.locator("summary");
  await roleSummary.press("Enter");
  await role.locator("[data-sliding]").waitFor({state:"attached"});
  await roleSummary.press("Space");
  assert.equal(await roleSummary.getAttribute("aria-expanded"), "false");
  await roleSummary.press("Enter");
  await role.locator("[data-sliding]").waitFor({state:"detached"});
  assert.equal(await roleSummary.getAttribute("aria-expanded"), "true");
  await roleSummary.press("Space");
  await role.locator("[data-sliding]").waitFor({state:"detached"});
  assert.equal(await role.getAttribute("open"), null);

  const price = async (selector, amount) => page.waitForFunction(([selector, amount]) => document.querySelector(selector).textContent.replace(/\s/g, "") === amount, [selector, amount]);
  await price("[data-price-setup]", "120000₽");
  await price("[data-price-monthly]", "30000₽");
  await price("[data-net]", "60000₽");
  await price("[data-payback]", "2мес.");
  await price("[data-missed]", "4вмес.");
  await price("[data-revenue]", "180000₽");
  await price("[data-hours]", "16,67ч/мес.");
  assert.equal(await page.getByRole("slider").count(), 5);
  assert.equal(await page.locator("[data-calc=minutes]").count(), 0);
  await price("[data-recovered]", "8вмес.");
  await page.locator("[data-calc=leads]").press("ArrowRight");
  await price("[data-hours]", "17,5ч/мес.");
  await page.locator("[data-calc=leads]").press("ArrowLeft");
  for (const role of ["hunter", "closer", "operator", "farmer", "lead"]) await page.locator(`[data-offer] input[value="${role}"]`).check();
  await price("[data-price-setup]", "350000₽");
  await price("[data-price-monthly]", "115000₽");
  await price("[data-net]", "-25000₽");
  const average = page.locator("[data-calc=ticket]");

  await visible(page.getByText("При этих вводных внедрение не окупается."));
  for (let tick = 0; tick < 25; tick++) await average.press("ArrowRight");
  await price("[data-net]", "25000₽");
  await price("[data-payback]", "14мес.");
  await page.locator(".roi").evaluate(node => node.scrollIntoView());
  await screenshot(page, "desktop-calculator");
  await page.getByRole("button",{name:"Перенести состав в заявку"}).click();
  await page.waitForURL(/\/audit\//);
  await visible(page.getByRole("heading", {name: auditHeading}));
  assert.equal(await page.locator("form .permission a").count(), 0);
  assert.equal(await page.locator("footer nav[aria-label='Документы'] a").count(), 1);
  assert.match(await page.locator("form .permission label").innerText(), /на условиях политики конфиденциальности/);
  for (const role of ["hunter", "closer", "operator", "farmer", "lead"]) assert(await page.locator(`[data-audit] input[value="${role}"]`).isChecked());
  const telegram = page.getByRole("link", {name:"Написать в Telegram ↗"});
  assert.equal(await telegram.getAttribute("href"), "https://t.me/nagornykhcorporation");
  assert.equal(await telegram.getAttribute("aria-describedby"), "founder-reply");
  assert.equal(await page.locator("#founder-reply").innerText(), "Отвечаю лично, обычно в течение 1–2 часов.");
  assert.equal(await telegram.getAttribute("target"), "_blank");
  assert.match(await telegram.getAttribute("rel"), /noopener/);
  const task = "Проверка из Chrome. После отправки КП сделки остаются без следующего шага.";
  const contact = "visitor-browser@example.test";
  await page.getByLabel("Имя", {exact:true}).fill("Тестовый посетитель");
  await page.getByLabel(/Компания/).fill("Тестовая компания");
  await page.locator("#task").fill(task);
  await page.locator("#channel").selectOption("vk");
  assert.equal(await page.getByLabel("Профиль ВКонтакте").getAttribute("placeholder"), "vk.com/id123456");
  await page.locator("#channel").selectOption("email");
  await page.locator("#contact").fill(contact);
  await page.locator("[name=consent]").check();
  await writeFile(mail + "/reject", "");
  try {
    await page.getByRole("button",{name:"Отправить заявку"}).click();
    await visible(page.getByRole("alert"));
    assert.match(await page.getByRole("alert").innerText(), /не подтвердил/);
    assert.equal(await page.getByLabel("Имя", {exact:true}).inputValue(), "Тестовый посетитель");
    assert.equal(await page.getByLabel(/Компания/).inputValue(), "Тестовая компания");
    assert.equal(await page.locator("#task").inputValue(), task);
    assert.equal(await page.locator("#contact").inputValue(), contact);
    assert(await page.locator("[name=consent]").isChecked());
    assert(await page.locator("[data-audit] input[value=hunter]").isChecked());
  } finally { await rm(mail + "/reject", {force:true}); }
  await page.getByRole("button",{name:"Отправить заявку"}).click();
  await visible(page.getByText("Заявка отправлена"));
  const emls = (await readdir(mail)).filter(name => name.endsWith(".eml")).sort();
  const received = await readFile(mail + "/" + emls.at(-1), "utf8");
  assert.match(received, /From: neavos@neavos.ru/);
  assert(received.split(/\r?\n/).includes(`To: ${process.env.QA_MAIL_TO || "qa-recipient@example.test"}`));
  assert.match(received, /Reply-To: visitor-browser@example.test/);
  await screenshot(page, "audit-success");
  await page.goBack();
  await visible(page.getByRole("heading", { name:"Состав отдела" }));

  for (const width of [320, 390, 768, 1440, 1920]) {
    await page.setViewportSize({width, height: width <= 390 ? 844 : 900});
    for (const path of paths) {
      await stable(page, path);
      const measured = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, vw: document.documentElement.clientWidth }));
      assert(measured.w <= measured.vw, `${path} at ${width}: ${JSON.stringify(measured)}`);
      layout.push(`${width}:${path}`);
      if (path === "/audit/") {
        await visible(page.locator(".audit-intro > p"));
        assert(await page.locator("#audit-title").evaluate(node => {
          const text = document.createRange();
          text.selectNodeContents(node);
          const rectangles = [...text.getClientRects()].filter(rect => rect.width > 1);
          return new Set(rectangles.map(rect => Math.round(rect.top))).size <= 3 &&
            rectangles.every(rect => rect.right <= node.getBoundingClientRect().right + .5);
        }), `Audit heading at ${width}px`);
      }
      if (path === "/") {
        assert(await page.locator(".hero-actions a").evaluate(node => {
          const box = node.getBoundingClientRect();
          return box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight;
        }), `Hero CTA at ${width}px`);
        assert(await page.locator("[data-closing-cta]").evaluate(node => [...node.getClientRects()].every(box =>
          box.left >= 0 && box.right <= innerWidth)), `Footer CTA at ${width}px`);
        assert(await page.locator("#demo-title").evaluate(node => {
          const range = document.createRange();
          range.selectNodeContents(node);
          return range.getClientRects().length === 1 && range.getBoundingClientRect().right <= node.getBoundingClientRect().right;
        }), `Demo title at ${width}px`);
        const editor = page.locator("[data-deal][data-ready]");
        await visible(editor);
        assert(await editor.evaluate(node => {
          const bounds = node.getBoundingClientRect();
          return [...node.querySelectorAll("button")].every(button => {
            const box = button.getBoundingClientRect();
            return box.left >= bounds.left && box.right <= bounds.right;
          });
        }), `Demo controls at ${width}px`);
      }
    }
  }

  const mobile = await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  observe(mobile);
  await stable(mobile);
  const mobileDemo = mobile.locator("[data-deal][data-ready]");
  await mobileDemo.waitFor();
  await mobile.waitForFunction(connectorAligned);
  const mobilePath = await connector(mobile).getAttribute("d");
  await scroll(mobile, 560);
  await scroll(mobile, 490);
  assert.equal(await mobile.locator(".header").getAttribute("data-revealed"), null);
  await scroll(mobile, 432);
  await mobile.waitForFunction(() => document.querySelector(".header[data-revealed]")?.getBoundingClientRect().top > -2);
  const sceneTop = await mobile.locator(".demo-section").evaluate(node => scrollY + node.getBoundingClientRect().top);
  await scroll(mobile, sceneTop + 40);
  await scroll(mobile, sceneTop - 10);
  assert.equal(await connector(mobile).getAttribute("d"), mobilePath);
  await mobileDemo.locator("[data-branch=complex]").tap();
  const mobileNext = mobileDemo.getByRole("button", {name:"Дальше"});
  await mobileNext.evaluate(node => node.scrollIntoView({block:"center", behavior:"instant"}));
  const mobileControls = () => mobileNext.evaluate(node => ({
    position: node.getBoundingClientRect().top - node.closest("[data-deal]").getBoundingClientRect().top,
    scroll: window.scrollY,
  }));
  const mobileStart = await mobileControls();
  for (let step = 2; step <= 5; step++) {
    await mobileNext.tap();
    assert.deepEqual(await mobileControls(), mobileStart);
    if (step === 2) await checkSignal(mobile);
  }
  await visible(mobile.getByText("Менеджер ответит сегодня до 18:00", {exact:true}));
  await delay(410);
  await screenshot(mobile, "mobile-click-editor");
  await mobile.locator(".process-list li").nth(1).evaluate(node => node.scrollIntoView({block:"center"}));
  await mobile.locator(".process-list li").nth(1).and(mobile.locator("[data-current]")).waitFor();
  await screenshot(mobile, "mobile-process");
  await mobile.evaluate(() => scrollTo(0,0));
  await visible(mobile.locator(".word-frame .word-stage.is-drawn canvas"));
  await delay(800);
  await screenshot(mobile, "mobile");
  const mobileWord = await mobile.locator(".word-frame .word-stage").boundingBox();
  const mobileRest = await canvasSignature(mobile, ".word-frame .word-stage canvas");
  await mobile.touchscreen.tap(mobileWord.x + mobileWord.width * .65, mobileWord.y + mobileWord.height * .58);
  await delay(170);
  assert.notEqual(await canvasSignature(mobile, ".word-frame .word-stage canvas"), mobileRest);
  await mobile.getByText("Меню", { exact:true }).tap();
  await mobile.locator(".mobile-nav").getByRole("link",{name:"ИИ-отдел продаж"}).tap();
  await mobile.waitForURL(/\/sales\//);
  await mobile.locator("[data-page-transition]").waitFor({state:"hidden"});
  assert.equal(await mobile.locator("[data-deal]").count(), 0);
  await mobile.getByText("Передать менеджеру", {exact:true}).tap();
  await visible(mobile.getByText("Передать переписку и задачу проверить другой склад.", {exact:true}));
  await mobile.locator(".insight-case .disclosure-body[data-sliding]").first().waitFor({state:"detached"});
  await mobile.locator(".sales-insight").evaluate(node => scrollTo({top:scrollY + node.getBoundingClientRect().top, behavior:"instant"}));
  await screenshot(mobile, "mobile-sales-insight");
  await mobile.locator(".roi").evaluate(node => node.scrollIntoView());
  await screenshot(mobile, "mobile-calculator");
  await mobile.locator("[data-calc=leads]").tap();
  assert.notEqual(await mobile.locator("[data-calc=leads]").inputValue(), "200");
  await mobile.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await visible(mobile.locator(".hands-art.is-drawn canvas"));
  await delay(330);
  await screenshot(mobile, "mobile-finale");

  const reduced = await browser.newPage({viewport:{width:1440,height:900},reducedMotion:"reduce"});
  observe(reduced);
  await stable(reduced);
  await visible(reduced.locator(".word-frame .word-stage.is-drawn canvas"));
  assert.equal(await reduced.locator(".hero-atmosphere canvas").count(), 0);
  assert.equal(await reduced.locator(".demo-section").evaluate(node=>node.classList.contains("is-scroll")), false);
  assert.equal(await reduced.locator(".word-frame").getAttribute("tabindex"), null);
  await reduced.getByRole("button",{name:"Результат"}).click();
  await visible(reduced.getByText("Запись подтверждена", {exact:true}));
  assert.equal(await reduced.locator(".deal-outgoing").count(), 0);
  assert.equal(await reduced.locator("[data-deal-slide]").first().evaluate(node => getComputedStyle(node).transform), "none");
  assert(await reduced.locator(".connector-signal").isHidden());
  await reduced.locator(".desktop-nav a[href='/agency/']").click();
  await reduced.waitForURL(url + "/agency/");
  assert(await reduced.locator("[data-page-transition]").isHidden());
  await stable(reduced, "/sales/#demo");
  const reducedCase = reduced.locator(".insight-case summary").filter({hasText:"Передать менеджеру"});
  await reducedCase.press("Enter");
  assert.equal(await reducedCase.getAttribute("aria-expanded"), "true");
  assert.equal(await reduced.locator("[data-sliding]").count(), 0);

  const broken = await browser.newPage({viewport:{width:390,height:844},reducedMotion:"reduce"});
  observe(broken);
  await broken.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await stable(broken);
  assert(await broken.locator(".word-frame .word-still").isVisible());
  for (const [glyph, frame] of [[".word-frame .word-still", ".word-frame .word-stage"], [".footer-mark .word-still", ".footer-mark"]]) {
    const letterBox = await broken.locator(glyph).boundingBox();
    const frameBox = await broken.locator(frame).boundingBox();
    assert(letterBox.x >= frameBox.x && letterBox.x + letterBox.width <= frameBox.x + frameBox.width,
      `${glyph}: ${JSON.stringify({letterBox, frameBox})}`);
  }
  await screenshot(broken, "mobile-no-canvas");
  await broken.getByRole("button",{name:"Сложная заявка"}).click();
  await broken.getByRole("button",{name:"Результат"}).click();
  await visible(broken.getByText("Менеджер ответит сегодня до 18:00", {exact:true}));
  await broken.waitForFunction(connectorAligned);
  assert(await broken.locator(".hands-fallback").isVisible());
  await broken.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await screenshot(broken, "mobile-finale-no-canvas");

  const slow = await browser.newPage({viewport:{width:390,height:844}});
  observe(slow);
  await slow.route("**/bricolage-grotesque-latin-wght-normal.woff2", async route => {await delay(1450); await route.continue();});
  await slow.goto(url, {waitUntil:"domcontentloaded"});
  const before = await slow.locator(".hero-copy").boundingBox();
  await visible(slow.locator(".word-frame .word-stage.is-drawn canvas"));
  const after = await slow.locator(".hero-copy").boundingBox();
  assert.equal(before.y, after.y);
  assert.equal(before.height, after.height);

  const nojs = await browser.newPage({javaScriptEnabled:false,viewport:{width:390,height:844}});
  await nojs.goto(url);
  await visible(nojs.locator("[data-static-deal]"));
  assert.match(await nojs.locator("[data-static-deal]").innerText(), /Менеджер получает переписку/);
  await visible(nojs.getByRole("link", {name:auditCta}).first());
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(consoleErrors, []);
  console.log(`PASS: ${layout.length} проверок ширины, desktop/mobile, три Canvas-сцены, четыре перехода, клавиатура, две сделки, смета, ползунки и ROI, SMTP отказ/повтор, reduced motion, отказ Canvas, задержка шрифта, режим без JS.`);
} finally { await browser.close(); }
