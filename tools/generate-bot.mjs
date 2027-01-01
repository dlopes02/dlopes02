// Ray-marches a 3D robot with a CRT monitor for a head and writes it as an animated ASCII SVG.
// It turns 360 degrees, waves and blinks. Usage: node tools/generate-bot.mjs   (no dependencies)
import { writeFileSync } from "node:fs";

const COLS = 100, ROWS = 46;      // character grid
const CW = 6, CH = 10;            // character cell in px
const FRAMES = 72, SECONDS = 7;   // one full 360-degree turn
const PITCH = 0.16, ZOOM = 0.0062; // camera tilt, world units per px (smaller = closer)
const RAMP = ".:;!+*x#%@";
const SHADES = 5;
const BACKGROUND = "#0d1117";

// Base colour of each material (names must differ in their first two letters)
const COLORS = {
  shell: [150, 110, 255],
  panel: [60, 120, 150],  // CRT glass
  face: [90, 255, 220],   // glowing eyes and smile
  accent: [255, 140, 50],
  metal: [170, 180, 205],
};

// --- Signed distance functions -------------------------------------------
const box = (x, y, z, a, b, c, r) => {
  const qx = Math.abs(x) - a + r, qy = Math.abs(y) - b + r, qz = Math.abs(z) - c + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0))
    + Math.min(Math.max(qx, qy, qz), 0) - r;
};
const sphere = (x, y, z, r) => Math.hypot(x, y, z) - r;
const capsule = (x, y, z, a, b, r) => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const px = x - a[0], py = y - a[1], pz = z - a[2];
  const h = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - r;
};

// Flat drawing on the screen: two eyes and a smile
function isFace(x, y, blink) {
  const ex = Math.abs(x) - 0.24, ey = y - 0.1;
  const eye = blink
    ? Math.abs(ex) < 0.11 && Math.abs(ey) < 0.035
    : Math.hypot(ex / 0.085, ey / 0.15) < 1;
  const smile = y < -0.1 && Math.abs(Math.hypot(x, y + 0.06) - 0.19) < 0.042;
  return eye || smile;
}

const HEAD_Y = 0.42;

function scene(x, y, z, pose) {
  let d = Infinity, material = "shell";
  const add = (dist, name) => { if (dist < d) { d = dist; material = name; } };

  // Head: front bezel plus a narrower tube housing behind it
  const hy = y - HEAD_Y;
  const bezel = box(x, hy, z - 0.22, 0.76, 0.58, 0.2, 0.1);
  const recess = box(x, hy, z - 0.46, 0.61, 0.43, 0.1, 0.06);
  add(Math.max(bezel, -recess), "shell");
  add(box(x, hy, z + 0.2, 0.56, 0.43, 0.34, 0.12), "shell");
  add(box(x, hy, z - 0.3, 0.63, 0.45, 0.07, 0.03), "panel");
  add(box(x, Math.abs(Math.abs(hy) - 0.12) - 0.06, z + 0.54, 0.34, 0.025, 0.03, 0.01), "metal"); // vents
  add(sphere(Math.abs(x) - 0.76, hy, z - 0.2, 0.13), "accent"); // ears

  // Antenna
  add(capsule(x, y, z, [0.3, 0.95, 0.1], [0.42, 1.22, 0.1], 0.03), "metal");
  add(sphere(x - 0.42, y - 1.24, z - 0.1, 0.09), "accent");

  // Body
  add(capsule(x, y, z, [0, -0.1, 0], [0, -0.4, 0], 0.13), "metal");
  add(box(x, y + 0.63, z, 0.4, 0.31, 0.27, 0.12), "shell");
  add(sphere(x - 0.16, y + 0.55, z - 0.26, 0.075), "accent"); // chest button

  // Arms: one resting, one waving
  add(capsule(x, y, z, [0.42, -0.5, 0], [0.66, -0.84, 0.06], 0.065), "metal");
  add(sphere(x - 0.68, y + 0.9, z - 0.07, 0.12), "accent");
  add(capsule(x, y, z, [-0.42, -0.5, 0], [-0.84, -0.52, 0.05], 0.065), "metal");
  add(capsule(x, y, z, [-0.84, -0.52, 0.05], pose.hand, 0.065), "metal");
  add(sphere(x - pose.hand[0], y - pose.hand[1], z - pose.hand[2], 0.13), "accent");

  // Legs
  const lx = Math.abs(x) - 0.2;
  add(capsule(lx, y, z, [0, -0.9, 0], [0, -1.1, 0], 0.07), "metal");
  add(box(lx, y + 1.17, z - 0.06, 0.16, 0.09, 0.24, 0.07), "accent");
  return [d, material];
}

// --- Rendering --------------------------------------------------------------
const norm = (v) => { const l = Math.hypot(...v); return v.map((n) => n / l); };
const LIGHT = norm([-0.5, 0.7, 0.7]); // in camera space
const cp = Math.cos(PITCH), sp = Math.sin(PITCH);

function shade(px, py, pose) {
  const ca = Math.cos(pose.angle), sa = Math.sin(pose.angle);
  const toWorld = (x, y, z) => {
    const y1 = y * cp + z * sp, z1 = -y * sp + z * cp;
    return [x * ca - z1 * sa, y1, x * sa + z1 * ca];
  };
  const dist = (x, y, z) => scene(...toWorld(x, y, z), pose);
  for (let z = 1.9, i = 0; i < 90 && z > -1.9; i++) {
    const [d, name] = dist(px, py, z);
    if (d < 0.004) {
      const e = 0.008;
      const n = norm([
        dist(px + e, py, z)[0] - dist(px - e, py, z)[0],
        dist(px, py + e, z)[0] - dist(px, py - e, z)[0],
        dist(px, py, z + e)[0] - dist(px, py, z - e)[0],
      ]);
      const diffuse = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
      if (name === "panel") {
        const [wx, wy] = toWorld(px, py, z);
        if (isFace(wx, wy - HEAD_Y, pose.blink)) return { material: "face", light: 1 };
        return { material: "panel", light: 0.08 + 0.12 * diffuse };
      }
      const rim = (1 - Math.max(0, n[2])) ** 3;
      return { material: name, light: Math.min(1, 0.14 + 0.72 * diffuse + 0.3 * rim) };
    }
    z -= d * 0.9;
  }
  return null;
}

const classOf = (material, light) =>
  material.slice(0, 2) + Math.min(SHADES - 1, Math.floor(light * SHADES));

function frame(pose) {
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
      const hit = shade((col + 0.5 - COLS / 2) * CW * ZOOM, (ROWS / 2 - r - 0.5) * CH * ZOOM, pose);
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

function poseAt(t) { // t: 0..1 through the loop
  const turn = 2 * Math.PI * t;
  const wave = Math.sin(turn * 5);
  return {
    angle: turn - 0.5 * Math.sin(turn), // slows down while facing the viewer
    hand: [-1.02 + 0.14 * wave, -0.1 - 0.03 * Math.abs(wave), 0.1],
    blink: (t > 0.05 && t < 0.085) || (t > 0.9 && t < 0.935),
  };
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
  `<g class="f" style="animation-delay:${(i * step - SECONDS).toFixed(3)}s">${frame(poseAt(i / FRAMES))}</g>`);

// Every frame is visible for 1/FRAMES of the loop; reduced-motion users see a still robot.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Rotating 3D ASCII robot with a CRT monitor for a head, waving">
<style>text{font:bold 10px Consolas,Menlo,"DejaVu Sans Mono",monospace}${palette}
.f{visibility:hidden;animation:s ${SECONDS}s step-end infinite}
@keyframes s{0%{visibility:visible}${(100 / FRAMES).toFixed(4)}%,100%{visibility:hidden}}
@media (prefers-reduced-motion:reduce){.f{animation:none}.f:first-of-type{visibility:visible}}</style>
<rect width="${W}" height="${H}" rx="12" fill="${BACKGROUND}"/>
${frames.join("\n")}
</svg>
`;
writeFileSync(new URL("../debug-bot.svg", import.meta.url), svg);
console.log(`debug-bot.svg: ${(svg.length / 1024).toFixed(0)} KB, ${FRAMES} frames`);
