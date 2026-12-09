import Lenis from "/assets/vendor/lenis.mjs";
import { wordScene, handsScene, staticFooterWord } from "./scenes.js";
import { initDeal } from "./deal.js";
import { initOffer } from "./offer.js";
import { initAudit } from "./audit.js";
import { initHeroAtmosphere } from "./hero-atmosphere.js";
import { initDisclosures, initNavigation, initSectionMotion, initScrollShell } from "./motion.js";

const word = document.querySelector("[data-word-frame]");
const hands = document.querySelector("[data-hands]");
const deal = document.querySelector(".demo-section");
const offer = document.querySelector("[data-offer]");
const audit = document.querySelector("[data-audit]");
const smooth = matchMedia("(pointer: fine) and (prefers-reduced-motion: no-preference)");
let lenis;
function syncScroll() {
  lenis?.destroy();
  lenis = smooth.matches ? new Lenis({ autoRaf: true, lerp: .12, stopInertiaOnNavigate: true }) : null;
}
smooth.addEventListener("change", syncScroll);
syncScroll();

if (word) {
  initHeroAtmosphere(word);
  wordScene(word).catch(() => {});
}
const footer = document.querySelector("[data-footer-mark]");
if (footer) staticFooterWord(footer).catch(() => {});

if (hands) handsScene(hands).catch(() => {});
if (deal) initDeal(deal).catch(() => {});
if (offer) initOffer(offer);
if (audit) initAudit(audit);
initNavigation(document.querySelector("[data-page-transition]"), () => lenis?.reset());
initDisclosures();
if (window.ScrollTrigger && window.gsap) window.gsap.registerPlugin(window.ScrollTrigger);
initSectionMotion();
initScrollShell();

const menu = document.querySelector(".mobile-nav");
menu.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && menu.open) {
    menu.open = false;
    menu.querySelector("summary").focus();
  }
});
