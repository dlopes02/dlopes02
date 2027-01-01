// Ray-marches a 3D rubber duck wearing headphones and writes it as an animated ASCII SVG.
// Usage: node tools/generate-duck.mjs   (no dependencies)
import { writeFileSync } from "node:fs";

const COLS = 100, ROWS = 46;      // character grid
const CW = 6, CH = 10;            // character cell in px
const FRAMES = 60, SECONDS = 6;   // one full 360-degree turn
const PITCH = 0.22, SCALE = 0.0285; // camera tilt, zoom (smaller = closer)
const RAMP = ".:;!+*x#%@";
const SHADES = 5;
const BACKGROUND = "#0d1117";

// Base colour of each material
const COLORS = {
  body: [255, 205, 50],
  beak: [255, 120, 40],
  eye: [235, 240, 255],
  phones: [150, 110, 255],
};

// --- Signed distance functions -------------------------------------------
const ellipsoid = (x, y, z, a, b, c) => {
  const k0 = Math.hypot(x / a, y / b, z / c);
  const k1 = Math.hypot(x / (a * a), y / (b * b), z / (c * c));
  return k1 === 0 ? -Math.min(a, b, c) : (k0 * (k0 - 1)) / k1;
};
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * k) / 4;
};

function scene(x, y, z) {
  const az = Math.abs(z); // the duck is symmetric
  let body = ellipsoid(x + 0.1, y + 0.42, z, 1.08, 0.6, 0.74);
  const tx = x + 1.02, ty = y + 0.02, c = Math.cos(0.75), s = Math.sin(0.75);
  body = smin(body, ellipsoid(tx * c - ty * s, tx * s + ty * c, z, 0.42, 0.17, 0.3), 0.3);
  body = smin(body, ellipsoid(x - 0.5, y - 0.62, z, 0.5, 0.5, 0.47), 0.28);
  body = smin(body, ellipsoid(x + 0.2, y + 0.3, az - 0.7, 0.58, 0.3, 0.14), 0.05);

  const beak = Math.min(
    ellipsoid(x - 1.08, y - 0.56, z, 0.36, 0.08, 0.25),
    ellipsoid(x - 1.02, y - 0.45, z, 0.28, 0.06, 0.2),
  );
  const eye = Math.hypot(x - 0.89, y - 0.78, az - 0.23) - 0.095;

  const hx = x - 0.42, hy = y - 0.66;
  const ring = Math.hypot(hy, z) - 0.57;
  const band = Math.max(Math.hypot(Math.max(Math.abs(hx) - 0.05, 0), ring) - 0.055, -hy);
  const cup = ellipsoid(hx, hy, az - 0.52, 0.25, 0.25, 0.14);
  const phones = Math.min(band, cup);

  let d = body, material = "body";
  if (beak < d) { d = beak; material = "beak"; }
  if (eye < d) { d = eye; material = "eye"; }
  if (phones < d) { d = phones; material = "phones"; }
  return [d, material];
}

// --- Rendering --------------------------------------------------------------
const norm = (v) => { const l = Math.hypot(...v); return v.map((n) => n / l); };
const LIGHT = norm([-0.5, 0.75, 0.65]); // in camera space
const cp = Math.cos(PITCH), sp = Math.sin(PITCH);

function shade(px, py, angle) {
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const toWorld = (x, y, z) => {
    const y1 = y * cp + z * sp, z1 = -y * sp + z * cp;
    return [x * ca - z1 * sa, y1, x * sa + z1 * ca];
  };
  const dist = (x, y, z) => scene(...toWorld(x, y, z));
  for (let z = 2.2, i = 0; i < 90 && z > -2.2; i++) {
    const [d, material] = dist(px, py, z);
    if (d < 0.004) {
      const e = 0.01;
      const n = norm([
        dist(px + e, py, z)[0] - dist(px - e, py, z)[0],
        dist(px, py + e, z)[0] - dist(px, py - e, z)[0],
        dist(px, py, z + e)[0] - dist(px, py, z - e)[0],
      ]);
      const diffuse = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
      const rim = (1 - Math.max(0, n[2])) ** 3;
      return { material, light: Math.min(1, 0.12 + 0.72 * diffuse + 0.35 * rim) };
    }
    z -= d * 0.8;
  }
  return null;
}

const classOf = (material, light) =>
  material[0] + material[1] + Math.min(SHADES - 1, Math.floor(light * SHADES));

function frame(angle) {
  let out = "";
  for (let r = 0; r < ROWS; r++) {
    let run = null;
    const flush = () => {
      if (!run) return;
      const fit = run.text.length > 1 ? ` textLength="${run.text.length * CW}"` : "";
      out += `<text class="${run.cls}" x="${run.col * CW}" y="${(r + 1) * CH - 2}"${fit}>${run.text}</text>`;
      run = null;
    };
    for (let col = 0; col < COLS; col++) {
      const hit = shade(
        ((col + 0.5 - COLS / 2) * CW * SCALE) / 5,
        ((ROWS / 2 - r - 0.5) * CH * SCALE) / 5 + 0.1, // nudge down to centre
        angle,
      );
      if (!hit) { flush(); continue; }
      const cls = classOf(hit.material, hit.light);
      if (run && run.cls !== cls) flush();
      run ??= { cls, col, text: "" };
      run.text += RAMP[Math.min(RAMP.length - 1, Math.floor(hit.light * RAMP.length))];
    }
    flush();
  }
  return out;
}

const palette = Object.entries(COLORS).flatMap(([name, rgb]) =>
  Array.from({ length: SHADES }, (_, i) => {
    const k = 0.4 + (0.6 * i) / (SHADES - 1);
    return `.${name.slice(0, 2)}${i}{fill:rgb(${rgb.map((v) => Math.round(v * k)).join()})}`;
  }),
).join("");

const step = SECONDS / FRAMES;
const W = COLS * CW, H = ROWS * CH;
const frames = Array.from({ length: FRAMES }, (_, i) =>
  `<g class="f" style="animation-delay:${(i * step - SECONDS).toFixed(2)}s">${frame((i / FRAMES) * 2 * Math.PI + 0.5)}</g>`);

// Every frame is visible for 1/FRAMES of the loop; reduced-motion users see a still duck.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Rotating 3D ASCII rubber duck wearing headphones">
<style>text{font:bold 10px Consolas,Menlo,"DejaVu Sans Mono",monospace}${palette}
.f{visibility:hidden;animation:s ${SECONDS}s step-end infinite}
@keyframes s{0%{visibility:visible}${(100 / FRAMES).toFixed(4)}%,100%{visibility:hidden}}
@media (prefers-reduced-motion:reduce){.f{animation:none}.f:first-of-type{visibility:visible}}</style>
<rect width="${W}" height="${H}" rx="12" fill="${BACKGROUND}"/>
${frames.join("\n")}
</svg>
`;
writeFileSync(new URL("../debug-duck.svg", import.meta.url), svg);
console.log(`debug-duck.svg: ${(svg.length / 1024).toFixed(0)} KB, ${FRAMES} frames`);
