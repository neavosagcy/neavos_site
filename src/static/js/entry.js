(() => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let incoming;
  try {
    incoming = JSON.parse(sessionStorage.getItem("neavos:entry") || "null");
    sessionStorage.removeItem("neavos:entry");
  } catch {
    // The homepage intro can still play when storage is disabled.
  }
  if (incoming?.path === location.pathname && Date.now() - incoming.at < 6500) {
    document.documentElement.dataset.entry = incoming.variant;
  } else if (location.pathname === "/" && !location.hash &&
    performance.getEntriesByType("navigation")[0]?.type !== "back_forward") {
    document.documentElement.dataset.entry = "intro";
  }
})();
