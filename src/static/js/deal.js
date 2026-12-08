import { dealConnector } from "./scenes.js";

const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const routeNames = { standard: "Типовая заявка", complex: "Сложная заявка" };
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
  const history = section.querySelector("[data-history]");
  const event = panel.querySelector("[data-event]");
  const field = panel.querySelector("[data-field]");
  const scrollPanels = panel.querySelectorAll(".chat-panel, .crm-panel");
  const detail = panel.querySelector("[data-detail]");
  const prev = panel.querySelector("[data-prev]");
  const next = panel.querySelector("[data-next]");
  const announcer = panel.querySelector("[data-announcer]");
  const connect = dealConnector(panel.querySelector(".editor-stage"));
  const param = new URLSearchParams(location.search).get("branch");
  let branch = param === "complex" ? "complex" : "standard";
  let index = 0;
  let previousState = "";
  let transition;
  const buyerCard = panel.querySelector("[data-buyer]");
  const agentCard = panel.querySelector(".message.agent");

  function render(announce = false) {
    const route = data[branch];
    const state = route[index];
    scrollPanels.forEach((element) => { element.scrollTop = 0; });
    const final = index === route.length - 1;
    const standard = branch === "standard";
    panel.querySelector("[data-step-label]").textContent = `${stepNumber(index)} / ${String(steps.length).padStart(2, "0")} · ${data.steps[index]}`;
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
    history.inert = !final;
    if (final) makeHistory(history.querySelector("ol"), route);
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
      transition?.revert();
      transition = window.gsap?.fromTo([buyerCard, agentCard, field],
        { opacity: .65, x: 18 },
        { opacity: 1, x: 0, duration: .4, stagger: .035, ease: "power2.out", clearProps: "opacity,transform" });
    }
    previousState = stateKey;
  }

  branches.forEach((button) => button.addEventListener("click", () => {
    if (branch === button.dataset.branch) return;
    branch = button.dataset.branch;
    index = 0;
    render(true);
  }));
  function jump(target) {
    index = Math.max(0, Math.min(steps.length - 1, target));
    render(true);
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
  reduce.addEventListener("change", () => { if (reduce.matches) transition?.revert(); });
  panel.setAttribute("data-ready", "");
  panel.querySelector("[data-static-deal]").hidden = true;
  panel.querySelectorAll("[data-interactive]").forEach((element) => { element.hidden = false; });
  render();
}
