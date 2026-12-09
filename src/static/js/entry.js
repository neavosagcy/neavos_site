(() => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let incoming;
  try {
    incoming = JSON.parse(sessionStorage.getItem("neavos:entry") || "null");
    sessionStorage.removeItem("neavos:entry");
  } catch {
    // The homepage intro can still play when storage is disabled.
  }
  const destination = `${location.pathname}${location.search}${location.hash}`;
  if (incoming?.path === destination && Date.now() - incoming.at < 30000) {
    document.documentElement.dataset.entry = incoming.variant;
  } else if (location.pathname === "/" && !location.hash &&
    performance.getEntriesByType("navigation")[0]?.type !== "back_forward") {
    document.documentElement.dataset.entry = "intro";
  }
})();
