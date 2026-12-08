const motion = matchMedia("(prefers-reduced-motion: reduce)");
const orange = "#ff751f";

function surface(canvas, read = false) {
  try {
    return canvas.getContext("2d", read ? { willReadFrequently: true } : undefined);
  } catch {
    return null;
  }
}

function fit(canvas, width, height) {
  const scale = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  return scale;
}

function frames(stage, draw) {
  const curtain = stage.closest(".footer-reveal") && document.querySelector("main");
  let visible = false;
  let exposed = !curtain;
  let frame = 0;
  function refresh() {
    if (!frame && visible && exposed && !document.hidden) frame = requestAnimationFrame(paint);
  }
  function paint(time) {
    frame = 0;
    if (visible && exposed && !document.hidden && draw(time)) refresh();
  }
  function checkExposure() {
    if (!curtain) return;
    exposed = stage.getBoundingClientRect().bottom > curtain.getBoundingClientRect().bottom;
    if (exposed) refresh();
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) {
      checkExposure();
      refresh();
    } else {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  }).observe(stage);
  if (curtain) {
    addEventListener("scroll", checkExposure, { passive: true });
    addEventListener("resize", checkExposure);
  }
  document.addEventListener("visibilitychange", refresh);
  motion.addEventListener("change", refresh);
  return refresh;
}

function wordLayer(word, width, height, scale, fill, outline) {
  const canvas = document.createElement("canvas");
  const ctx = surface(canvas, true);
  if (!ctx) return null;
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  ctx.scale(scale, scale);
  ctx.font = "800 100px Bricolage";
  ctx.letterSpacing = "-3.5px";
  const standard = ctx.measureText(word);
  const size = Math.min(
    100 * width * .965 / (standard.actualBoundingBoxLeft + standard.actualBoundingBoxRight),
    100 * height * .78 / (standard.actualBoundingBoxAscent + standard.actualBoundingBoxDescent),
  );
  ctx.font = `800 ${size}px Bricolage`;
  ctx.letterSpacing = `${-.035 * size}px`;
  const measure = ctx.measureText(word);
  const x = (width + measure.actualBoundingBoxLeft - measure.actualBoundingBoxRight) / 2;
  const y = (height + measure.actualBoundingBoxAscent - measure.actualBoundingBoxDescent) / 2;
  ctx.fillStyle = fill;
  if (outline) {
    const stretch = Math.min(1.42, width * .94 / (measure.actualBoundingBoxLeft + measure.actualBoundingBoxRight));
    ctx.translate(width * (1 - stretch) / 2, 0);
    ctx.scale(stretch, 1);
  }
  ctx.fillText(word, x, y);
  if (!outline) return { canvas, pixels: ctx.getImageData(0, 0, canvas.width, canvas.height) };

  const fillMask = document.createElement("canvas");
  fillMask.width = canvas.width;
  fillMask.height = canvas.height;
  surface(fillMask).drawImage(canvas, 0, 0);
  // Extract the silhouette from filled glyphs so overlapping strokes leave no inner seams.
  const source = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const contour = new ImageData(new Uint8ClampedArray(source.data), source.width, source.height);
  const radius = Math.max(1, Math.round(size * .010 * scale));
  const stride = source.width * 4;
  for (let row = radius; row < source.height - radius; row++) {
    for (let col = radius; col < source.width - radius; col++) {
      const index = row * stride + col * 4 + 3;
      const interior = Math.min(
        source.data[index - radius * 4], source.data[index + radius * 4],
        source.data[index - radius * stride], source.data[index + radius * stride],
      );
      contour.data[index] = Math.max(0, source.data[index] - interior);
    }
  }
  ctx.putImageData(contour, 0, 0);
  return { canvas, fillMask };
}

export async function staticFooterWord(frame) {
  const stage = frame.querySelector(".word-stage");
  const canvas = stage.querySelector("canvas");
  const ctx = surface(canvas);
  if (!ctx) return;
  await document.fonts.load("800 32px Bricolage");
  if (!document.fonts.check("800 32px Bricolage")) return;
  new ResizeObserver(() => {
    const { width, height } = stage.getBoundingClientRect();
    if (width < 2 || height < 2) return;
    const scale = fit(canvas, width, height);
    const layer = wordLayer("neavos", width, height, scale, "#e4e4e4", true);
    if (!layer) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(layer.canvas, 0, 0);
    stage.classList.add("is-drawn");
  }).observe(stage);
}

function alphaAt(mask, x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  if (xi < 0 || xi >= mask.width - 1 || yi < 0 || yi >= mask.height - 1) return 0;
  const dx = x - xi;
  const dy = y - yi;
  const index = (yi * mask.width + xi) * 4 + 3;
  const below = index + mask.width * 4;
  const top = mask.data[index] * (1 - dx) + mask.data[index + 4] * dx;
  const bottom = mask.data[below] * (1 - dx) + mask.data[below + 4] * dx;
  return (top * (1 - dy) + bottom * dy) / 255;
}

function dragGlyphs(ctx, mask, point, pull, strength, scale, colors) {
  const x0 = point.x * scale;
  const y0 = point.y * scale;
  const radius = Math.max(67, Math.min(154, mask.width / scale * .15)) * scale;
  const left = Math.max(0, Math.floor(x0 - radius));
  const top = Math.max(0, Math.floor(y0 - radius));
  const right = Math.min(mask.width, Math.ceil(x0 + radius));
  const bottom = Math.min(mask.height, Math.ceil(y0 + radius));
  if (right <= left || bottom <= top) return;
  const patch = ctx.getImageData(left, top, right - left, bottom - top);
  const radiusSquared = radius ** 2;
  const maxX = pull.x * scale;
  const maxY = pull.y * scale;
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const proximity = 1 - ((x - x0) ** 2 + (y - y0) ** 2) / radiusSquared;
      if (proximity <= 0) continue;
      const weight = proximity ** 2 * strength;
      const dx = maxX * weight;
      const dy = maxY * weight;
      const topAlpha = alphaAt(mask, x - dx, y - dy);
      const first = alphaAt(mask, x + dx * .28, y + dy * .28) * (1 - topAlpha) * Math.min(1, weight * 5);
      const second = alphaAt(mask, x + dx * .87, y + dy * .87) * (1 - topAlpha - first) * Math.min(1, weight * 4);
      const third = alphaAt(mask, x + dx * 1.4, y + dy * 1.4) * (1 - topAlpha - first - second) * Math.min(1, weight * 3);
      const opacity = topAlpha + first + second + third;
      const index = ((y - top) * patch.width + x - left) * 4;
      for (let channel = 0; channel < 3; channel++) {
        patch.data[index + channel] = opacity
          ? (colors[0][channel] * topAlpha + colors[1][channel] * first + colors[2][channel] * second + colors[3][channel] * third) / opacity
          : 0;
      }
      patch.data[index + 3] = 255 * opacity;
    }
  }
  ctx.putImageData(patch, left, top);
}

const limit = (value, max) => Math.max(-max, Math.min(max, value));

const glowColors = [
  ["#ffe8b1", "#ff914a", "#ff572b35"],
  ["#edffd2", "#a5e760", "#55b25e35"],
];

const glowLifetime = 2700;

function paintWordGlow(ctx, trails, now, scale) {
  for (const { x, y, dx, dy, size, born, tone } of trails) {
    const age = (now - born) / glowLifetime;
    const spread = size * (.37 + age * 1.14);
    const [core, tint, edge] = glowColors[0];
    ctx.save();
    ctx.translate((x + dx * age) * scale, (y + dy * age) * scale);
    ctx.rotate(.04 * Math.sin(age * Math.PI));
    ctx.scale(spread * scale, spread * (.44 + .24 * age) * scale);
    ctx.globalAlpha = Math.sin(Math.PI * age ** .65) ** 1.5 * .76;
    const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    light.addColorStop(0, core);
    light.addColorStop(.28, tint);
    light.addColorStop(.58, "#a9e85e88");
    light.addColorStop(.8, "#55b25e33");
    light.addColorStop(1, "transparent");
    ctx.fillStyle = light;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
}

export async function wordScene(frame) {
  const stage = frame.querySelector(".word-stage");
  const canvas = stage.querySelector("canvas");
  const ctx = surface(canvas, true);
  if (!ctx) return;
  await document.fonts.load("800 32px Bricolage");
  if (!document.fonts.check("800 32px Bricolage")) return;

  const footer = frame.hasAttribute("data-footer-mark");
  const pointerArea = footer ? frame.closest(".footer") || frame : frame;
  const word = stage.querySelector("[data-word]").dataset.word;
  const colors = [[255, 117, 31], [210, 249, 112], [137, 204, 74], [64, 146, 72]];
  const tint = footer ? document.createElement("canvas") : null;
  const tintCtx = tint && surface(tint);
  if (footer && !tintCtx) return;
  let width, height, scale, layer;
  let target = null, position = null, previousPoint = null;
  let strength = 0, previousTime = 0, until = 0, grabbed = null;
  let trails = [], lastGlow = null;
  let heroLit = false;
  const force = { x: 0, y: 0 };
  const drag = { x: 0, y: 0 };
  const request = frames(stage, (now) => {
    if (!layer) return false;
    const reduced = motion.matches;
    const dt = Math.min(40, now - (previousTime || now - 16));
    if (footer && now - previousTime < 30) return true;
    previousTime = now;
    const active = !reduced && target && (heroLit || target.mouse || grabbed || now < until);
    strength += ((active ? 1 : 0) - strength) * (1 - Math.exp(-dt / 59));
    if (reduced || (!active && strength < .012)) strength = 0;
    if (active && strength > .99) strength = 1;
    for (const axis of ["x", "y"]) {
      drag[axis] += (force[axis] - drag[axis]) * (1 - Math.exp(-dt / 82));
      const resting = axis === "x" ? 18 : target?.y < height / 2 ? -13 : 13;
      force[axis] += (resting - force[axis]) * (1 - Math.exp(-dt / 165));
      if (position && target) position[axis] += (target[axis] - position[axis]) * (1 - Math.exp(-dt / 47));
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (footer) {
      trails = reduced ? [] : trails.filter(({ born }) => now - born < glowLifetime);
      if (trails.length) {
        tintCtx.clearRect(0, 0, tint.width, tint.height);
        paintWordGlow(tintCtx, trails, now, scale);
        tintCtx.globalCompositeOperation = "destination-in";
        tintCtx.drawImage(layer.fillMask, 0, 0);
        tintCtx.globalCompositeOperation = "source-over";
        ctx.drawImage(tint, 0, 0);
      }
    }
    ctx.drawImage(layer.canvas, 0, 0);
    if (!footer && position && strength) dragGlyphs(ctx, layer.pixels, position, drag, strength, scale, colors);
    stage.classList.add("is-drawn");
    const settling = Math.abs(drag.x - force.x) + Math.abs(drag.y - force.y) +
      (position && target ? Math.hypot(position.x - target.x, position.y - target.y) : 0);
    if (footer) return trails.length > 0;
    return Boolean(!reduced && (active
      ? strength < 1 || settling > .12 || (!heroLit && !target.mouse && !grabbed)
      : strength > 0));
  });

  new ResizeObserver(() => {
    ({ width, height } = stage.getBoundingClientRect());
    if (width < 2 || height < 2) return;
    scale = fit(canvas, width, height);
    if (tint) { tint.width = canvas.width; tint.height = canvas.height; }
    layer = wordLayer(word, width, height, scale, footer ? "#e4e4e4" : orange, footer);
    request();
  }).observe(stage);

  function move(x, y, mouse) {
    target = { x, y, mouse };
    if (!footer) {
      heroLit ||= mouse;
      frame.style.setProperty("--light-x", `${x}px`);
      frame.style.setProperty("--light-y", `${y}px`);
    }
    position ||= { x, y };
    const previous = previousPoint || target;
    if (footer && width) {
      const now = performance.now();
      const distance = lastGlow ? Math.hypot(x - lastGlow.x, y - lastGlow.y) : Infinity;
      if (!lastGlow || (distance > Math.max(15, width * .022) && now - lastGlow.born > 54)) {
        const direction = Math.sign(x - previous.x) || 1;
        lastGlow = {
          x, y, born: now, tone: .5,
          size: Math.max(56, Math.min(width * .25, 202)),
          dx: direction * width * .09,
          dy: limit((y - previous.y) - 7, 27),
        };
        trails = [...trails.slice(-5), lastGlow];
      }
    }
    force.x = limit((x - previous.x) * 3.2 + 19, 62);
    force.y = limit((y - previous.y) * 2.4 + (y > height / 2 ? 14 : -14), 44);
    previousPoint = target;
    request();
  }

  function pointer(event) {
    const rect = stage.getBoundingClientRect();
    if (!footer) return [event.clientX - rect.left, event.clientY - rect.top];
    const area = pointerArea.getBoundingClientRect();
    const visibleTop = Math.max(0, area.top, document.querySelector("main").getBoundingClientRect().bottom);
    const visibleBottom = Math.min(innerHeight, area.bottom);
    const ratio = (value) => Math.min(1, Math.max(0, value));
    const x = ratio((event.clientX - area.left) / area.width);
    const y = ratio((event.clientY - visibleTop) / Math.max(1, visibleBottom - visibleTop));
    return [width * (.10 + .80 * x), height * (.20 + .60 * y)];
  }

  function shiftOutline(x, y) {
    frame.style.setProperty("--frame-x", `${x}px`);
    frame.style.setProperty("--frame-y", `${y}px`);
  }

  pointerArea.addEventListener("pointermove", (event) => {
    if (motion.matches || (event.pointerType !== "mouse" && !grabbed)) return;
    if (grabbed) shiftOutline(limit((event.clientX - grabbed.x) * .19, 20), limit((event.clientY - grabbed.y) * .18, 19));
    move(...pointer(event), event.pointerType === "mouse");
  });
  pointerArea.addEventListener("pointerdown", (event) => {
    if (motion.matches || !event.isPrimary || event.button !== 0) return;
    grabbed = footer ? null : { x: event.clientX, y: event.clientY };
    if (grabbed) frame.setPointerCapture(event.pointerId);
    until = performance.now() + 420;
    move(...pointer(event), event.pointerType === "mouse");
    force.x = 37;
    force.y = 21;
  }, { passive: true });

  function release(leave) {
    grabbed = null;
    if (leave && target) {
      target.mouse = false;
      previousPoint = null;
      lastGlow = null;
    }
    shiftOutline(0, 0);
    request();
  }
  pointerArea.addEventListener("pointerup", () => release(false));
  pointerArea.addEventListener("pointerleave", () => release(true));
  pointerArea.addEventListener("pointercancel", () => release(true));

  function clearHeroLight() {
    heroLit = false;
    frame.style.removeProperty("--light-x");
    frame.style.removeProperty("--light-y");
  }

  function reflectMotion() {
    if (motion.matches) {
      clearHeroLight();
      frame.removeAttribute("tabindex");
      frame.removeAttribute("aria-label");
      release(true);
    } else {
      frame.tabIndex = 0;
      frame.setAttribute("aria-label", footer ? "neavos. Стрелки или Enter оживляют надпись." : "neavos. Стрелки или Enter смещают контур.");
    }
  }
  reflectMotion();
  motion.addEventListener("change", reflectMotion);
  frame.addEventListener("keydown", (event) => {
    if (motion.matches) return;
    if (event.key === "Escape") {
      until = 0;
      clearHeroLight();
      release(true);
      return;
    }
    const offset = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], Enter: [1, 1], " ": [1, 1] }[event.key];
    if (!offset) return;
    event.preventDefault();
    const [x, y] = offset;
    until = performance.now() + 520;
    move(width * (.52 + x * .17), height * (.53 + y * .11), false);
    force.x = x * 48;
    force.y = y * 31;
    if (!footer) {
      shiftOutline(x * 13, y * 12);
      setTimeout(() => { if (!grabbed) shiftOutline(0, 0); }, 400);
    }
  });
}

const handWidth = 500;
const handHeight = 329;
const glyphSize = 6.05;
const glyphStep = glyphSize * .6;
const lineStep = 7.65;

function handTip(rows, side) {
  const edges = rows.flatMap((row, y) => row.trim()
    ? [{ x: side ? row.search(/\S/) : row.trimEnd().length - 1, y }]
    : []);
  const column = (side ? Math.min : Math.max)(...edges.map(({ x }) => x));
  const tipRows = edges.filter(({ x }) => x === column);
  const center = tipRows.reduce((sum, { y }) => sum + y, 0) / tipRows.length;
  return { x: (column + (side ? .18 : .82)) * glyphStep, y: 2 + (center + .53) * lineStep };
}

const cuffColumns = 26;
const cuffWidth = cuffColumns * glyphStep;

function extendCuff(row, right, columns) {
  const pattern = right ? row.slice(-8) : row.slice(0, 8);
  const cuff = pattern ? pattern.repeat(Math.ceil(cuffColumns / pattern.length)).slice(0, cuffColumns) : "";
  if (right) return row.length === columns ? row + cuff : row;
  return (/^\S/.test(row) ? cuff : " ".repeat(cuffColumns)) + row;
}

const handPhases = 8;
const nearbyGlyph = new Map(
  [".,:", "-~=", "^+*", "il!|", "uvxn", "ouce", "mwvk", "#%&@"].flatMap((group) =>
    Array.from(group, (glyph, index) => [glyph, group[(index + 1) % group.length]])),
);

function shiftHandGlyphs(row, y, phase) {
  if (phase < 0) return row;
  return Array.from(row, (glyph, x) => {
    const cell = (x * 29 + y * 17) % 31;
    const wave = Math.floor(x / 14 + (y % 7) / 4) + cell % 3;
    return cell < 9 && (phase + wave) % handPhases < 3 ? nearbyGlyph.get(glyph) || glyph : glyph;
  }).join("");
}

function handLayer(hand, scaleX, scaleY, phase) {
  const canvas = document.createElement("canvas");
  const ctx = surface(canvas);
  if (!ctx) return null;
  canvas.width = Math.ceil((handWidth + cuffWidth) * scaleX);
  canvas.height = Math.ceil(handHeight * scaleY);
  ctx.scale(scaleX, scaleY);
  ctx.font = `400 ${glyphSize}px JetBrains, monospace`;
  ctx.textBaseline = "top";
  const light = ctx.createLinearGradient(36, 0, hand.right ? 245 : 330, handHeight * .74);
  light.addColorStop(0, "#f5a46f");
  light.addColorStop(.22, "#d37740");
  light.addColorStop(.39, "#ffd3a6");
  light.addColorStop(.54, "#ffa36e");
  light.addColorStop(.72, "#cb693c");
  light.addColorStop(.89, "#f8a574");
  light.addColorStop(1, "#d07749");
  ctx.fillStyle = light;
  hand.rows.forEach((row, index) => ctx.fillText(shiftHandGlyphs(row, index, phase), 0, 2 + lineStep * index));
  return canvas;
}

export async function handsScene(scene) {
  const art = scene.querySelector(".hands-art");
  const cta = scene.closest(".closing").querySelector("[data-closing-cta]");
  const canvas = art.querySelector("canvas");
  const ctx = surface(canvas);
  if (!ctx) return;
  await document.fonts.load("400 12px JetBrains");
  const hands = ["left", "right"].map((name, side) => {
    const rows = scene.querySelector(`[data-${name}-hand]`).textContent.split("\n");
    const columns = Math.max(...rows.map((row) => row.trimEnd().length));
    // Keep extra wrist artwork outside the viewport so it slides in during contact.
    const left = side ? 2 * handWidth - columns * glyphStep : -cuffWidth;
    const tip = handTip(rows, side);
    return {
      left, right: Boolean(side), tip: { x: left + (side ? 0 : cuffWidth) + tip.x, y: tip.y },
      rows: rows.map((row) => extendCuff(row.trimEnd(), side, columns)),
    };
  });
  const meet = {
    x: (hands[0].tip.x + hands[1].tip.x) / 2,
    y: (hands[0].tip.y + hands[1].tip.y) / 2,
  };
  let width, height, scale, lastPaint = 0;
  let scaleX, scaleY, texturePhase;
  const verticalInset = 12;
  let hover = false, focus = false, contact = 0;
  const request = frames(art, (time) => {
    if (!scale) return false;
    const reduced = motion.matches;
    const elapsed = time - lastPaint;
    if (!reduced && elapsed < 32 && art.classList.contains("is-drawn")) return true;
    lastPaint = time;
    const target = !reduced && (hover || focus) ? 1 : 0;
    contact = reduced ? 0 : contact + (target - contact) * (1 - Math.exp(-Math.min(85, elapsed) / 145));
    if (Math.abs(contact - target) < .008) contact = target;
    const cycle = time / 880;
    const phase = reduced ? -1 : Math.floor(cycle) % handPhases;
    const nextPhase = (phase + 1) % handPhases;
    if (texturePhase !== phase) {
      for (const hand of hands) {
        hand.layer = texturePhase >= 0 && phase >= 0 && (texturePhase + 1) % handPhases === phase
          ? hand.nextLayer
          : handLayer(hand, scaleX * scale, scaleY * scale, phase);
        hand.nextLayer = reduced ? null : handLayer(hand, scaleX * scale, scaleY * scale, nextPhase);
      }
      texturePhase = phase;
    }
    const progress = cycle % 1;
    const blend = reduced ? 0 : progress * progress * (3 - 2 * progress);
    scene.toggleAttribute("data-contact", contact > .96);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (const { tip, left, layer, nextLayer } of hands) {
      const px = (left + (meet.x - tip.x) * contact) * scaleX;
      const idle = reduced ? 0 : Math.sin(time / 1550 + (left < 0 ? 0 : 1.2)) * 3 * (1 - contact);
      const py = (verticalInset + (meet.y - tip.y) * contact + idle) * scaleY;
      const x = Math.round(px * scale);
      const y = Math.round(py * scale);
      if (layer) {
        ctx.globalAlpha = 1 - blend;
        ctx.drawImage(layer, x, y);
      }
      if (nextLayer && blend > 0) {
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = blend;
        ctx.drawImage(nextLayer, x, y);
        ctx.globalCompositeOperation = "source-over";
      }
      ctx.globalAlpha = 1;
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    if (!reduced) {
      const center = width * (.5 + .56 * Math.sin(time / 3250));
      const wash = ctx.createLinearGradient(center - width * .16, 0, center + width * .16, height * .38);
      wash.addColorStop(0, "transparent");
      wash.addColorStop(.37, "#f6924c18");
      wash.addColorStop(.53, "#ffd9ad51");
      wash.addColorStop(.69, "#ffc07a12");
      wash.addColorStop(1, "transparent");
      ctx.globalCompositeOperation = "source-atop";
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, width, height);
      if (contact > .78) {
        const x = meet.x * scaleX;
        const y = (verticalInset + meet.y) * scaleY;
        const radius = Math.max(12, 49 * Math.min(scaleX, scaleY));
        const spark = ctx.createRadialGradient(x, y, 0, x, y, radius);
        spark.addColorStop(0, "#edffca");
        spark.addColorStop(.31, "#b8ee75");
        spark.addColorStop(.66, "#8bdc655c");
        spark.addColorStop(1, "transparent");
        const glow = Math.min(1, (contact - .78) / .20);
        ctx.globalAlpha = glow * glow * (3 - 2 * glow) * (.90 + .10 * Math.sin(time / 570));
        ctx.fillStyle = spark;
        ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);

        const reach = radius * 1.85;
        const halo = ctx.createRadialGradient(x, y, 0, x, y, reach);
        halo.addColorStop(0, "#b8fa6e50");
        halo.addColorStop(.23, "#95e34e3b");
        halo.addColorStop(.57, "#4eac4d16");
        halo.addColorStop(1, "transparent");
        ctx.globalCompositeOperation = "destination-over";
        ctx.fillStyle = halo;
        ctx.fillRect(x - reach, y - reach, 2 * reach, 2 * reach);
        ctx.globalAlpha = 1;
      }
      ctx.globalCompositeOperation = "source-over";
    }
    art.classList.add("is-drawn");
    return !reduced;
  });
  cta.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "mouse" || event.pointerType === "pen") hover = true;
    request();
  });
  cta.addEventListener("pointerleave", () => { hover = false; request(); });
  cta.addEventListener("focus", () => { focus = cta.matches(":focus-visible"); request(); });
  cta.addEventListener("blur", () => { focus = false; request(); });
  new ResizeObserver(() => {
    ({ width, height } = art.getBoundingClientRect());
    if (width < 2 || height < 2) return;
    scale = fit(canvas, width, height);
    scaleX = width / (2 * handWidth);
    scaleY = height / (handHeight + 2 * verticalInset);
    texturePhase = undefined;
    request();
  }).observe(art);
}

export function dealConnector(stage) {
  const canvas = stage.querySelector("canvas");
  const ctx = surface(canvas);
  const fallback = stage.querySelector(".connector-still");
  const lines = Array.from({ length: 3 }, () => fallback.appendChild(document.createElement("i")));
  const buyer = stage.querySelector("[data-buyer]");
  const field = stage.querySelector("[data-field]");
  let points = [], width, height, scale, changed = 0;
  const request = frames(stage, (time) => {
    if (!ctx || !points.length) return false;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.beginPath();
    ctx.strokeStyle = "#bd4b0d";
    ctx.lineWidth = 1.35;
    ctx.setLineDash([4, 4]);
    points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.stroke();
    ctx.setLineDash([]);
    for (const [x, y] of [points[0], points.at(-1)]) {
      ctx.fillStyle = "#bd4b0d";
      ctx.fillRect(x - 2, y - 2, 4, 4);
    }
    const progress = (time - changed) / 520;
    if (!motion.matches && progress >= 0 && progress < 1) {
      const segments = points.slice(1).map(([x, y], index) => Math.hypot(x - points[index][0], y - points[index][1]));
      let remaining = progress * segments.reduce((total, segment) => total + segment, 0);
      const segment = segments.findIndex((length) => {
        if (remaining <= length) return true;
        remaining -= length;
        return false;
      });
      if (segment >= 0 && segments[segment] > 0) {
        const [x, y] = points[segment], [nextX, nextY] = points[segment + 1];
        const fraction = remaining / segments[segment];
        ctx.fillStyle = "#d15a19";
        ctx.beginPath();
        ctx.arc(x + (nextX - x) * fraction, y + (nextY - y) * fraction, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    stage.classList.add("is-drawn");
    return !motion.matches && progress < 1;
  });
  const locate = () => {
    const area = stage.getBoundingClientRect();
    const start = buyer.getBoundingClientRect();
    const end = field.getBoundingClientRect();
    width = area.width;
    height = area.height;
    const startX = start.right - area.left;
    const startY = (start.top + start.height / 2) - area.top;
    const endY = (end.top + end.height / 2) - area.top;
    const stacked = end.top > start.bottom && end.left < start.right;
    const endX = (stacked ? end.right : end.left) - area.left;
    const middle = stacked ? width - 6 : (startX + endX) / 2;
    points = [[startX, startY], [middle, startY], [middle, endY], [endX, endY]];
    if (ctx) scale = fit(canvas, width, height);
    lines.forEach((line, index) => {
      const [x, y] = points[index], [nextX, nextY] = points[index + 1];
      line.classList.toggle("vertical", index === 1);
      Object.assign(line.style, {
        left: `${Math.min(x, nextX)}px`, top: `${Math.min(y, nextY)}px`,
        width: `${Math.abs(nextX - x)}px`, height: `${Math.abs(nextY - y)}px`,
      });
    });
    request();
  };
  const observer = new ResizeObserver(locate);
  for (const target of [stage, buyer, field]) observer.observe(target);
  return (animate = true) => {
    if (animate) changed = performance.now();
    locate();
  };
}
