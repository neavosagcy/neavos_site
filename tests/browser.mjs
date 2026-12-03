import assert from "node:assert/strict";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");

const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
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
};
const screenshot = (page, name) => page.screenshot({path: `${output}/${name}.png`});
const visible = async (locator) => { await locator.waitFor({state:"visible", timeout:maxWait}); assert(await locator.isVisible()); };
const canvasSignature = (page, selector) => page.locator(selector).evaluate(node => node.toDataURL());
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const paths = ["/", "/sales/", "/agency/", "/audit/", "/privacy/", "/consent/"];

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  observe(page);
  await stable(page);
  await visible(page.locator(".word-frame .word-stage.is-drawn canvas"));
  await delay(800);
  const cta = page.getByRole("link", { name: "Разобрать мою воронку" }).first();
  for (const address of ["https://t.me/neavosagency", "https://t.me/nagornykhcorporation", "https://www.youtube.com/@neavosagcy"]) {
    assert.equal(await page.locator(`footer a[href="${address}"]`).count(), 1);
  }
  assert.equal(await page.locator(".brand img, .nav-audit .icon, footer .footer-email, .word-key, .example-list, .hands-trigger").count(), 0);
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
  assert.equal(await canvasSignature(page, ".word-frame .word-stage canvas"), resting);
  const outline = page.locator(".word-outline");
  const frame = page.locator(".word-frame");
  await frame.focus();
  await page.keyboard.press("ArrowRight");
  await delay(180);
  assert.notEqual(await outline.evaluate(node => getComputedStyle(node).transform), "matrix(1, 0, 0, 1, 0, 0)");
  await page.locator("body").click({position:{x:1,y:1}});
  await page.mouse.move(wordBox.x + wordBox.width * .55, wordBox.y + wordBox.height * .55);
  await page.mouse.down();
  await page.mouse.move(wordBox.x + wordBox.width * .62, wordBox.y + wordBox.height * .60);
  await delay(120);
  assert.notEqual(await outline.evaluate(node => getComputedStyle(node).transform), "matrix(1, 0, 0, 1, 0, 0)");
  await page.mouse.up();

  await page.locator(".demo-section").evaluate(node => node.scrollIntoView());
  const homeDeal = page.locator("[data-deal][data-ready]");
  await visible(homeDeal);
  assert.match(await homeDeal.locator("[data-step-label]").innerText(), /01 \/ 05/);
  await page.evaluate(() => scrollBy(0, 390));
  assert.match(await homeDeal.locator("[data-step-label]").innerText(), /01 \/ 05/);
  await homeDeal.getByRole("button", {name:"Дальше"}).click();
  assert.match(await homeDeal.locator("[data-step-label]").innerText(), /02 \/ 05/);
  await page.evaluate(() => scrollBy(0, -180));
  assert.match(await homeDeal.locator("[data-step-label]").innerText(), /02 \/ 05/);
  await screenshot(page, "desktop-editor");
  await page.locator(".handoff").evaluate(node => node.scrollIntoView());
  await page.locator(".transfer[data-entered]").waitFor();
  await delay(650);
  await screenshot(page, "desktop-handoff");
  await page.locator(".process").evaluate(node => node.scrollIntoView());
  await page.locator(".process-list li[data-entered]").first().waitFor();
  for (let index = 0; index < 5; index++) {
    await page.locator(".process-list li").nth(index).evaluate(node => node.scrollIntoView({block:"center"}));
    await page.waitForFunction(index => document.querySelectorAll(".process-list li")[index].hasAttribute("data-current"), index);
    if (index === 2) await screenshot(page, "desktop-process");
  }
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await visible(page.locator(".hands-art.is-drawn canvas"));
  const finalView = await page.locator(".footer-reveal").boundingBox();
  assert(finalView.y >= -2 && finalView.y + finalView.height <= 902);
  assert.equal(await page.getByRole("link", {name:"Наверх"}).count(), 0);
  const handsRest = await canvasSignature(page, ".hands-art canvas");
  await delay(580);
  assert.notEqual(await canvasSignature(page, ".hands-art canvas"), handsRest);
  await screenshot(page, "desktop-finale");
  await page.locator("footer").screenshot({path: `${output}/desktop-footer-full.png`});
  const footerMark = page.locator(".footer-mark");
  await footerMark.scrollIntoViewIfNeeded();
  await visible(footerMark.locator(".is-drawn canvas"));
  const footerRest = await canvasSignature(page, ".footer-mark canvas");
  const footerBox = await footerMark.boundingBox();
  await page.mouse.move(footerBox.x + footerBox.width * .65, footerBox.y + footerBox.height * .52);
  await delay(175);
  assert.notEqual(await canvasSignature(page, ".footer-mark canvas"), footerRest);

  const navigation = [
    [".desktop-nav a[href='/sales/']", "/sales/", "slide"],
    [".desktop-nav a[href='/agency/']", "/agency/", "focus"],
    [".desktop-nav a[href='/audit/']", "/audit/", "bands"],
    [".brand", "/", "outline"],
    [".desktop-nav a[href='/sales/']", "/sales/", "slide"],
  ];
  for (const [selector, destination, variant] of navigation) {
    await page.locator(selector).click();
    await page.waitForURL(url + destination);
    const overlay = page.locator(`[data-variant="${variant}"][data-phase="arrive"]`);
    await visible(overlay);
    if (variant === "slide" && destination === "/sales/") {
      await overlay.evaluate(node => {
        for (const animation of node.getAnimations({subtree: true})) {
          animation.pause();
          animation.currentTime = 108;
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
      await page.locator(".agency-note[data-entered]").waitFor();
      await delay(330);
      await screenshot(page, "desktop-agency");
    }
  }
  await page.locator("footer a[href='/privacy/']").click();
  await page.waitForURL(url + "/privacy/");
  assert(await page.locator("[data-page-transition]").isHidden());
  await page.locator("footer a[href='/consent/']").click();
  await page.waitForURL(url + "/consent/");
  assert(await page.locator("[data-page-transition]").isHidden());

  await stable(page, "/sales/");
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
  await page.locator(".demo-sticky").evaluate(node => node.scrollIntoView());
  await delay(375);
  await screenshot(page, "deal-standard");
  await demo.getByRole("button", {name:"Сложная заявка"}).click();
  assert.match(await demo.locator("[data-step-label]").innerText(), /01 \/ 05/);
  assert(await demo.locator("[data-buyer]").evaluate(node => node.getAnimations().length > 0));
  for (let step = 2; step <= 5; step++) {
    await demo.getByRole("button", {name:"Дальше"}).click();
    assert.match(await demo.locator("[data-step-label]").innerText(), new RegExp(`0${step} / 05`));
    assert.equal(await controlsPosition(), controlsStart);
  }
  await visible(demo.getByText("Индивидуальные условия и счёт на компанию", {exact:true}));
  await visible(demo.getByText("Менеджер ответит сегодня до 18:00", {exact:true}));
  await delay(375);
  await screenshot(page, "deal-complex");
  await demo.getByText("Посмотреть переписку целиком").click();
  assert.equal(await demo.locator("[data-history] li").count(), 5);
  assert.equal(await controlsPosition(), controlsStart);
  await demo.getByRole("button", {name:"Назад"}).click();
  assert.match(await demo.locator("[data-step-label]").innerText(), /04 \/ 05/);

  const price = async (selector, amount) => page.waitForFunction(([selector, amount]) => document.querySelector(selector).textContent.replace(/\s/g, "") === amount, [selector, amount]);
  await price("[data-price-setup]", "120000₽");
  await price("[data-price-monthly]", "25000₽");
  await price("[data-net]", "35000₽");
  await price("[data-payback]", "3,43мес.");
  await price("[data-missed]", "4вмес.");
  await price("[data-revenue]", "120000₽");
  await price("[data-hours]", "16,67ч/мес.");
  assert.equal(await page.getByRole("slider").count(), 5);
  assert.equal(await page.locator("[data-calc=minutes]").count(), 0);
  await price("[data-recovered]", "8вмес.");
  await page.locator("[data-calc=leads]").press("ArrowRight");
  await price("[data-hours]", "17,5ч/мес.");
  await page.locator("[data-calc=leads]").press("ArrowLeft");
  for (const role of ["hunter", "closer", "account", "lead"]) await page.locator(`[data-offer] input[value="${role}"]`).check();
  await price("[data-price-setup]", "330000₽");
  await price("[data-price-monthly]", "70000₽");
  await price("[data-net]", "-10000₽");
  const average = page.locator("[data-calc=ticket]");
  for (let tick = 0; tick < 5; tick++) await average.press("ArrowRight");
  await price("[data-net]", "0₽");
  await visible(page.getByText("При этих вводных внедрение не окупается."));
  for (let tick = 0; tick < 35; tick++) await average.press("ArrowRight");
  await price("[data-net]", "70000₽");
  await price("[data-payback]", "4,71мес.");
  await page.locator(".roi").evaluate(node => node.scrollIntoView());
  await screenshot(page, "desktop-calculator");
  await page.locator("[data-offer] input[value=account]").uncheck();
  await page.locator("[data-offer] input[value=closer]").uncheck();
  await page.getByRole("button",{name:"Перенести состав в заявку"}).click();
  await page.waitForURL(/\/audit\//);
  for (const path of ["/privacy/", "/consent/"]) {
    assert.equal(await page.locator(`form a[href="${path}"]`).count(), 1);
    assert.equal(await page.locator(`footer a[href="${path}"]`).count(), 1);
  }
  assert.equal(await page.getByRole("link", {name:"Написать основателю"}).getAttribute("href"), "https://t.me/nagornykhcorporation");
  for (const role of ["hunter", "lead"]) assert(await page.locator(`[data-audit] input[value="${role}"]`).isChecked());
  const task = "Проверка из Chrome. После отправки КП сделки остаются без следующего шага.";
  const contact = "visitor-browser@example.test";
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
    }
  }

  const mobile = await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  observe(mobile);
  await stable(mobile);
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
  await mobile.getByRole("button", {name:"Сложная заявка"}).tap();
  assert.match(await mobile.locator("[data-step-label]").innerText(), /01 \/ 05/);
  for (let step = 2; step <= 5; step++) await mobile.getByRole("button", {name:"Дальше"}).tap();
  await visible(mobile.getByText("Менеджер ответит сегодня до 18:00", {exact:true}));
  await mobile.locator(".editor-bar").evaluate(node => node.scrollIntoView());
  await delay(375);
  await screenshot(mobile, "mobile-editor");
  await mobile.locator(".roi").evaluate(node => node.scrollIntoView());
  await screenshot(mobile, "mobile-calculator");
  await mobile.locator("[data-calc=leads]").tap();
  assert.notEqual(await mobile.locator("[data-calc=leads]").inputValue(), "200");
  await mobile.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await screenshot(mobile, "mobile-finale");

  const reduced = await browser.newPage({viewport:{width:1440,height:900},reducedMotion:"reduce"});
  observe(reduced);
  await stable(reduced);
  await visible(reduced.locator(".word-frame .word-stage.is-drawn canvas"));
  assert.equal(await reduced.locator(".demo-section").evaluate(node=>node.classList.contains("is-scroll")), false);
  assert.equal(await reduced.locator(".word-frame").getAttribute("tabindex"), null);
  await reduced.getByRole("button",{name:"Результат"}).click();
  await visible(reduced.getByText("Запись подтверждена", {exact:true}));
  await reduced.locator(".desktop-nav a[href='/agency/']").click();
  await reduced.waitForURL(url + "/agency/");
  assert(await reduced.locator("[data-page-transition]").isHidden());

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
  assert.equal(await broken.locator(".connector-still i").count(), 3);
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
  await visible(nojs.getByRole("link", {name:"Разобрать мою воронку"}).first());
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(consoleErrors, []);
  console.log(`PASS: ${layout.length} проверок ширины, desktop/mobile, три Canvas-сцены, четыре перехода, клавиатура, две сделки, смета, ползунки и ROI, SMTP отказ/повтор, reduced motion, отказ Canvas, задержка шрифта, режим без JS.`);
} finally { await browser.close(); }
