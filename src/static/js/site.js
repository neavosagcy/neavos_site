import { wordScene, handsScene } from "./scenes.js";
import { initDeal } from "./deal.js";
import { initOffer } from "./offer.js";
import { initAudit } from "./audit.js";
import { initNavigation, initSectionMotion, initScrollShell } from "./motion.js";

const word = document.querySelector("[data-word-frame]");
const hands = document.querySelector("[data-hands]");
const deal = document.querySelector(".demo-section");
const offer = document.querySelector("[data-offer]");
const audit = document.querySelector("[data-audit]");
if (word) wordScene(word).catch(() => {});
const footer = document.querySelector("[data-footer-mark]");
if (footer) wordScene(footer).catch(() => {});
if (hands) handsScene(hands).catch(() => {});
if (deal) initDeal(deal).catch(() => {});
if (offer) initOffer(offer);
if (audit) initAudit(audit);
initNavigation(document.querySelector("[data-page-transition]"));
initSectionMotion();
initScrollShell();

const menu = document.querySelector(".mobile-nav");
menu.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && menu.open) {
    menu.open = false;
    menu.querySelector("summary").focus();
  }
});
