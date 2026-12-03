const numberFormat = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
const pretty = (value) => numberFormat.format(value);
const money = (value) => `${pretty(value)} ₽`;

export function initOffer(offer) {
  const choices = [...offer.querySelectorAll("input[name=role]")];
  const calc = document.querySelector("[data-calculator]");
  const result = calc.querySelector(".roi-result");
  const inputs = [...calc.querySelectorAll("[data-calc]")];
  const display = {
    leads: pretty, loss: (value) => `${pretty(value)}%`, ticket: money,
    margin: (value) => `${pretty(value)}%`, conversion: (value) => `${pretty(value)}%`,
  };

  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const net = calc.querySelector("[data-net]");
  const announcement = document.querySelector("[data-roi-announcement]");
  let displayed = null;
  let frame = 0;
  let announceTimer = 0;
  let target = null;

  function showEffect(value) {
    if (value === target) return;
    target = value;
    cancelAnimationFrame(frame);
    const initial = displayed ?? target;
    if (reduced.matches || initial === target) {
      displayed = target;
      net.textContent = money(target);
      return;
    }
    const start = performance.now();
    function draw(now) {
      const elapsed = Math.min(1, (now - start) / 380);
      displayed = initial + (target - initial) * (1 - (1 - elapsed) ** 3);
      net.textContent = money(elapsed === 1 ? target : Math.round(displayed));
      if (elapsed < 1) frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
  }

  function update(announce = false) {
    const totals = choices.filter((input) => input.checked).reduce((sum, input) => ({
      setup: sum.setup + Number(input.dataset.setup),
      monthly: sum.monthly + Number(input.dataset.monthly),
    }), { setup: Number(offer.dataset.baseSetup), monthly: Number(offer.dataset.baseMonthly) });
    offer.querySelector("[data-price-setup]").textContent = money(totals.setup);
    offer.querySelector("[data-price-monthly]").textContent = money(totals.monthly);

    const values = {};
    for (const input of inputs) {
      const key = input.dataset.calc;
      const value = input.valueAsNumber;
      const text = display[key](value);
      values[key] = value;
      input.style.setProperty("--range-value", `${100 * (value - Number(input.min)) / (Number(input.max) - Number(input.min))}%`);
      input.setAttribute("aria-valuetext", text);
      calc.querySelector(`[data-value="${key}"]`).textContent = text;
    }
    const { leads, loss, ticket, margin, conversion } = values;
    const recovered = leads * loss / 100;
    const missed = recovered * conversion / 100;
    const revenue = missed * ticket;
    const effect = Math.round((revenue * margin / 100 - totals.monthly) * 100) / 100;
    result.dataset.state = effect > 0 ? "positive" : "nonpositive";
    showEffect(effect);
    calc.querySelector("[data-recovered]").textContent = `${pretty(recovered)} в мес.`;
    calc.querySelector("[data-missed]").textContent = `${pretty(missed)} в мес.`;
    calc.querySelector("[data-revenue]").textContent = money(revenue);
    calc.querySelector("[data-hours]").textContent = `${pretty(leads * 5 / 60)} ч/мес.`;
    calc.querySelector("[data-payback]").textContent = effect > 0 ? `${pretty(totals.setup / effect)} мес.` : "—";
    calc.querySelector("[data-effect-note]").textContent = effect > 0
      ? "Срок после выхода на указанный месячный эффект."
      : "При этих вводных внедрение не окупается.";
    if (announce) {
      clearTimeout(announceTimer);
      announceTimer = setTimeout(() => {
        announcement.textContent = `Чистый эффект в месяц: ${money(effect)}. Продаж из возвращённых заявок: ${pretty(missed)}.`;
      }, 420);
    }
  }
  offer.addEventListener("change", () => update(true));
  calc.addEventListener("input", () => update(true));
  addEventListener("pageshow", () => update());
  update();
}
