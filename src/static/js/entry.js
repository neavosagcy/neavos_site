(() => {
  try {
    const incoming = JSON.parse(sessionStorage.getItem("neavos:entry") || "null");
    sessionStorage.removeItem("neavos:entry");
    if (incoming?.path === location.pathname && Date.now() - incoming.at < 6500 &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      document.documentElement.dataset.entry = incoming.variant;
    }
  } catch {
    // Ordinary navigation still works when storage is disabled.
  }
})();
