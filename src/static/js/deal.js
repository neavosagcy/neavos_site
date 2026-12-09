const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const routeNames = { standard: "Типовая заявка", complex: "Сложная заявка" };
const stepNumber = (index) => String(index + 1).padStart(2, "0");

function initConnector(stage, gsap) {
  const buyer = stage.querySelector("[data-buyer]");
  const field = stage.querySelector("[data-field]");
  const route = stage.querySelector(".connector-route");
  const signal = stage.querySelector(".connector-signal");
  const trail = stage.querySelector(".connector-trail");
  const pulse = stage.querySelector(".connector-pulse");
  const arrival = stage.querySelector(".connector-arrival");
  const start = stage.querySelector(".connector-start");
  const end = stage.querySelector(".connector-end");
  const buyerSlide = buyer.closest("[data-deal-slide]");
  const fieldSlide = field.closest("[data-deal-slide]");
  const travel = { progress: 0 };
  let length = 0;
  let tail = 0;
  let animation;

  function drawSignal() {
    const distance = length * travel.progress;
    const point = route.getPointAtLength(distance);
    pulse.setAttribute("cx", point.x);
    pulse.setAttribute("cy", point.y);
    trail.setAttribute("stroke-dashoffset", tail - distance);
  }

  function slideOffset(slide) {
    return slide.getBoundingClientRect().left - slide.parentElement.getBoundingClientRect().left;
  }

  function layout() {
    const scene = stage.getBoundingClientRect();
    const from = buyer.getBoundingClientRect();
    const to = field.getBoundingClientRect();
    const fromRight = from.right - slideOffset(buyerSlide);
    const toLeft = to.left - slideOffset(fieldSlide);
    const stacked = toLeft < fromRight;
    const x1 = fromRight - scene.left;
    const x2 = toLeft + (stacked ? to.width : 0) - scene.left;
    const y1 = from.top + from.height / 2 - scene.top;
    const y2 = to.top + to.height / 2 - scene.top;
    const turn = stacked ? scene.width - 8 : (x1 + x2) / 2;
    const path = `M ${x1} ${y1} H ${turn} V ${y2} H ${x2}`;
    route.setAttribute("d", path);
    trail.setAttribute("d", path);
    start.setAttribute("x", x1 - 2);
    start.setAttribute("y", y1 - 2);
    end.setAttribute("x", x2 - 2);
    end.setAttribute("y", y2 - 2);
    arrival.setAttribute("cx", x2);
    arrival.setAttribute("cy", y2);
    length = route.getTotalLength();
    tail = Math.min(42, length * .35);
    trail.setAttribute("stroke-dasharray", `${tail} ${length + tail}`);
    drawSignal();
  }

  function sendSignal() {
    if (!gsap || reduce.matches || !length) return;
    firstView.disconnect();
    animation?.revert();
    travel.progress = 0;
    drawSignal();
    const duration = Math.min(1.2, Math.max(.68, length / 290));
    animation = gsap.timeline({ delay: .12 })
      .set(signal, { opacity: 1 }, 0)
      .to(travel, { progress: 1, duration, ease: "none", onUpdate: drawSignal }, 0)
      .to(signal, { opacity: 0, duration: .18, ease: "power1.out" }, duration)
      .fromTo(arrival, { opacity: 1, attr: { r: 4 } }, {
        opacity: 0, attr: { r: 11 }, duration: .32, ease: "power2.out", immediateRender: false,
      }, duration);
  }

  const geometry = new ResizeObserver(layout);
  [stage, buyer, field].forEach((element) => geometry.observe(element));
  const firstView = new IntersectionObserver(([entry]) => {
    if (entry.intersectionRatio >= .88) sendSignal();
  }, { threshold: .88 });
  if (gsap && !reduce.matches) firstView.observe(route);
  reduce.addEventListener("change", () => { if (reduce.matches) animation?.revert(); });
  return sendSignal;
}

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
  const detail = panel.querySelector("[data-detail]");
  const prev = panel.querySelector("[data-prev]");
  const next = panel.querySelector("[data-next]");
  const announcer = panel.querySelector("[data-announcer]");
  const gsap = window.gsap;
  const sendSignal = initConnector(panel.querySelector(".editor-stage"), gsap);
  const slides = [...panel.querySelectorAll("[data-deal-slide]")];
  const param = new URLSearchParams(location.search).get("branch");
  let branch = param === "complex" ? "complex" : "standard";
  let index = 0;
  let transition;
  let outgoing = [];

  function discardOutgoing() {
    outgoing.forEach((slide) => slide.remove());
    outgoing = [];
  }

  function stopTransition() {
    transition?.revert();
    transition = null;
    discardOutgoing();
  }

  function captureOutgoing() {
    outgoing = slides.map((slide) => {
      const snapshot = slide.cloneNode(true);
      snapshot.removeAttribute("data-deal-slide");
      snapshot.className = "deal-outgoing";
      snapshot.setAttribute("aria-hidden", "true");
      snapshot.inert = true;
      slide.after(snapshot);
      return snapshot;
    });
  }

  function animateSlides(direction) {
    const distance = (_, slide) => direction * Math.min(72, slide.clientWidth * .19);
    transition = gsap.timeline({ defaults: { duration: .4, ease: "power2.inOut" } })
      .to(outgoing, { x: (index, slide) => -distance(index, slide), opacity: 0, onComplete: discardOutgoing }, 0)
      .fromTo(slides, { x: distance, opacity: .14 }, { x: 0, opacity: 1, clearProps: "transform,opacity" }, 0);
  }

  function render(direction = 0) {
    stopTransition();
    const animated = direction && !reduce.matches && gsap;
    if (animated) captureOutgoing();
    const route = data[branch];
    const state = route[index];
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
    if (direction) announcer.textContent = `${routeNames[branch]}. ${data.steps[index]}. ${state.field}: ${state.value}.`;
    if (animated) {
      animateSlides(direction);
      sendSignal();
    }
  }

  branches.forEach((button) => button.addEventListener("click", () => {
    if (branch === button.dataset.branch) return;
    branch = button.dataset.branch;
    index = 0;
    render(branch === "complex" ? 1 : -1);
  }));
  function jump(target) {
    const nextIndex = Math.max(0, Math.min(steps.length - 1, target));
    if (nextIndex === index) return;
    const direction = Math.sign(nextIndex - index);
    index = nextIndex;
    render(direction);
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
  reduce.addEventListener("change", () => { if (reduce.matches) stopTransition(); });

  // Keep an aligned fragment in view when the interactive demo replaces its fallback.
  const fragment = document.querySelector(":target");
  const fragmentTop = fragment?.getBoundingClientRect().top;
  panel.setAttribute("data-ready", "");
  panel.querySelector("[data-static-deal]").hidden = true;
  panel.querySelectorAll("[data-interactive]").forEach((element) => { element.hidden = false; });
  render();
  if (fragment && Math.abs(fragmentTop) <= 1 && Math.abs(fragment.getBoundingClientRect().top - fragmentTop) > 1) {
    fragment.scrollIntoView({ block: "start", behavior: "instant" });
  }
}
