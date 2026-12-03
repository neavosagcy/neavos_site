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
  }

  if (page.dataset.entry) {
    overlay.dataset.variant = page.dataset.entry;
    overlay.dataset.phase = "arrive";
    overlay.hidden = false;
    timer = setTimeout(clear, 490);
  }

  function start(destination) {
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
    overlay.dataset.variant = variant;
    overlay.dataset.phase = "depart";
    overlay.hidden = false;
    timer = setTimeout(go, 235);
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
      start(destination);
    });
  }
  addEventListener("pageshow", ({ persisted }) => { if (persisted) clear(); });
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
      if (!reduce.matches && target.matches("[data-process] > li")) {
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
  if (!process) return;
  const rows = [...process.querySelectorAll(".process-list li")];
  const meter = process.querySelector(".process-meter");
  let active = -1;
  let queued = false;

  function updateProcess() {
    queued = false;
    const midpoint = innerHeight * (innerWidth <= 700 ? .60 : .55);
    const current = rows.findLastIndex((row) => row.getBoundingClientRect().top <= midpoint);
    const next = Math.max(0, current);
    if (active === next) return;
    if (active >= 0) rows[active].removeAttribute("data-current");
    active = next;
    rows[active].setAttribute("data-current", "");
    meter.firstElementChild.textContent = String(active + 1).padStart(2, "0");
    meter.style.setProperty("--progress", `${(active + 1) / rows.length * 100}%`);
  }

  function queue() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(updateProcess);
  }
  addEventListener("scroll", queue, { passive: true });
  addEventListener("resize", queue);
  updateProcess();
}
