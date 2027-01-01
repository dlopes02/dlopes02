// Small ray-marcher that turns signed distance functions into ASCII frames.
export const COLS = 100, ROWS = 46, CW = 6, CH = 10, RAMP = ".:;!+*x#%@";
export const TAU = 2 * Math.PI;
const { hypot, min, max, abs, sin, cos } = Math;

export const sphere = (x, y, z, r) => hypot(x, y, z) - r;
export const ell = (x, y, z, a, b, c) => {
  const k0 = hypot(x / a, y / b, z / c), k1 = hypot(x / (a * a), y / (b * b), z / (c * c));
  return k1 === 0 ? -min(a, b, c) : (k0 * (k0 - 1)) / k1;
};
export const box = (x, y, z, a, b, c, r = 0.03) => {
  const qx = abs(x) - a + r, qy = abs(y) - b + r, qz = abs(z) - c + r;
  return hypot(max(qx, 0), max(qy, 0), max(qz, 0)) + min(max(qx, qy, qz), 0) - r;
};
// Capsule whose radius goes from r1 (at a) to r2 (at b)
export const cone = (x, y, z, a, b, r1, r2 = r1) => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const px = x - a[0], py = y - a[1], pz = z - a[2];
  const h = min(1, max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return hypot(px - bx * h, py - by * h, pz - bz * h) - r1 - (r2 - r1) * h;
};
export const cyl = (x, y, z, r, h, e = 0.03) => { // axis y, half height h
  const a = hypot(x, z) - r + e, b = abs(y) - h + e;
  return min(max(a, b), 0) + hypot(max(a, 0), max(b, 0)) - e;
};
export const torus = (x, y, z, R, r) => hypot(hypot(x, z) - R, y) - r; // axis y
export const su = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - (h * h * k) / 4; };
export const rot = (a, b, t) => [a * cos(t) - b * sin(t), a * sin(t) + b * cos(t)];

const norm = (v) => { const l = hypot(...v) || 1; return v.map((n) => n / l); };
const LIGHT = norm([-0.5, 0.7, 0.7]);

// Returns FRAMES grids; every cell is " " or a char encoding material and brightness.
export function render(fig, frames) {
  const mats = Object.keys(fig.colors);
  const { pitch = 0.18, zoom = 0.0062, dy = 0, step = 0.85, ambient = 0.18, fixed = {} } = fig;
  const cp = cos(pitch), sp = sin(pitch);
  return Array.from({ length: frames }, (_, f) => {
    const t = f / frames, turn = TAU * t;
    const angle = fig.angle ? fig.angle(turn) : turn - 0.5 * sin(turn);
    const ca = cos(angle), sa = sin(angle), scene = fig.at(turn, t);
    const dist = (x, y, z) => {
      const y1 = y * cp + z * sp, z1 = -y * sp + z * cp;
      return scene(x * ca - z1 * sa, y1, x * sa + z1 * ca);
    };
    const rows = [];
    for (let r = 0; r < ROWS; r++) {
      let row = "";
      for (let c = 0; c < COLS; c++) {
        const px = (c + 0.5 - COLS / 2) * CW * zoom, py = (ROWS / 2 - r - 0.5) * CH * zoom + dy;
        let cell = " ";
        for (let z = 2.1, i = 0; i < 110 && z > -2.1; i++) {
          const [d, name] = dist(px, py, z);
          if (d < 0.005) {
            let light = fixed[name];
            if (light === undefined) {
              const e = 0.008;
              const n = norm([
                dist(px + e, py, z)[0] - dist(px - e, py, z)[0],
                dist(px, py + e, z)[0] - dist(px, py - e, z)[0],
                dist(px, py, z + e)[0] - dist(px, py, z - e)[0]]);
              const diff = max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
              light = ambient + (0.86 - ambient) * diff + 0.3 * (1 - max(0, n[2])) ** 3;
            }
            cell = String.fromCharCode(48 + mats.indexOf(name) * 10 + min(9, Math.floor(light * 10)));
            break;
          }
          z -= d * step;
        }
        row += cell;
      }
      rows.push(row.trimEnd());
    }
    return rows.join("\n");
  });
}
