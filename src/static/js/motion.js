const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const routes = new Set(["/", "/sales/", "/agency/", "/audit/"]);
const variants = ["slide", "focus", "bands", "outline"];

export function initNavigation(overlay) {
  const page = document.documentElement;
  let leaving = false;
  let timer = 0;
  let go = null;

  function clear() {
    clearTimeout(timer);
    timer = 0;
    leaving = false;
    go = null;
    delete page.dataset.entry;
    overlay.hidden = true;
    delete overlay.dataset.phase;
    delete overlay.dataset.variant;
    overlay.classList.remove("after-press");
    document.querySelector("[data-closing-cta]")?.removeAttribute("data-pressed");
  }

  if (page.dataset.entry) {
    overlay.dataset.variant = page.dataset.entry;
    const intro = page.dataset.entry === "intro";
    overlay.dataset.phase = intro ? "intro" : "arrive";
    overlay.hidden = false;
    timer = setTimeout(clear, intro ? 2370 : 1070);
  }

  function start(destination, link) {
    if (leaving) return;
    let variant;
    try {
      const cursor = Number(sessionStorage.getItem("neavos:motion-index")) || 0;
      variant = variants[cursor % variants.length];
      sessionStorage.setItem("neavos:motion-index", String((cursor + 1) % variants.length));
      sessionStorage.setItem("neavos:entry", JSON.stringify({ path: destination.pathname, at: Date.now(), variant }));
    } catch {
      location.assign(destination.href);
      return;
    }
    clearTimeout(timer);
    delete page.dataset.entry;
    leaving = true;
    go = () => location.assign(destination.href);
    const closing = link.hasAttribute("data-closing-cta");
    if (closing) link.dataset.pressed = "";
    overlay.dataset.variant = variant;
    overlay.dataset.phase = "depart";
    overlay.hidden = false;
    overlay.classList.toggle("after-press", closing);
    timer = setTimeout(go, closing ? 545 : 440);
  }

  if (routes.has(location.pathname)) {
    document.addEventListener("click", (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey || reduce.matches) return;
      const link = event.target.closest("a[href]");
      if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      const destination = new URL(link.href, location.href);
      if (destination.origin !== location.origin || !routes.has(destination.pathname) ||
          (destination.pathname === location.pathname && destination.search === location.search)) return;
      event.preventDefault();
      start(destination, link);
    });
  }
  addEventListener("pageshow", ({ persisted }) => { if (persisted) clear(); });
  addEventListener("keydown", (event) => {
    if (event.key === "Escape" && overlay.dataset.phase === "intro") clear();
  });
  reduce.addEventListener("change", () => {
    if (!reduce.matches) return;
    if (go) go();
    clear();
  });
}

export function initSectionMotion() {
  const sections = [...document.querySelectorAll("[data-inview], [data-process] > li")];
  const observer = new IntersectionObserver((entries) => {
    let sequence = 0;
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      target.dataset.entered = "";
      if (!reduce.matches && target.matches("[data-process] > li") && !target.closest(".process-route")) {
        target.animate(
          [{ transform: "translateY(12px)", opacity: .76 }, { transform: "translateY(0)", opacity: 1 }],
          { duration: 510, delay: Math.min(210, sequence++ * 65), easing: "cubic-bezier(.16,1,.3,1)" },
        );
      }
      observer.unobserve(target);
    }
  }, { threshold: .22 });
  sections.forEach((section) => observer.observe(section));
  const process = document.querySelector(".process");
  if (process) initProcessRoute(process);
}

function initProcessRoute(process) {
  const route = process.querySelector(".process-route");
  const rows = [...route.querySelectorAll(".process-list li")];
  const meter = process.querySelector(".process-meter");
  const svg = route.querySelector(".route-track");
  const back = svg.querySelector(".route-back");
  const ink = svg.querySelector(".route-ink");
  const dot = svg.querySelector(".route-point");
  let stations = [];
  let length = 0;
  let knots = [];
  let active = -1;
  let frame = 0;
  let currentY = null;
  let goalY = 0;

  function layout() {
    const bounds = route.getBoundingClientRect();
    const narrow = matchMedia("(max-width: 700px)").matches;
    stations = rows.map((row) => {
      const stop = row.querySelector(".chapter-stop").getBoundingClientRect();
      return { x: stop.left + stop.width / 2 - bounds.left, y: stop.top + stop.height / 2 - bounds.top };
    });
    const first = stations[0];
    const last = stations.at(-1);
    const start = { x: first.x + (narrow ? -9 : -Math.min(64, bounds.width * .055)), y: 1 };
    const finish = { x: last.x + (narrow ? 9 : Math.min(72, bounds.width * .07)), y: bounds.height - 2 };
    knots = [start, ...stations, finish];
    let path = `M ${start.x},${start.y}`;
    const segment = document.createElementNS(svg.namespaceURI, "path");
    start.distance = 0;
    for (let index = 1; index < knots.length; index++) {
      const from = knots[index - 1];
      const to = knots[index];
      const span = to.y - from.y;
      const middleX = (from.x + to.x) / 2;
      const middleY = from.y + span * .52;
      const curl = (index % 2 ? 1 : -1) * (narrow ? 12 : Math.min(93, bounds.width * .078));
      let curve;
      if (index === 2 || index === 4) {
        const rise = span * .16;
        curve = ` C ${from.x},${from.y + span * .22} ${middleX - curl},${middleY} ${middleX},${middleY}`
          + ` C ${middleX + curl},${middleY} ${middleX + curl * 1.15},${middleY - rise} ${middleX},${middleY - rise}`
          + ` C ${middleX - curl * 1.15},${middleY - rise} ${to.x},${to.y - span * .23} ${to.x},${to.y}`;
      } else {
        const third = span * .20;
        curve = ` C ${from.x},${from.y + third} ${middleX - curl},${middleY} ${middleX},${middleY}`
          + ` C ${middleX + curl},${middleY} ${to.x},${to.y - third} ${to.x},${to.y}`;
      }
      segment.setAttribute("d", `M ${from.x},${from.y}${curve}`);
      to.distance = from.distance + segment.getTotalLength();
      path += curve;
    }
    back.setAttribute("d", path);
    ink.setAttribute("d", path);
    length = finish.distance;
    route.dataset.animated = "";
    currentY = null;
    update();
  }

  function draw() {
    frame = 0;
    if (!length) return;
    currentY = currentY === null || reduce.matches ? goalY : currentY + (goalY - currentY) * .20;
    const previousKnot = Math.min(knots.length - 2, Math.max(0, knots.findLastIndex((stop) => stop.y <= currentY)));
    const from = knots[previousKnot];
    const to = knots[previousKnot + 1];
    const progress = Math.min(1, Math.max(0, (currentY - from.y) / (to.y - from.y)));
    const distance = from.distance + (to.distance - from.distance) * progress;
    const point = back.getPointAtLength(distance);
    dot.setAttribute("cx", point.x.toFixed(2));
    dot.setAttribute("cy", point.y.toFixed(2));
    ink.style.strokeDashoffset = String(1 - distance / length);
    const next = stations.findLastIndex((stop) => stop.distance <= distance + .35);
    if (active !== next) {
      rows.forEach((row, index) => {
        row.toggleAttribute("data-current", index === next);
        row.toggleAttribute("data-reached", index <= next);
      });
      active = next;
      meter.firstElementChild.textContent = String(Math.max(1, next + 1)).padStart(2, "0");
      meter.style.setProperty("--progress", `${(next + 1) / rows.length * 100}%`);
    }
    if (!reduce.matches && Math.abs(goalY - currentY) > .3) frame = requestAnimationFrame(draw);
  }

  function update() {
    const rect = route.getBoundingClientRect();
    const reader = innerHeight * (innerWidth <= 700 ? .60 : .55);
    goalY = Math.max(0, Math.min(rect.height, reader - rect.top));
    if (!frame) frame = requestAnimationFrame(draw);
  }
  new ResizeObserver(layout).observe(route);
  addEventListener("scroll", update, { passive: true });
  addEventListener("resize", layout);
  reduce.addEventListener("change", update);
}

export function initScrollShell() {
  const header = document.querySelector(".header");
  const main = document.querySelector("main");
  const footer = document.querySelector(".footer-reveal");
  let previous = scrollY;
  let headerAnchor = previous;
  let scrollTime = 0;
  let frame = 0;
  let drift = 0;
  let wanted = 0;
  header.classList.add("motion-header");
  header.toggleAttribute("data-floating", scrollY >= header.offsetHeight);

  footer?.addEventListener("focusin", ({ target }) => {
    if (getComputedStyle(footer).position !== "sticky") return;
    if (main.getBoundingClientRect().bottom > target.getBoundingClientRect().top) {
      scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
    }
  });

  function paint(time) {
    frame = 0;
    if (time - scrollTime > 44) wanted *= .77;
    drift += (wanted - drift) * .19;
    if (Math.abs(drift) > .12 || Math.abs(wanted) > .12) {
      main.style.setProperty("--curtain-drift", `${drift.toFixed(2)}px`);
      frame = requestAnimationFrame(paint);
    } else {
      main.style.removeProperty("--curtain-drift");
    }
  }

  addEventListener("scroll", () => {
    const current = Math.max(0, scrollY);
    const delta = current - previous;
    previous = current;
    header.toggleAttribute("data-floating", current >= header.offsetHeight);
    if (current < header.offsetHeight || current < headerAnchor - 65) {
      header.removeAttribute("data-away");
      headerAnchor = current;
    } else if (current > headerAnchor + 13) {
      header.setAttribute("data-away", "");
      headerAnchor = current;
    }
    if (!footer || reduce.matches || main.getBoundingClientRect().bottom > innerHeight + 55) return;
    wanted = Math.max(-9, Math.min(14, delta * .56));
    scrollTime = performance.now();
    if (!frame) frame = requestAnimationFrame(paint);
  }, { passive: true });

  reduce.addEventListener("change", () => {
    if (!reduce.matches) return;
    cancelAnimationFrame(frame);
    frame = 0;
    drift = wanted = 0;
    main.style.removeProperty("--curtain-drift");
  });
}
