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
  let visible = false;
  let frame = 0;
  function refresh() {
    if (!frame && visible && !document.hidden) frame = requestAnimationFrame(paint);
  }
  function paint(time) {
    frame = 0;
    if (visible && !document.hidden && draw(time)) refresh();
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) refresh();
    else {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  }).observe(stage);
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
  const radius = Math.max(1, Math.round(size * .008 * scale));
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

export async function wordScene(frame) {
  const stage = frame.querySelector(".word-stage");
  const canvas = stage.querySelector("canvas");
  const ctx = surface(canvas, true);
  if (!ctx) return;
  await document.fonts.load("800 32px Bricolage");
  if (!document.fonts.check("800 32px Bricolage")) return;

  const footer = frame.hasAttribute("data-footer-mark");
  const word = stage.querySelector("[data-word]").dataset.word;
  const colors = [[255, 117, 31], [210, 249, 112], [137, 204, 74], [64, 146, 72]];
  const tint = footer ? document.createElement("canvas") : null;
  const tintCtx = tint && surface(tint);
  let width, height, scale, layer;
  let target = null, position = null, previousPoint = null;
  let strength = 0, previousTime = 0, until = 0, grabbed = null;
  const force = { x: 0, y: 0 };
  const drag = { x: 0, y: 0 };
  const request = frames(stage, (now) => {
    if (!layer) return false;
    const reduced = motion.matches;
    const dt = Math.min(40, now - (previousTime || now - 16));
    if (footer && target?.mouse && strength === 1 && now - previousTime < 38) return true;
    previousTime = now;
    const active = !reduced && target && (target.mouse || grabbed || now < until);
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
    ctx.drawImage(layer.canvas, 0, 0);
    if (position && strength && footer) {
      const cursor = position.x / width;
      const sweep = cursor * canvas.width + Math.sin(now / 1450) * canvas.width * .1;
      const spread = canvas.width * .5;
      const gradient = tintCtx.createLinearGradient(sweep - spread, canvas.height * .2, sweep + spread, canvas.height);
      gradient.addColorStop(0, "#db5222");
      gradient.addColorStop(.33, "#ff8e47");
      gradient.addColorStop(.68, "#e6e783");
      gradient.addColorStop(1, "#87c64e");
      tintCtx.clearRect(0, 0, tint.width, tint.height);
      tintCtx.drawImage(layer.fillMask, 0, 0);
      tintCtx.globalCompositeOperation = "source-in";
      tintCtx.fillStyle = gradient;
      tintCtx.fillRect(0, 0, tint.width, tint.height);
      tintCtx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = strength;
      ctx.drawImage(tint, 0, 0);
      ctx.globalAlpha = 1;
    } else if (position && strength) {
      dragGlyphs(ctx, layer.pixels, position, drag, strength, scale, colors);
    }
    stage.classList.add("is-drawn");
    const settling = Math.abs(drag.x - force.x) + Math.abs(drag.y - force.y) +
      (position && target ? Math.hypot(position.x - target.x, position.y - target.y) : 0);
    return Boolean(!reduced && (active
      ? footer || strength < 1 || settling > .12 || (!target.mouse && !grabbed)
      : strength > 0));
  });

  new ResizeObserver(() => {
    ({ width, height } = stage.getBoundingClientRect());
    if (width < 2 || height < 2) return;
    scale = fit(canvas, width, height);
    if (tint) { tint.width = canvas.width; tint.height = canvas.height; }
    layer = wordLayer(word, width, height, scale, footer ? "#d4cbb6" : orange, footer);
    request();
  }).observe(stage);

  function move(x, y, mouse) {
    target = { x, y, mouse };
    if (!footer) {
      frame.style.setProperty("--light-x", `${x}px`);
      frame.style.setProperty("--light-y", `${y}px`);
    }
    position ||= { x, y };
    const previous = previousPoint || target;
    force.x = limit((x - previous.x) * 3.2 + 19, 62);
    force.y = limit((y - previous.y) * 2.4 + (y > height / 2 ? 14 : -14), 44);
    previousPoint = target;
    request();
  }

  function pointer(event) {
    const rect = stage.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  }

  function shiftOutline(x, y) {
    frame.style.setProperty("--frame-x", `${x}px`);
    frame.style.setProperty("--frame-y", `${y}px`);
  }

  frame.addEventListener("pointermove", (event) => {
    if (motion.matches || (event.pointerType !== "mouse" && !grabbed)) return;
    if (grabbed) shiftOutline(limit((event.clientX - grabbed.x) * .19, 20), limit((event.clientY - grabbed.y) * .18, 19));
    move(...pointer(event), event.pointerType === "mouse");
  });
  frame.addEventListener("pointerdown", (event) => {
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
      frame.style.removeProperty("--light-x");
      frame.style.removeProperty("--light-y");
    }
    shiftOutline(0, 0);
    request();
  }
  frame.addEventListener("pointerup", () => release(false));
  frame.addEventListener("pointerleave", () => release(true));
  frame.addEventListener("pointercancel", () => release(true));

  function reflectMotion() {
    if (motion.matches) {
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

const symbolTones = [".,:;", "-~_+", "/\\!|()[]{}", "xXoO*+=v", "#%&@MWN"];

function handArtwork(rows, phase) {
  return rows.map((row, y) => Array.from(row, (char, x) => {
    if (phase === 0 || char === " " || (x * 7 + y * 3 + phase * 7) % 19 > 4) return char;
    const tone = symbolTones.find((symbols) => symbols.includes(char));
    return tone ? tone[(x * 13 + y * 5 + phase * 3) % tone.length] : char;
  }).join(""));
}

function handLayer(left, right, width, height, scale, phase) {
  const canvas = document.createElement("canvas");
  const ctx = surface(canvas);
  if (!ctx) return null;
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const designWidth = 1000;
  const designHeight = 329;
  const size = 7.6;
  ctx.scale(scale * width / designWidth, scale * height / designHeight);
  ctx.font = `400 ${size}px JetBrains, monospace`;
  ctx.textBaseline = "top";
  const drawings = [
    { rows: left, x: 0, light: ["#6f3a2a", "#ffe4be", "#d48753", "#bd603b"] },
    { rows: right, x: 505, light: ["#5d5948", "#fff5d5", "#c5b697", "#987457"] },
  ];
  for (const drawing of drawings) {
    const glyphs = handArtwork(drawing.rows, phase);
    const paint = (xOffset, yOffset) => glyphs.forEach((row, index) => {
      ctx.fillText(row, drawing.x + xOffset, 2 + size * 1.30 * index + yOffset);
    });
    ctx.fillStyle = "#110e0c";
    paint(2.5, 3.8);
    ctx.fillStyle = drawing.light[0];
    paint(1.6, 2.4);
    const light = ctx.createLinearGradient(drawing.x + 82, 8, drawing.x + 370, designHeight * .94);
    light.addColorStop(0, drawing.light[0]);
    light.addColorStop(.22, drawing.light[2]);
    light.addColorStop(.41, drawing.light[1]);
    light.addColorStop(.57, drawing.light[3]);
    light.addColorStop(.71, drawing.light[1]);
    light.addColorStop(.86, drawing.light[2]);
    light.addColorStop(1, drawing.light[0]);
    ctx.fillStyle = light;
    paint(0, 0);
  }
  return canvas;
}

export async function handsScene(scene) {
  const art = scene.querySelector(".hands-art");
  const canvas = art.querySelector("canvas");
  const ctx = surface(canvas);
  if (!ctx) return;
  await document.fonts.load("400 12px JetBrains");
  const left = scene.querySelector("[data-left-hand]").textContent.split("\n");
  const right = scene.querySelector("[data-right-hand]").textContent.split("\n");
  let width, height, scale, layers, lastPaint = 0;
  const request = frames(art, (time) => {
    if (!layers) return false;
    if (!motion.matches && time - lastPaint < 34 && art.classList.contains("is-drawn")) return true;
    lastPaint = time;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const beat = motion.matches ? 0 : time / 245;
    const current = Math.floor(beat) % layers.length;
    ctx.drawImage(layers[current], 0, 0, width, height);
    if (!motion.matches) {
      ctx.globalAlpha = Math.min(1, (beat % 1) * 2.4);
      ctx.drawImage(layers[(current + 1) % layers.length], 0, 0, width, height);
      ctx.globalAlpha = 1;
      const center = ((time / 7100) % 1) * width * 1.4 - width * .22;
      const wash = ctx.createLinearGradient(center - width * .14, 0, center + width * .14, height * .32);
      wash.addColorStop(0, "transparent");
      wash.addColorStop(.45, "rgba(255,244,198,.34)");
      wash.addColorStop(.62, "rgba(255,170,102,.20)");
      wash.addColorStop(1, "transparent");
      ctx.globalCompositeOperation = "source-atop";
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, width, height);
      ctx.globalCompositeOperation = "source-over";
    }
    art.classList.add("is-drawn");
    return !motion.matches;
  });
  new ResizeObserver(() => {
    ({ width, height } = art.getBoundingClientRect());
    if (width < 2 || height < 2) return;
    scale = fit(canvas, width, height);
    layers = Array.from({length: 4}, (_, phase) => handLayer(left, right, width, height, scale, phase));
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
