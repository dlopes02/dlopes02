// 3D ASCII desk setup: glass-sided tower PC, dual monitors, coffee and Wi-Fi.
// Usage: node tools/generate-setup.mjs   (no dependencies)
import { writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { box, cone, cyl, ell, sphere, RAMP, TAU } from "./engine.mjs";
const { sin, cos, abs, max, min, hypot, atan2, floor, round } = Math;

const COLS = 184, ROWS = 68, CW = 6, CH = 10;
const FRAMES = 100, SECONDS = 11;
const PITCH = 0.36, ZOOM = 0.0048, DEPTH = 3;
const BG = [13, 17, 23];

const COLORS = {
  case: [150, 158, 190], inner: [50, 58, 90], tray: [62, 70, 104], strap: [20, 24, 36], board: [45, 120, 105], chip: [120, 135, 165], gpu: [225, 230, 245],
  blade: [150, 165, 200], gap: [45, 52, 80], tube: [95, 105, 135], metal: [165, 175, 205], key: [95, 105, 140],
  screen: [60, 90, 150], pink: [255, 110, 170], blue: [90, 190, 255], green: [120, 240, 140], yellow: [255, 215, 90], text: [235, 240, 255],
  muted: [130, 150, 200], red: [255, 50, 60],
  mug: [255, 205, 60], coffee: [175, 105, 60], steam: [170, 200, 225], on: [70, 225, 255], off: [100, 120, 165],
};
const FIXED = { gap: 0.25, screen: 0.06, pink: 0.95, blue: 0.95, green: 0.95, yellow: 0.95, text: 0.95, on: 0.95, rgb: 0.95, muted: 0.7, red: 0.95 };
const GLOW = [[60, 220, 255], [80, 130, 255], [165, 90, 255], [255, 80, 190], [165, 90, 255], [80, 130, 255]]; // RGB lighting cycle
const hue = (h) => GLOW[floor((((h % 1) + 1) % 1) * GLOW.length)];

// Code on the screen: [indent, [length, colour], ...] in screen columns
const CODE = [
  [0, [6, "pink"], [11, "blue"], [4, "text"]],
  [3, [5, "pink"], [8, "text"], [10, "green"]],
  [3, [9, "blue"], [5, "yellow"], [7, "text"]],
  [6, [8, "green"], [13, "yellow"]],
  [6, [4, "pink"], [9, "text"], [6, "blue"]],
  [3, [7, "pink"], [8, "blue"]],
  [0, [3, "text"]],
];
const width = (l) => l.slice(1).reduce((n, [w]) => n + w + 1, l[0]);
const TOTAL = CODE.reduce((n, l) => n + width(l), 0);

// The website that code builds: [code line that adds it, row, column, text, colour]
const fill = (line, row, col, w, rows, glyph, color) => Array.from({ length: rows }, (_, i) => [line, row + i, col, glyph.repeat(w), color]);
const PAGE = [
  [0, 0, 1, "DLOPES", "pink"], [0, 0, 24, "HOME", "text"], [0, 0, 30, "WORK", "muted"], [0, 0, 36, "ABOUT", "muted"],
  [1, 2, 1, "HELLO, WORLD!", "text"], [1, 3, 1, "FULL STACK DEV", "text"],
  [2, 5, 1, "=================", "muted"], [2, 6, 1, "=============", "muted"],
  ...fill(3, 2, 23, 20, 7, "@", "rgb"),
  [4, 8, 1, "@@@ START @@@", "green"],
  ...[["pink", 1], ["blue", 16], ["yellow", 31]].flatMap(([color, col]) => [...fill(5, 10, col, 12, 3, "@", color), [5, 13, col, "=========", "text"], [5, 14, col, "======", "muted"]]),
  [6, 16, 1, "MY WORK", "text"], ...fill(6, 17, 1, 20, 4, "@", "blue"), ...fill(6, 17, 23, 20, 4, "@", "rgb"),
  [6, 21, 1, "============", "muted"], [6, 21, 23, "============", "muted"],
];
const BUTTON = 8, SCROLL = 8; // page row of the button, rows the page scrolls
const CURSOR = ["@", "@@", "@@@", "@@@@", "@@"];

const REAR = TAU / 2 + 0.58; // angle that shows the rear panel of the tower head-on
const ramp = (p, a, b) => { const k = min(1, max(0, (p - a) / (b - a))); return k * k * (3 - 2 * k); };
const sway = (p) => 0.1 * sin(TAU * p); // gentle swing of the camera
const phase = (t) => (t + 0.55) % 1; // the first frame shows the finished screen
const TILT = [cos(0.1), sin(0.1)]; // slight slope of a real keyboard
const LOGO = [ // lettering on the GPU backplate
  "@@@@@@@  @@@@ @@",
  "@@ @ @@ '@@.  @@",
  "@@ @ @@ @@@@  @@",
];
const SPACE = 46; // key id of the space bar
const FLOOR = -1.0, MON = [-1.65, -0.2], WIFI = -0.93; // desk height, monitor centres
const TOWER = { x: 1.52, z: 0, yaw: 0.6, L: 0.74, H: 1.56, W: 0.42 }; // front is +x, glass is +z (local)

function sceneAt(t) {
  const p = phase(t), spin = t * TAU * (18 / 7), glow = 3 * t;
  const typed = p > 0.7 ? 0 : TOTAL * min(1, max(0, (p - 0.03) / 0.32)), typing = p > 0.03 && p < 0.35;
  const beat = floor(t * 24) % 6, bars = [4, 4, 4, 2, 3, 4][(beat + 1) % 6];
  // Two hands typing: each key stays down for two frames, every fifth stroke of the right hand is the space bar
  const beatL = floor(p * FRAMES / 2), beatR = floor((p * FRAMES + 1) / 2), pick = (n, k) => floor(abs(sin(n * 12.9898 + k)) * 43758.5);
  const keysDown = !typing ? [] : [
    (pick(beatL, 1) % 3) * 14 + pick(beatL, 2) % 6,
    beatR % 5 === 0 ? SPACE : (pick(beatR, 3) % 3) * 14 + 7 + pick(beatR, 4) % 6,
  ];
  const cy = cos(TOWER.yaw), sy = sin(TOWER.yaw), bob = 0.03 * sin(t * TAU * 2);
  let d, m, h; // nearest distance, material, hue
  const add = (v, name, tint = 0) => { if (v < d) { d = v; m = name; h = tint; } };

  // Fan in the (u, v) plane, w along its axis
  const fan = (u, v, w, R, id, thick = 0.045, rim = 0.05) => {
    const r = hypot(u, v), v0 = max(r - R, abs(w) - thick);
    if (v0 >= d) return;
    const a = atan2(v, u);
    if (r > R - rim) add(v0, "rgb", a / TAU + glow + id * 0.17);
    else if (r < 0.05) add(v0, "chip");
    else add(v0, cos(7 * (a + spin + r * 4)) > -0.15 ? "blade" : "gap");
  };

  // Cable management behind the tray: nested parallel runs, velcro straps, PSU, SSDs and fan hub
  const cabling = (x, y, z) => {
    for (let i = 0; i < 4; i++) {
      const cx = 0.24 + 0.085 * i, lo = 0.46 - 0.1026 * i, hi = 1.04 + 0.1026 * i, w = 0.38;
      const run = min(
        cone(x, y, z, [-0.2, lo, -w], [cx, lo, -w], 0.027), cone(x, y, z, [cx, lo, -w], [cx, hi, -w], 0.027),
        cone(x, y, z, [cx, hi, -w], [-0.5, hi, -w], 0.027));
      add(run, "text");
    }
    for (const sy of [0.62, 0.9]) add(box(x - 0.37, y - sy, z + 0.385, 0.19, 0.03, 0.033, 0.01), "strap");
    for (const sx of [-0.3, 0.02]) add(box(x - sx, y - 1.19, z + 0.385, 0.028, 0.21, 0.033, 0.01), "strap");
    add(box(x + 0.44, y - 0.3, z + 0.37, 0.24, 0.2, 0.04, 0.01), hypot(x + 0.44, y - 0.3) < 0.15 ? (sin(hypot(x + 0.44, y - 0.3) * 90) > 0 ? "chip" : "gap") : "case"); // PSU
    for (let i = 0; i < 2; i++) add(box(x + 0.14, y - 0.66 - 0.2 * i, z + 0.37, 0.15, 0.075, 0.03, 0.01), abs(x + 0.14) < 0.07 && abs(y - 0.66 - 0.2 * i) < 0.03 ? "on" : "metal"); // SSDs
    add(box(x + 0.52, y - 0.78, z + 0.37, 0.09, 0.14, 0.03, 0.01), abs(x + 0.52) < 0.04 ? "rgb" : "chip", y - glow); // fan hub
  };

  // Backplate lettering, turned towards the viewer so it reads straight from the front
  const backplate = (x, z) => {
    const col = floor((x * cy - z * sy) / 0.0288 + 8), row = floor((x * sy + z * cy) / 0.136 + 1.5);
    if (row < 0 || row > 2 || col < -1 || col > 16) return ["gpu", 0];
    const c = LOGO[row][col] ?? " ";
    return c === " " ? ["gap", 0] : ["red", c];
  };

  const tower = (x, y, z) => {
    const { L, H, W } = TOWER;
    add(box(x, y - H + 0.02, z, L, 0.025, W, 0.01), "case"); // top
    add(box(x, y - 0.05, z, L, 0.03, W, 0.01), "case"); // bottom
    add(box(x, y - H / 2, z + 0.335, L, H / 2, 0.01, 0.005), z > -0.335 ? "inner" : "tray"); // motherboard tray
    if (z < -0.3) cabling(x, y, z);
    add(box(x - L + 0.03, y - H / 2, z, 0.03, H / 2, W, 0.01), "case"); // front
    add(box(x + L - 0.03, y - H / 2, z, 0.03, H / 2, W, 0.01), x > -L + 0.05 ? "inner" : "case"); // rear
    add(box(abs(x) - L + 0.12, y, z, 0.08, 0.05, W - 0.06, 0.02), "chip"); // feet
    for (let i = 0; i < 3; i++) fan(z, y - 0.32 - 0.465 * i, x - L + 0.02, 0.225, i); // front intake
    fan(z, y - 1.2, x + L - 0.02, 0.22, 4); // rear exhaust
    for (let i = 0; i < 3; i++) fan(x - 0.43 * (i - 1) + 0.02, z, y - 0.13, 0.2, i + 5, 0.018, 0.035); // bottom, under the GPU
    for (let i = 0; i < 3; i++) fan(x - 0.44 * (i - 1), z, y - H + 0.015, 0.215, i + 8, 0.035, 0.045); // top exhaust
    for (let i = 0; i < 4; i++) add(box(x + 0.66, y - 0.5 - 0.09 * i, z + 0.02, 0.1, 0.02, 0.22, 0.01), "chip"); // expansion slots

    // Motherboard, pump with tubes, RAM, GPU, SSD
    add(box(x + 0.14, y - 0.99, z + 0.3, 0.46, 0.47, 0.02, 0.01), sin(x * 60) * sin(y * 45) > 0.55 ? "chip" : "board");
    const px = x + 0.27, py = y - 1.18, pr = hypot(px, py);
    add(max(pr - 0.16, abs(z + 0.17) - 0.1), pr > 0.1 ? "rgb" : "chip", atan2(py, px) / TAU - glow);
    add(cone(x, y, z, [-0.12, 1.22, -0.1], [0.2, 1.44, -0.05], 0.03), "tube");
    add(cone(x, y, z, [0.2, 1.44, -0.05], [0.56, 1.36, -0.05], 0.03), "tube");
    for (let i = 0; i < 2; i++) // two RAM sticks, lit along the front edge
      add(box(x - 0.08 - 0.17 * i, y - 1.12, z + 0.15, 0.042, 0.22, 0.12, 0.005), z > -0.06 || y > 1.33 ? "rgb" : "metal", y * 1.1 - glow + i * 0.5);
    const [gpu, mark] = z > 0.19 && abs(y - 0.66) < 0.026 ? ["rgb", x * 0.5 + glow] : y > 0.735 ? backplate(x + 0.05, z + 0.04) : ["gpu", 0];
    add(box(x + 0.05, y - 0.66, z + 0.04, 0.56, 0.085, 0.24, 0.03), gpu, mark);
    add(box(x - 0.52, y - 0.95, z + 0.3, 0.1, 0.14, 0.03, 0.01), "metal");
  };

  const onScreen = (x, y) => {
    const col = (x + 0.58) / 0.041, r = floor((0.38 - y) / 0.1026), f = (0.38 - y) / 0.1026 - r;
    if (r < 0 || r >= CODE.length || f > 0.5) return "screen";
    let at = col;
    for (let i = 0; i < r; i++) at += width(CODE[i]);
    if (col >= 0 && at >= typed - 1.5 && at < typed + 0.5 && col < width(CODE[r]) + 1) return "text"; // cursor
    if (at > typed) return "screen";
    let c = CODE[r][0];
    for (const [w, name] of CODE[r].slice(1)) { if (col >= c && col < c + w) return name; c += w + 1; }
    return "screen";
  };

  // Browser on the right monitor: the page appears as its code is typed, then it gets used
  let sum = 0;
  const built = CODE.filter((l) => typed >= (sum += width(l)) - 1e-6).length;
  const scroll = round(SCROLL * (ramp(p, 0.43, 0.47) - ramp(p, 0.51, 0.54)));
  const move = ramp(p, 0.35, 0.39), away = ramp(p, 0.42, 0.46), home = ramp(p, 0.54, 0.58), clicked = p > 0.395 && p < 0.43;
  const cursor = [36 - 27 * move + 21 * away + 6 * home, 13 - 3 * move + away + 2 * home], [curX, curY] = cursor.map(round);
  const mouseX = 0.24 + (cursor[0] - 36) * 0.0055, mouseZ = 0.7 + (cursor[1] - 13) * 0.035; // the mouse follows the cursor
  const scrolling = (p > 0.43 && p < 0.47) || (p > 0.51 && p < 0.54);
  const browser = Array.from({ length: 17 }, () => Array(44).fill(null));
  const put = (row, col, text, color) => { for (let i = 0; i < text.length; i++) if (text[i] !== " " && browser[row]?.[col + i] !== undefined) browser[row][col + i] = [color, text[i]]; };
  for (const [line, row, col, text, color] of PAGE) {
    const at = row - scroll + 2;
    if (line < built && at > 1) put(at, col, text, row === BUTTON && color === "green" && clicked ? "text" : color);
  }
  put(0, 1, "@", "pink"); put(0, 3, "@", "yellow"); put(0, 5, "@", "green"); put(0, 9, "LOCALHOST:3000", "text");
  put(1, 0, "-".repeat(44), "muted"); put(1, 0, "=".repeat(round(44 * typed / TOTAL)), "on");
  if (p > 0.34 && p < 0.6) CURSOR.forEach((l, i) => put(curY + i, curX, l, "text"));
  const level = Math.tan(PITCH) * sin(sway(p)); // keeps text lines on one character row while the camera swings
  const site = (x, y) => {
    const cell = browser[floor((0.431 - y) / 0.0513)]?.[floor((x + 0.634) / 0.0288)];
    return !cell ? ["screen", 0] : cell[0] === "rgb" ? ["rgb", x * 0.5 - y * 0.6 + glow] : cell;
  };

  const dist = (x, y, z) => {
    d = 1e9; m = "";
    // Tower, skipped while the ray is far from its bounds
    const tx = (x - TOWER.x) * cy + (z - TOWER.z) * sy, tz = -(x - TOWER.x) * sy + (z - TOWER.z) * cy, ty = y - FLOOR;
    const far = box(tx, ty - TOWER.H / 2, tz, TOWER.L + 0.06, TOWER.H / 2 + 0.06, TOWER.W + 0.03, 0);
    if (far > 0.05) add(far + 0.02, "case"); else tower(tx, ty, tz);

    // Monitors: code on the left, the website it builds on the right
    const mz = z + 0.12, my = y - 0.02;
    for (let i = 0; i < 2; i++) {
      const mx = x - MON[i], near = box(mx, y + 0.25, mz, 0.75, 0.85, 0.3, 0);
      if (near > 0.05) { add(near + 0.02, "metal"); continue; }
      const logo = hypot(mx, my);
      let face = "metal", tint = 0;
      if (mz > 0.02 && abs(mx) < 0.665 && abs(my) < 0.45) [face, tint] = i ? site(mx, my + level * mx) : [onScreen(mx, my + level * mx), 0];
      else if (mz < -0.02 && logo > 0.1 && logo < 0.17) face = "text";
      add(box(mx, my, mz, 0.7, 0.49, 0.035, 0.02), face, tint);
      add(box(mx, y + 0.7, mz + 0.06, 0.07, 0.3, 0.03, 0.02), "metal");
      add(box(mx, y - FLOOR - 0.03, mz, 0.3, 0.025, 0.2, 0.02), "metal");
    }

    // Mechanical keyboard, lying on the desk, every key backlit
    const kx = x + 0.88, dy = y - FLOOR - 0.06, dz = z - 0.7;
    const ky = dy * TILT[0] + dz * TILT[1], kz = dz * TILT[0] - dy * TILT[1];
    const v = (kz + 0.216) / 0.108, u = (kx + 0.6) / 0.0858 - 0.25 * (floor(v) % 2);
    let top = "key", tint = 0;
    if (ky > 0.02 && u > 0 && u < 14 && v > 0 && v < 4) {
      const space = v > 3 && u > 4 && u < 10, id = space ? SPACE : floor(v) * 14 + floor(u);
      if (space || u % 1 > 0.34) { top = keysDown.includes(id) ? "text" : keysDown.some((k) => k !== SPACE && abs(k - id) === 1) ? "gap" : "rgb"; tint = kx * 0.9 + v * 0.08 - glow; }
      else top = "gap";
    }
    add(box(kx, ky, kz, 0.66, 0.035, 0.26, 0.02), top, tint);

    // Gaming mouse: glowing rim, split buttons, lit wheel and palm logo
    const ox = x - mouseX, qy = y - FLOOR - 0.05, qz = z - mouseZ;
    const oy = qy * TILT[0] + qz * TILT[1], oz = qz * TILT[0] - qy * TILT[1];
    const wheel = abs(ox) < 0.03 && oz > -0.17 && oz < -0.06, logo = hypot(ox, oz - 0.12) < 0.05;
    const lit = (clicked && ox < -0.018 && oz < -0.02) || (scrolling && abs(ox) < 0.05 && oz < -0.02); // pressed button, turning wheel
    const split = (abs(ox) < 0.018 && oz < 0) || abs(oz) < 0.022;
    add(ell(ox, oy - 0.02, oz, 0.15, 0.12, 0.25), lit ? "on" : wheel || logo ? "rgb" : split ? "gap" : "gpu", 0.5 - glow);
    add(ell(ox, oy + 0.03, oz, 0.2, 0.035, 0.3), "rgb", atan2(oz, ox) / TAU + glow);

    // Coffee
    const cx = x + 2.3, cz = z - 0.55, c = y - FLOOR - 0.24;
    add(max(cyl(cx, c, cz, 0.19, 0.19, 0.03), -cyl(cx, c - 0.06, cz, 0.15, 0.17)), "mug");
    add(cyl(cx, c - 0.12, cz, 0.155, 0.015), "coffee");
    add(max(hypot(hypot(cx - 0.2, c) - 0.1, cz) - 0.035, 0.18 - hypot(cx, cz)), "mug");
    add(cyl(cx, c + 0.21, cz, 0.26, 0.02), "metal");
    for (let i = 0; i < 2; i++) {
      const e = c - 0.15, end = 0.36 + 0.07 * sin(t * TAU * 3 + i * 2.5);
      add(max(hypot(cx + 0.06 - 0.12 * i - 0.045 * sin(y * 10 - t * TAU * 6 + i * 2), cz) - 0.036, -e, e - end), "steam");
    }

    // Wi-Fi above the monitors
    const wx = x - WIFI, wy = y - 0.74 - bob, a = min(0.8, max(-0.8, atan2(wx, wy)));
    add(sphere(wx, wy, mz, 0.06), "on");
    for (let i = 1; i <= 3; i++) {
      const R = 0.02 + 0.17 * i;
      add(hypot(wx - R * sin(a), wy - R * cos(a), mz) - 0.042, bars > i ? "on" : "off");
    }
    return d;
  };
  return { dist, info: () => [m, h] }; // info: material and hue at the last point measured
}

// --- Rendering --------------------------------------------------------------
const norm = (v) => { const l = hypot(...v) || 1; return v.map((n) => n / l); };
const LIGHT = norm([-0.5, 0.7, 0.7]);
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

function renderFrame(f) {
  const t = f / FRAMES, p = phase(t), { dist, info } = sceneAt(t);
  const angle = sway(p) + REAR * ramp(p, 0.58, 0.73) + (TAU - REAR) * ramp(p, 0.87, 1); // pauses facing the cabling
  const back = ramp(p, 0.58, 0.64) * (1 - ramp(p, 0.95, 1)), zoom = ZOOM * (1 + 0.13 * back), lift = 0.024 - 0.095 * back; // whole rows, so the code stays crisp
  const cp = cos(PITCH), sp = sin(PITCH), ca = cos(angle), sa = sin(angle);
  const world = (x, y, z) => {
    const y1 = y * cp + z * sp, z1 = -y * sp + z * cp;
    return [x * ca - z1 * sa, y1, x * sa + z1 * ca];
  };
  const at = (x, y, z) => dist(...world(x, y, z));
  const local = ([x, y, z]) => {
    const c = cos(TOWER.yaw), s = sin(TOWER.yaw), dx = x - TOWER.x, dz = z - TOWER.z;
    return [dx * c + dz * s, y - FLOOR, -dx * s + dz * c];
  };

  return Array.from({ length: ROWS }, (_, r) => Array.from({ length: COLS }, (_, c) => {
    const px = (c + 0.5 - COLS / 2) * CW * zoom, py = (ROWS / 2 - r - 0.5) * CH * zoom + lift;
    let z = DEPTH, rgb = null, glyph = " ";
    for (let i = 0; i < 130 && z > -DEPTH; i++) {
      const d = at(px, py, z);
      if (d < 0.004) {
        const [m, h] = info();
        let light = FIXED[m];
        if (light === undefined) {
          const e = 0.006;
          const n = norm([at(px + e, py, z) - at(px - e, py, z), at(px, py + e, z) - at(px, py - e, z), at(px, py, z + e) - at(px, py, z - e)]);
          const diff = max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
          light = min(0.99, 0.24 + 0.62 * diff + 0.3 * (1 - max(0, n[2])) ** 3);
        }
        rgb = (m === "rgb" ? hue(h) : COLORS[m]).map((v) => v * (0.4 + 0.6 * light));
        glyph = typeof h === "string" ? h : RAMP[min(9, floor(light * 10))];
        break;
      }
      z -= d * 0.8;
    }
    // Mirrored side glass: a plane in front of the components with moving reflections
    const a = local(world(px, py, 0)), b = local(world(px, py, 1)), k = (TOWER.W - a[2]) / (b[2] - a[2]);
    const gx = a[0] + (b[0] - a[0]) * k, gy = a[1] + (b[1] - a[1]) * k;
    if (k > z && b[2] > a[2] && abs(gx) < TOWER.L && gy > 0.06 && gy < TOWER.H - 0.03) {
      const s = (((gx * 0.75 - gy * 0.45 + angle * 0.9 + t) % 1) + 1) % 1;
      const band = abs(s - 0.35) < 0.055 || abs(s - 0.47) < 0.018;
      rgb = mix(rgb ?? BG, [190, 220, 255], band ? 0.5 : 0.07);
      if (band && (glyph === " " || RAMP.indexOf(glyph) < 5)) glyph = "/";
    }
    // Smoked, semi-transparent rear panel over the cabling
    const kb = (-TOWER.W - a[2]) / (b[2] - a[2]), bx = a[0] + (b[0] - a[0]) * kb, by = a[1] + (b[1] - a[1]) * kb;
    if (kb > z && b[2] < a[2] && abs(bx) < TOWER.L && by > 0.06 && by < TOWER.H - 0.03) {
      const s = (((bx * 0.75 + by * 0.45 + angle * 0.9) % 1) + 1) % 1, band = abs(s - 0.4) < 0.03;
      rgb = mix(rgb ?? BG, band ? [190, 220, 255] : [40, 46, 72], band ? 0.35 : 0.2);
      if (band && (glyph === " " || RAMP.indexOf(glyph) < 5)) glyph = "/";
    }
    return rgb && glyph !== " " ? [glyph, rgb.map((v) => min(255, round(v / 24) * 24)).join()] : null;
  }));
}

if (!isMainThread) {
  parentPort.on("message", (f) => parentPort.postMessage([f, renderFrame(f)]));
} else {
  const grids = [], workers = max(1, floor(availableParallelism() / 2));
  let next = 0;
  await Promise.all(Array.from({ length: workers }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url));
    const feed = () => (next < FRAMES ? w.postMessage(next++) : w.terminate().then(done));
    w.on("message", ([f, grid]) => { grids[f] = grid; feed(); }).on("error", fail);
    feed();
  })));

  const classes = new Map(); // colour -> class name
  const classFor = (key) => {
    if (!classes.has(key)) classes.set(key, `c${classes.size.toString(36)}`);
    return classes.get(key);
  };
  const groups = grids.map((grid, f) => {
    let out = "";
    grid.forEach((row, r) => {
      let run = null;
      const flush = () => {
        if (run) out += `<text class="${classFor(run.key)}" x="${run.c * CW}" y="${(r + 1) * CH - 2}"${run.text.length > 2 ? ` textLength="${run.text.length * CW}"` : ""}>${run.text}</text>`;
        run = null;
      };
      row.forEach((cell, c) => {
        if (!cell || run?.key !== cell[1]) flush();
        if (cell) { run ??= { key: cell[1], c, text: "" }; run.text += cell[0]; }
      });
      flush();
    });
    return `<g class="f" style="animation-delay:${((f * SECONDS) / FRAMES - SECONDS).toFixed(3)}s">${out}</g>`;
  });
  const css = [...classes].map(([rgb, name]) => `.${name}{fill:rgb(${rgb})}`).join("");
  const W = COLS * CW, H = ROWS * CH;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="3D ASCII desk setup: a glass-sided tower PC with spinning RGB fans, two monitors with code and the website it builds, a steaming coffee and a Wi-Fi symbol">
<style>text{font:bold 10px Consolas,Menlo,"DejaVu Sans Mono",monospace}${css}
.f{visibility:hidden;animation:s ${SECONDS}s step-end infinite}
@keyframes s{0%{visibility:visible}${(100 / FRAMES).toFixed(4)}%,100%{visibility:hidden}}
@media (prefers-reduced-motion:reduce){.f{animation:none}.f:first-of-type{visibility:visible}}</style>
<rect width="${W}" height="${H}" rx="12" fill="rgb(${BG})"/>
${groups.join("\n")}
</svg>
`;
  writeFileSync(new URL("../debug-setup.svg", import.meta.url), svg);
  console.log(`debug-setup.svg: ${(svg.length / 1024).toFixed(0)} KB, ${FRAMES} frames, ${classes.size} colours`);
}
