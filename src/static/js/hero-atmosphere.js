export function initHeroAtmosphere(frame) {
  const layer = frame.querySelector(".hero-atmosphere");
  const media = matchMedia("(min-width: 760px) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
  let visible = false;
  let effect;
  let assets;
  let failed = false;

  function load(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = `/assets/vendor/${src}`;
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
  }

  function active() {
    return media.matches && visible && !document.hidden;
  }

  async function sync() {
    if (!active()) {
      if (effect) {
        effect.renderer?.dispose();
        effect.destroy();
        effect = null;
      }
      return;
    }
    if (failed || effect) return;
    try {
      assets ||= load("three.min.js").then(() => load("vanta.fog.min.js"));
      await assets;
      if (effect || !active()) return;
      effect = window.VANTA.FOG({
        el: layer, mouseControls: false, touchControls: false,
        highlightColor: 0x787878, midtoneColor: 0x4d4d4d, lowlightColor: 0x252525, baseColor: 0x1e1e1e,
        blurFactor: .62, speed: .44, zoom: 1.05, scale: 2,
      });
    } catch {
      failed = true;
    }
  }

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(frame);
  media.addEventListener("change", sync);
  document.addEventListener("visibilitychange", sync);
}
