export function initHeroAtmosphere(frame) {
  const layer = frame.querySelector(".hero-atmosphere");
  const media = matchMedia("(prefers-reduced-motion: no-preference)");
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
        const renderer = effect.renderer;
        effect.destroy();
        renderer?.dispose();
        renderer?.forceContextLoss();
        effect = null;
      }
      return;
    }
    if (failed || effect) return;
    try {
      if (!assets) {
        const probe = document.createElement("canvas").getContext("webgl");
        if (!probe) {
          failed = true;
          return;
        }
        probe.getExtension("WEBGL_lose_context")?.loseContext();
        assets = load("three.min.js").then(() => load("vanta.fog.min.js"));
      }
      await assets;
      if (effect || !active()) return;
      effect = window.VANTA.FOG({
        el: layer, mouseControls: false, touchControls: false,
        highlightColor: 0x50443a, midtoneColor: 0x3e3530, lowlightColor: 0x282420, baseColor: 0x28231f,
        blurFactor: .61, speed: .38, zoom: 1.05, scale: 2, scaleMobile: 3,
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
