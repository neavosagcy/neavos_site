import { dealConnector } from "./scenes.js";

const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const routeNames = { standard: "Типовая заявка", complex: "Сложная заявка" };
const scrollDeal = matchMedia("(min-height: 650px) and (prefers-reduced-motion: no-preference)");
const stepNumber = (index) => String(index + 1).padStart(2, "0");

function makeHistory(list, steps) {
  const items = steps.map(({ buyer, agent }) => {
    const item = document.createElement("li");
    const from = document.createElement("div");
    const reply = document.createElement("div");
    from.textContent = `Покупатель: ${buyer}`;
    reply.textContent = `ИИ-отдел: ${agent}`;
    item.append(from, reply);
    return item;
  });
  list.replaceChildren(...items);
}

export async function initDeal(section) {
  const response = await fetch("/assets/deal.json");
  if (!response.ok) return;
  const data = await response.json();
  const panel = section.querySelector("[data-deal]");
  const branches = [...panel.querySelectorAll("[data-branch]")];
  const steps = [...panel.querySelectorAll("[data-step]")];
  const history = panel.querySelector("[data-history]");
  const event = panel.querySelector("[data-event]");
  const field = panel.querySelector("[data-field]");
  const scrollPanels = panel.querySelectorAll(".chat-panel, .crm-panel");
  const chat = panel.querySelector(".chat-panel");
  chat.addEventListener("wheel", (event) => {
    if (!event.cancelable || event.ctrlKey || event.shiftKey || !event.deltaY ||
        chat.scrollHeight <= chat.clientHeight) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1;
    window.scrollBy({ top: event.deltaY * unit, behavior: "instant" });
  }, { passive: false });
  const detail = panel.querySelector("[data-detail]");
  const prev = panel.querySelector("[data-prev]");
  const next = panel.querySelector("[data-next]");
  const announcer = panel.querySelector("[data-announcer]");
  const connect = dealConnector(panel.querySelector(".editor-stage"));
  const param = new URLSearchParams(location.search).get("branch");
  let branch = param === "complex" ? "complex" : "standard";
  let index = 0;
  let previousState = "";
  let transitions = [];
  const track = section.querySelector(".demo-track");
  const story = section.querySelector(".demo-sticky");
  let queued = false;
  function scrollGeometry() {
    return { top: track.getBoundingClientRect().top + scrollY, distance: track.offsetHeight - story.offsetHeight };
  }
  function alignManualStep() {
    if (!section.classList.contains("is-scroll")) return;
    const { top, distance } = scrollGeometry();
    if (scrollY >= top - 1 && scrollY <= top + distance + 1) {
      window.scrollTo({ top: top + distance * (index + .5) / steps.length, behavior: "instant" });
    }
  }
  const buyerCard = panel.querySelector("[data-buyer]");
  const agentCard = panel.querySelector(".message.agent");

  function render(announce = false) {
    const route = [...data.common, ...data[branch]];
    const state = route[index];
    scrollPanels.forEach((element) => { element.scrollTop = 0; });
    const final = index === route.length - 1;
    const standard = branch === "standard";
    panel.querySelector("[data-step-label]").textContent = `${stepNumber(index)} / 05 · ${data.steps[index]}`;
    panel.querySelector("[data-buyer-text]").textContent = state.buyer;
    panel.querySelector("[data-agent-text]").textContent = state.agent;
    field.querySelector("dt").textContent = state.field;
    field.querySelector("dd").textContent = state.value;
    field.toggleAttribute("data-confirmed", final && standard);
    detail.hidden = index < 3;
    if (!detail.hidden) {
      detail.querySelector("dt").textContent = !standard && final ? route[3].field : "Ответственный";
      detail.querySelector("dd").textContent = !standard && final ? route[3].value : standard ? "ИИ-отдел" : "Менеджер отдела продаж";
    }
    event.hidden = !state.event;
    event.textContent = state.event || "";
    event.toggleAttribute("data-handoff", !standard);
    history.open = false;
    history.hidden = !final || standard;
    if (!history.hidden) makeHistory(history.querySelector("ol"), route);
    branches.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.branch === branch)));
    steps.forEach((button, step) => {
      if (step === index) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
    });
    prev.disabled = index === 0;
    next.disabled = final;
    if (announce) announcer.textContent = `${routeNames[branch]}. ${data.steps[index]}. ${state.field}: ${state.value}.`;
    const stateKey = `${branch}:${index}`;
    if (previousState && previousState !== stateKey && !reduce.matches) {
      transitions.forEach((animation) => animation.cancel());
      connect();
      const product = section.hasAttribute("data-product-deal");
      transitions = [buyerCard, agentCard, field].map((element, order) => {
        const appearance = product
          ? order === 2
            ? [{ clipPath: "inset(0 100% 0 0 round 10px)", opacity: .7 }, { clipPath: "inset(0 round 10px)", opacity: 1 }]
            : [{ opacity: .35, transform: `translateX(${order ? -11 : 11}px)` }, { opacity: 1, transform: "translateX(0)" }]
          : [{ opacity: .5, transform: "translateY(7px)" }, { opacity: 1, transform: "translateY(0)" }];
        return element.animate(appearance, { duration: product ? 410 : 315, delay: order * (product ? 82 : 32), easing: "cubic-bezier(.16,1,.3,1)" });
      });
    } else {
      connect();
    }
    previousState = stateKey;
  }

  branches.forEach((button) => button.addEventListener("click", () => {
    if (branch === button.dataset.branch) return;
    branch = button.dataset.branch;
    index = 0;
    render(true);
    alignManualStep();
  }));
  function jump(target) {
    index = Math.max(0, Math.min(steps.length - 1, target));
    render(true);
    alignManualStep();
  }
  prev.addEventListener("click", () => {
    jump(index - 1);
    if (prev.disabled) steps[index].focus({ preventScroll: true });
  });
  next.addEventListener("click", () => {
    jump(index + 1);
    if (next.disabled) steps[index].focus({ preventScroll: true });
  });
  steps.forEach((button) => button.addEventListener("click", () => jump(Number(button.dataset.step))));
  scrollPanels.forEach((element) => {
    element.tabIndex = 0;
    element.addEventListener("scroll", () => connect(false), { passive: true });
  });
  reduce.addEventListener("change", () => { if (reduce.matches) transitions.forEach((animation) => animation.cancel()); });
  panel.setAttribute("data-ready", "");
  panel.querySelector("[data-static-deal]").hidden = true;
  panel.querySelectorAll("[data-interactive]").forEach((element) => { element.hidden = false; });
  render();

  if (!section.hasAttribute("data-scroll-deal")) return;
  function followScroll() {
    queued = false;
    if (!section.classList.contains("is-scroll") || history.open) return;
    const { top, distance } = scrollGeometry();
    if (distance <= 0 || scrollY < top - 1 || scrollY > top + distance + 1) return;
    const step = Math.max(0, Math.min(steps.length - 1, Math.floor((scrollY - top) / distance * steps.length)));
    if (step === index) return;
    index = step;
    render();
  }

  function queue() {
    if (queued || !scrollDeal.matches) return;
    queued = true;
    requestAnimationFrame(followScroll);
  }
  function setMode() {
    section.classList.toggle("is-scroll", scrollDeal.matches);
    queue();
  }
  addEventListener("scroll", queue, { passive: true });
  addEventListener("resize", queue);
  scrollDeal.addEventListener("change", setMode);
  setMode();
}
