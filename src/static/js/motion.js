const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const routes = new Set(["/", "/sales/", "/agency/", "/audit/"]);
const variants = ["slide", "focus", "bands", "outline"];

export function initNavigation(overlay, stopScroll) {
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

  function finish() {
    if (go) {
      const navigate = go;
      go = null;
      clearTimeout(timer);
      navigate();
    } else if (!leaving) {
      clear();
    }
  }

  overlay.addEventListener("animationend", ({ target }) => {
    if (target === overlay) finish();
  });

  if (page.dataset.entry) {
    overlay.dataset.variant = page.dataset.entry;
    const intro = page.dataset.entry === "intro";
    overlay.dataset.phase = intro ? "intro" : "arrive";
    overlay.hidden = false;
    timer = setTimeout(clear, intro ? 2450 : 1770);
  }

  function start(destination, link) {
    if (leaving) return;
    stopScroll();
    let variant;
    try {
      const cursor = Number(sessionStorage.getItem("neavos:motion-index")) || 0;
      variant = variants[cursor % variants.length];
      sessionStorage.setItem("neavos:motion-index", String((cursor + 1) % variants.length));
    } catch {
      location.assign(destination.href);
      return;
    }
    clearTimeout(timer);
    delete page.dataset.entry;
    leaving = true;
    go = () => {
      try {
        const path = `${destination.pathname}${destination.search}${destination.hash}`;
        sessionStorage.setItem("neavos:entry", JSON.stringify({ path, at: Date.now(), variant }));
      } catch {
        // Continue with the regular document navigation when storage is disabled.
      }
      location.assign(destination.href);
    };
    const closing = link?.hasAttribute("data-closing-cta") ?? false;
    if (closing) link.dataset.pressed = "";
    overlay.dataset.variant = variant;
    overlay.dataset.phase = "depart";
    overlay.hidden = false;
    overlay.classList.toggle("after-press", closing);
    timer = setTimeout(finish, closing ? 1080 : 975);
  }

  if (routes.has(location.pathname)) {
    document.addEventListener("click", (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey || reduce.matches) return;
      const link = event.target.closest("a[href]");
      if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      const destination = new URL(link.href, location.href);
      if (destination.origin !== location.origin || !routes.has(destination.pathname)) return;
      if (destination.pathname === location.pathname && destination.search === location.search) {
        if (destination.hash && !link.matches(".skip")) {
          stopScroll();
          page.dataset.anchorScroll = "";
          requestAnimationFrame(() => { delete page.dataset.anchorScroll; });
        }
        return;
      }
      event.preventDefault();
      start(destination, link);
    });
    document.querySelector("[data-offer]")?.addEventListener("submit", (event) => {
      if (event.defaultPrevented || reduce.matches) return;
      event.preventDefault();
      const form = event.currentTarget;
      const destination = new URL(form.action);
      destination.search = new URLSearchParams(new FormData(form));
      start(destination);
    });
  }
  addEventListener("popstate", stopScroll);
  addEventListener("pagehide", () => clearTimeout(timer));
  addEventListener("pageshow", ({ persisted }) => { if (persisted) clear(); });
  addEventListener("keydown", (event) => {
    if (event.key === "Escape" && overlay.dataset.phase === "intro") clear();
  });
  reduce.addEventListener("change", () => {
    if (!reduce.matches) return;
    if (go) finish();
    clear();
  });
}

export function initDisclosures() {
  const gsap = window.gsap;
  if (!gsap) return;
  const disclosures = [...document.querySelectorAll("[data-disclosure]")].map((details) => {
    const summary = details.querySelector("summary");
    const body = details.querySelector(".disclosure-body");
    let expanded = details.open;
    let tween;

    function finish() {
      details.open = expanded;
      body.style.removeProperty("height");
      delete body.dataset.sliding;
    }

    function setExpanded(next) {
      if (next === expanded) return;
      const start = details.open ? body.getBoundingClientRect().height : 0;
      tween?.kill();
      expanded = next;
      if (!expanded && body.contains(document.activeElement)) summary.focus({ preventScroll: true });
      body.inert = !expanded;
      summary.setAttribute("aria-expanded", String(expanded));
      if (reduce.matches) {
        finish();
        return;
      }
      details.open = true;
      body.dataset.sliding = "";
      tween = gsap.fromTo(body, { height: start }, {
        height: expanded ? body.firstElementChild.getBoundingClientRect().height : 0,
        duration: .43, ease: "power3.inOut", onComplete: finish,
      });
    }

    summary.setAttribute("aria-expanded", String(expanded));
    summary.addEventListener("click", (event) => {
      event.preventDefault();
      if (!expanded && details.matches(".insight-case")) {
        for (const other of disclosures) {
          if (other.details !== details && other.details.parentElement === details.parentElement) other.setExpanded(false);
        }
      }
      setExpanded(!expanded);
    });

    return { details, setExpanded, settle: () => { tween?.kill(); finish(); } };
  });

  reduce.addEventListener("change", () => {
    if (reduce.matches) disclosures.forEach(({ settle }) => settle());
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
  let routeHeight = 0;
  let trigger;

  function layout() {
    const bounds = route.getBoundingClientRect();
    routeHeight = bounds.height;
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
    if (trigger) trigger.refresh();
    else update();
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

  const reader = () => innerWidth <= 700 ? "60%" : "55%";
  function update(scrollTrigger) {
    const position = scrollTrigger?.progress === undefined
      ? innerHeight * parseFloat(reader()) / 100 - route.getBoundingClientRect().top
      : scrollTrigger.progress * routeHeight;
    goalY = Math.max(0, Math.min(routeHeight, position));
    if (!frame) frame = requestAnimationFrame(draw);
  }
  trigger = window.ScrollTrigger?.create({
    trigger: route, start: () => `top ${reader()}`, end: () => `bottom ${reader()}`,
    onUpdate: update, onRefresh: update,
  });
  const observer = new ResizeObserver((entries) => {
    if (entries.some(({ target }) => target === route)) layout();
    else trigger?.refresh();
  });
  observer.observe(route);
  // The deal loads asynchronously and can move the process without resizing the track.
  if (trigger) observer.observe(process.closest("main"));
  if (!trigger) addEventListener("scroll", update, { passive: true });
  reduce.addEventListener("change", () => update(trigger));
}

export function initScrollShell() {
  const header = document.querySelector(".header");
  const main = document.querySelector("main");
  const footer = document.querySelector(".footer-reveal");
  const finalAnchor = document.getElementById("final");
  let previous = Math.max(0, scrollY);
  let headerHeight = header.offsetHeight;
  let upwardDistance = 0;
  let revealed = false;
  let scrollTime = 0;
  let frame = 0;
  let drift = 0;
  let wanted = 0;
  header.classList.add("motion-header");

  function updateHeader(current, delta) {
    const docked = current >= headerHeight;
    const threshold = innerWidth <= 700 ? 112 : 148;
    // Re-aligning a deep link after layout changes is not an upward scroll gesture.
    const atFinal = location.hash === "#final" && Math.abs(finalAnchor.getBoundingClientRect().top) <= 1;
    if (current <= 1 || delta > .5 || atFinal) {
      upwardDistance = 0;
      revealed = false;
    } else if (delta < 0 && docked && !revealed) {
      upwardDistance -= delta;
      revealed = upwardDistance >= threshold;
    }
    header.toggleAttribute("data-floating", docked);
    header.toggleAttribute("data-revealed", revealed);
    if (docked) header.style.removeProperty("--header-correction");
    else header.style.setProperty("--header-correction", `${current}px`);
  }

  updateHeader(previous, 0);
  new ResizeObserver(() => {
    headerHeight = header.offsetHeight;
    updateHeader(Math.max(0, scrollY), 0);
  }).observe(header);
  addEventListener("pageshow", ({ persisted }) => {
    if (!persisted) return;
    previous = Math.max(0, scrollY);
    upwardDistance = 0;
    revealed = false;
    header.querySelector(".mobile-nav").open = false;
    updateHeader(previous, 0);
  });

  if (footer) {
    new ResizeObserver(() => {
      // Let a tall footer reveal from its top, then scroll through the remaining content.
      footer.style.setProperty("--footer-height", `${footer.getBoundingClientRect().height}px`);
      footer.setAttribute("data-curtain", "");
    }).observe(footer, { box: "border-box" });
  }
  footer?.addEventListener("focusin", ({ target }) => {
    if (getComputedStyle(footer).position !== "sticky") return;
    if (main.getBoundingClientRect().bottom > target.getBoundingClientRect().top) {
      if (target.matches("[data-closing-cta]")) {
        finalAnchor.scrollIntoView({ block: "start", behavior: "instant" });
      } else {
        scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
      }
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
    updateHeader(current, delta);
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
