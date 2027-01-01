// Laptop + coffee + Wi-Fi scene, written straight to an animated SVG.
// Usage: node tools/generate-desk.mjs   (no dependencies)
import { writeFileSync } from "node:fs";
import { box, cyl, sphere, torus, render, COLS, ROWS, CW, CH, RAMP, TAU } from "./engine.mjs";
const { sin, cos, abs, max, min, hypot, atan2, floor, PI } = Math;

const FRAMES = 96, SECONDS = 9;
const ramp = (p, a, b) => { const k = min(1, max(0, (p - a) / (b - a))); return k * k * (3 - 2 * k); };
const phase = (t) => (t + 0.62) % 1; // the first frame shows the finished screen

// Code on the screen: [indent, [length, colour], ...] in screen columns
const CODE = [
  [0, [6, "pink"], [9, "blue"], [3, "text"]],
  [3, [5, "pink"], [6, "text"], [8, "green"]],
  [3, [8, "blue"], [4, "yellow"], [6, "text"]],
  [6, [7, "green"], [10, "yellow"]],
  [3, [6, "pink"], [7, "blue"]],
  [0, [3, "text"]],
];
const width = (l) => l.slice(1).reduce((n, [w]) => n + w + 1, l[0]);
const TOTAL = CODE.reduce((n, l) => n + width(l), 0);

const LX = -0.42, HINGE = [-0.74, -0.42], LID = 1.0; // laptop centre, hinge (y, z), lid length

const desk = {
  colors: {
    metal: [165, 175, 205], key: [95, 105, 140], lit: [110, 255, 220], screen: [60, 90, 150],
    pink: [255, 110, 170], blue: [90, 190, 255], green: [120, 240, 140], yellow: [255, 215, 90], text: [235, 240, 255],
    mug: [255, 120, 70], coffee: [175, 105, 60], steam: [170, 200, 225], on: [70, 225, 255], off: [100, 120, 165],
  },
  fixed: { lit: 1, screen: 0.06, pink: 0.95, blue: 0.95, green: 0.95, yellow: 0.95, text: 0.95, on: 0.95 },
  pitch: 0.34, zoom: 0.0068, step: 0.7, dy: 0.1, ambient: 0.22,
  angle: (turn) => {
    const p = phase(turn / TAU);
    return 0.13 * sin(TAU * p) + TAU * ramp(p, 0.83, 1);
  },
  at: (u, t) => {
    const p = phase(t), q = p > 0.93 ? p - 1 : p; // q < 0: reopening while the spin ends
    const open = ramp(q, -0.06, 0.02) * (1 - ramp(q, 0.85, 0.91));
    const phi = 0.03 + 1.8 * open, sp = sin(phi), cp = cos(phi);
    const typed = TOTAL * min(1, max(0, (q - 0.05) / 0.4)), typing = q > 0.05 && q < 0.45;
    const power = q > -0.04 && q < 0.89;
    // Wi-Fi: connects arc by arc, then pulses, then drops when the lid closes
    const beat = floor(((q - 0.1) / 0.66) * 25) % 5;
    const bars = !power ? 0 : q < 0.1 ? min(4, 1 + floor((q + 0.04) / 0.03)) : q > 0.76 ? 4 : [4, 4, 2, 3, 4][beat];
    const hitKey = typing ? floor(p * 96) * 7 : -1;
    const bob = 0.035 * sin(u * 2);

    const onScreen = (col, v) => {
      const r = floor((0.9 - v) / 0.135);
      if (r < 0 || r >= CODE.length || (0.9 - v) / 0.135 - r > 0.62) return "screen";
      let before = 0;
      for (let i = 0; i < r; i++) before += width(CODE[i]);
      const at = before + col;
      if (col >= 0 && at >= typed - 1.5 && at < typed + 0.5 && col < width(CODE[r]) + 1 && (typing || floor(p * 24) % 2)) return "text"; // cursor
      if (at > typed) return "screen";
      let c = CODE[r][0];
      for (const [w, m] of CODE[r].slice(1)) { if (col >= c && col < c + w) return m; c += w + 1; }
      return "screen";
    };

    return (x0, y, z) => {
      let d = 1e9, m = "";
      const add = (v, name) => { if (v < d) { d = v; m = name; } };
      const x = x0 - LX;

      // Base with keyboard and trackpad
      let top = "metal";
      if (y > HINGE[0] - 0.02 && abs(x) < 0.92) {
        const kz = (z + 0.32) / 0.115, kx = (x + 0.92) / 0.123;
        if (kz > 0 && kz < 4) {
          const id = floor(kz) * 15 + floor(kx);
          if (kx % 1 > 0.2 && kz % 1 > 0.18) top = id === hitKey % 60 ? "lit" : "key";
        } else if (abs(x) < 0.22 && z > 0.22 && z < 0.5) top = "key";
      }
      add(box(x, y - HINGE[0] + 0.05, z - 0.08, 1.04, 0.05, 0.52, 0.04), top);

      // Lid, hinged at the back of the base
      const dy = y - HINGE[0] - 0.02, dz = z - HINGE[1];
      const v = dy * sp + dz * cp, w = -dy * cp + dz * sp;
      const lid = box(x, v - LID / 2, w, 1.04, LID / 2, 0.035, 0.03);
      let face = "metal";
      if (w > 0.02 && abs(x) < 0.97 && v > 0.08 && v < 0.94) face = power ? onScreen((x + 0.9) / 0.055, v) : "screen";
      if (w < -0.02 && hypot(x, v - 0.52) < 0.11) face = power ? "lit" : "key"; // badge on the back
      add(lid, face);

      // Coffee
      const mx = x0 - 1.26, mz = z - 0.2, my = y + 0.53;
      add(max(cyl(mx, my, mz, 0.31, 0.29, 0.05), -cyl(mx, my - 0.1, mz, 0.245, 0.27)), "mug");
      add(cyl(mx, my - 0.18, mz, 0.25, 0.02), "coffee");
      add(max(hypot(hypot(mx - 0.33, my) - 0.15, mz) - 0.05, 0.29 - hypot(mx, mz)), "mug");
      add(cyl(mx, my + 0.3, mz, 0.48, 0.03), "metal");
      for (const [i, cx] of [[0, -0.1], [1, 0.1]]) {
        const h = y + 0.3, end = 0.62 + 0.12 * sin(u * 3 + i * 2.5);
        const s = hypot(mx - cx - 0.07 * sin(y * 7 - u * 6 + i * 2), mz) - 0.055 * (1.1 - 0.6 * h);
        add(max(s, -h, h - end), "steam");
      }

      // Wi-Fi symbol floating above the laptop
      const wy = y - 0.52 - bob, wz = z + 0.15;
      add(sphere(x, wy, wz, 0.1), bars >= 1 ? "on" : "off");
      const a = min(0.8, max(-0.8, atan2(x, wy)));
      for (let i = 1; i <= 3; i++) {
        const R = 0.03 + 0.29 * i;
        add(hypot(x - R * sin(a), wy - R * cos(a), wz) - 0.066, bars > i ? "on" : "off");
      }
      return [d, m];
    };
  },
};

const grids = render(desk, FRAMES);
const colors = Object.values(desk.colors);
const used = new Set();
const groups = grids.map((g, f) => {
  let out = "";
  g.split("\n").forEach((row, r) => {
    for (const q of row.matchAll(/[^ ]+/g)) {
      const cells = [...q[0]].map((c) => c.charCodeAt(0) - 48);
      for (let i = 0; i < cells.length;) {
        const cls = (v) => floor(v / 10) * 5 + ((v % 10) >> 1);
        let j = i, text = "";
        while (j < cells.length && cls(cells[j]) === cls(cells[i])) text += RAMP[cells[j++] % 10];
        used.add(cls(cells[i]));
        out += `<text class="c${cls(cells[i])}" x="${(q.index + i) * CW}" y="${(r + 1) * CH - 2}"${text.length > 1 ? ` textLength="${text.length * CW}"` : ""}>${text}</text>`;
        i = j;
      }
    }
  });
  return `<g class="f" style="animation-delay:${((f * SECONDS) / FRAMES - SECONDS).toFixed(3)}s">${out}</g>`;
});
const css = [...used].sort((a, b) => a - b).map((c) =>
  `.c${c}{fill:rgb(${colors[floor(c / 5)].map((v) => Math.round(v * (0.4 + 0.15 * (c % 5)))).join()})}`).join("");
const W = COLS * CW, H = ROWS * CH;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="3D ASCII laptop typing code next to a steaming coffee, with a Wi-Fi symbol connecting above it">
<style>text{font:bold 10px Consolas,Menlo,"DejaVu Sans Mono",monospace}${css}
.f{visibility:hidden;animation:s ${SECONDS}s step-end infinite}
@keyframes s{0%{visibility:visible}${(100 / FRAMES).toFixed(4)}%,100%{visibility:hidden}}
@media (prefers-reduced-motion:reduce){.f{animation:none}.f:first-of-type{visibility:visible}}</style>
<rect width="${W}" height="${H}" rx="12" fill="#0d1117"/>
${groups.join("\n")}
</svg>
`;
writeFileSync(new URL("../debug-desk.svg", import.meta.url), svg);
console.log(`debug-desk.svg: ${(svg.length / 1024).toFixed(0)} KB, ${FRAMES} frames`);
