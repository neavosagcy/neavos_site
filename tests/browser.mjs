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
  await page.locator("[data-page-transition]").waitFor({state:"hidden"});
};
const screenshot = (page, name) => page.screenshot({path: `${output}/${name}.png`});
const visible = async (locator) => { await locator.waitFor({state:"visible", timeout:maxWait}); assert(await locator.isVisible()); };
const canvasSignature = (page, selector) => page.locator(selector).evaluate(node => node.toDataURL());
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const paths = ["/", "/sales/", "/agency/", "/audit/", "/privacy/"];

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
  await delay(800);
  const openingHeader = page.locator(".header");
  assert.equal(await openingHeader.evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)");
  const cta = page.getByRole("link", { name: "Разобрать мою воронку" }).first();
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
  assert(await page.locator(".word-frame").evaluate(node => node.style.getPropertyValue("--light-x")));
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

  const homeDeal = page.locator("[data-deal][data-ready]");
  await visible(homeDeal);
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
  await forward.click();
  assert.match(await homeDeal.locator("[data-step-label]").innerText(), /02 \/ 05/);
  assert.equal((await forward.boundingBox()).y, nextBefore.y);
  assert.equal(await page.evaluate(() => scrollY), scrollBefore);
  await delay(410);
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
  const closingCta = page.locator("[data-closing-cta]");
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
  const finalView = await page.locator(".footer-reveal").boundingBox();
  assert(finalView.y >= -2 && finalView.y + finalView.height <= 902);
  assert.equal(await page.getByRole("link", {name:"Наверх"}).count(), 0);
  const handsBounds = await page.locator(".hands-art").boundingBox();
  assert(Math.abs(handsBounds.width - 1440) < 1);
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
  await page.mouse.move(5, 5);
  await delay(1800);
  const footerRest = await canvasSignature(page, ".footer-mark canvas");
  const footerLinks = await page.locator(".footer-grid").boundingBox();
  await page.mouse.move(footerLinks.x + footerLinks.width * .65, footerLinks.y + 17);
  await delay(175);
  assert.notEqual(await canvasSignature(page, ".footer-mark canvas"), footerRest);
  await screenshot(page, "desktop-footer-glow");
  const lit = await canvasSignature(page, ".footer-mark canvas");
  await delay(260);
  assert.notEqual(await canvasSignature(page, ".footer-mark canvas"), lit);
  await page.waitForFunction(rest => document.querySelector(".footer-mark canvas").toDataURL() === rest, footerRest);
  await delay(270);
  assert.equal(await canvasSignature(page, ".footer-mark canvas"), footerRest);
  await page.mouse.move(8, 8);

  await page.evaluate(() => scrollTo(0,0));
  const navigation = [
    [".desktop-nav a[href='/sales/']", "/sales/", "slide"],
    [".desktop-nav a[href='/agency/']", "/agency/", "focus"],
    [".desktop-nav a[href='/audit/']", "/audit/", "bands"],
    [".brand", "/", "outline"],
    [".desktop-nav a[href='/sales/']", "/sales/", "slide"],
  ];
  for (const [selector, destination, variant] of navigation) {
    await page.evaluate(() => scrollTo(0,0));
    await page.locator(selector).click();
    await page.waitForURL(url + destination);
    const overlay = page.locator(`[data-variant="${variant}"][data-phase="arrive"]`);
    await visible(overlay);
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
      await page.locator(".agency-principle").waitFor();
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
  await page.locator('.overview-lanes a[href="/sales/#module-operator"]').click();
  await page.waitForURL(url + "/sales/#module-operator");
  await visible(page.locator("#module-operator:target"));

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
  await visible(demo.getByText("Индивидуальные условия и счёт на компанию", {exact:true}));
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
  await page.getByText("Подписка для команды", {exact:true}).click();
  await visible(page.getByText("Сверить оплату сегодня", {exact:true}));
  assert.equal(await page.locator(".insight-case[open]").count(), 1);

  const price = async (selector, amount) => page.waitForFunction(([selector, amount]) => document.querySelector(selector).textContent.replace(/\s/g, "") === amount, [selector, amount]);
  await price("[data-price-setup]", "120000₽");
  await price("[data-price-monthly]", "30000₽");
  await price("[data-net]", "30000₽");
  await price("[data-payback]", "4мес.");
  await price("[data-missed]", "4вмес.");
  await price("[data-revenue]", "120000₽");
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
  await price("[data-net]", "-55000₽");
  const average = page.locator("[data-calc=ticket]");

  await visible(page.getByText("При этих вводных внедрение не окупается."));
  for (let tick = 0; tick < 40; tick++) await average.press("ArrowRight");
  await price("[data-net]", "25000₽");
  await price("[data-payback]", "14мес.");
  await page.locator(".roi").evaluate(node => node.scrollIntoView());
  await screenshot(page, "desktop-calculator");
  await page.getByRole("button",{name:"Перенести состав в заявку"}).click();
  await page.waitForURL(/\/audit\//);
  await visible(page.getByRole("heading", {name: "Разобрать мою воронку"}));
  assert.equal(await page.locator("form .permission a").count(), 0);
  assert.equal(await page.locator("footer nav[aria-label='Документы'] a").count(), 1);
  assert.match(await page.locator("form .permission label").innerText(), /на условиях политики конфиденциальности/);
  assert.equal(await page.getByRole("link", {name:"Написать основателю"}).getAttribute("href"), "https://t.me/nagornykhcorporation");
  for (const role of ["hunter", "closer", "operator", "farmer", "lead"]) assert(await page.locator(`[data-audit] input[value="${role}"]`).isChecked());
  const telegram = page.getByRole("link", {name:"Написать основателю"});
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
    }
  }

  const mobile = await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  observe(mobile);
  await stable(mobile);
  const mobileDemo = mobile.locator("[data-deal][data-ready]");
  await mobileDemo.waitFor();
  await mobileDemo.locator("[data-branch=complex]").tap();
  const mobileNext = mobileDemo.getByRole("button", {name:"Дальше"});
  await mobileNext.scrollIntoViewIfNeeded();
  const mobileControls = await mobileNext.boundingBox();
  for (let step = 2; step <= 5; step++) {
    await mobileNext.tap();
    assert.equal((await mobileNext.boundingBox()).y, mobileControls.y);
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
  await mobile.getByText("Комплектация офиса", {exact:true}).tap();
  await visible(mobile.getByText("Согласовать график завтра", {exact:true}));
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
