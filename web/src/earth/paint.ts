import type { DayPicture, NightWindow } from "./pictures";

// Paints the Earth on a 2D canvas, one pixel at a time, in plain script. It needs no WebGL and
// asks nothing of the graphics card. The light is the one of globe/daylight.ts: a sun fixed to the
// screen, a day side at the lower right, blue air along the limb.

/** Where the Earth stands on the canvas, in canvas pixels, and what is at the middle of it. */
export interface View {
  cx: number;
  cy: number;
  radius: number;
  lon: number;
  lat: number;
}

const SUN_LENGTH = Math.hypot(0.8, -0.45, -0.3);
const SUN_X = 0.8 / SUN_LENGTH;
const SUN_Y = -0.45 / SUN_LENGTH;
const SUN_Z = -0.3 / SUN_LENGTH;
const GLOW = 0.16; // how far the light outside the limb reaches, in Earth radii

const RAD = Math.PI / 180;
const LUT = 4096;
/** From the sine of a latitude to its row: mercator from 0 to 1, and a plain picture's row. */
const mercatorRow = new Float32Array(LUT + 1);
const plainRow = new Float32Array(LUT + 1);
for (let i = 0; i <= LUT; i++) {
  const s = Math.min(0.9999, Math.max(-0.9999, (i / LUT) * 2 - 1));
  mercatorRow[i] = Math.min(1, Math.max(0, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)));
  plainRow[i] = 0.5 - Math.asin(s) / Math.PI;
}

const smooth = (from: number, to: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** The axes of a view: which way right, up and out point on the Earth. */
function axes(lon: number, lat: number) {
  const l = lon * RAD;
  const f = lat * RAD;
  return {
    ex: Math.cos(l),
    ez: -Math.sin(l),
    nx: -Math.sin(l) * Math.sin(f),
    ny: Math.cos(f),
    nz: -Math.cos(l) * Math.sin(f),
    ox: Math.sin(l) * Math.cos(f),
    oy: Math.sin(f),
    oz: Math.cos(l) * Math.cos(f),
  };
}

/** Where places land on the canvas. `z` is above 0 on the side that faces the viewer. */
export function projector(view: View): (lon: number, lat: number) => { x: number; y: number; z: number } {
  const a = axes(view.lon, view.lat);
  return (lon, lat) => {
    const l = lon * RAD;
    const f = lat * RAD;
    const px = Math.sin(l) * Math.cos(f);
    const py = Math.sin(f);
    const pz = Math.cos(l) * Math.cos(f);
    return {
      x: view.cx + (px * a.ex + pz * a.ez) * view.radius,
      y: view.cy - (px * a.nx + py * a.ny + pz * a.nz) * view.radius,
      z: px * a.ox + py * a.oy + pz * a.oz,
    };
  };
}

/** The view that puts a place at `dx`, `dy` radii from the middle of the disc (down is positive). */
export function facing(lon: number, lat: number, dy: number): { lon: number; lat: number } {
  // Turning about the east axis only: the place stays on the middle meridian.
  return { lon, lat: Math.min(88, Math.max(-88, lat + Math.asin(dy) / RAD)) };
}

export interface Pictures {
  day: DayPicture;
  /** Coarse first, sharpest last: the last one that covers a place is used. */
  night: readonly NightWindow[];
}

/**
 * Paint rows `from` to `to` of the picture into `out`. `lights` below 1 turns the city lights down,
 * for a page whose own points have to stand out from them.
 */
export function paintRows(
  out: ImageData,
  view: View,
  pictures: Pictures,
  lights: number,
  from: number,
  to: number,
): void {
  const { width } = out;
  const target = new Uint32Array(out.data.buffer);
  const { cx, cy, radius } = view;
  const a = axes(view.lon, view.lat);
  const { day, night } = pictures;
  const [wide, fine] = [night[0], night.length > 1 ? night[night.length - 1] : null];
  const wideN = 2 ** wide.z;
  const fineN = fine ? 2 ** fine.z : 1;
  const px = 1 / radius;
  const reach = 1 + GLOW * 2.2;

  for (let row = from; row < to; row++) {
    const y = (cy - row - 0.5) * px;
    let at = row * width;
    for (let column = 0; column < width; column++, at++) {
      const x = (column + 0.5 - cx) * px;
      const r2 = x * x + y * y;
      if (r2 >= 1) {
        // Outside: the light of the air, falling off fast, strongest toward the sun.
        const r = Math.sqrt(r2);
        if (r > reach) {
          target[at] = 0;
          continue;
        }
        const toward = (x * SUN_X + y * SUN_Y) / r;
        const lit = smooth(-0.35, 0.95, toward);
        const d = (r - 1) / GLOW;
        const strength = Math.exp(-3.4 * d) * (0.1 + 0.62 * lit) + Math.exp(-26 * d) * (0.1 + 0.8 * lit);
        const alpha = Math.min(1, strength) * smooth(reach, 1.02, r);
        const white = lit * Math.exp(-20 * d);
        target[at] =
          ((alpha * 255) << 24) | ((255 << 16) | ((130 + 105 * white) << 8) | (48 + 170 * white));
        continue;
      }
      const z = Math.sqrt(1 - r2);
      const wx = x * a.ex + y * a.nx + z * a.ox;
      const wy = y * a.ny + z * a.oy;
      const wz = x * a.ez + y * a.nz + z * a.oz;
      const turn = Math.atan2(wx, wz) / (2 * Math.PI) + 0.5;
      const lut = ((wy + 1) * 0.5 * LUT) | 0;
      const share = (wy + 1) * 0.5 * LUT - lut;
      const v = mercatorRow[lut] + (mercatorRow[lut + 1] - mercatorRow[lut]) * share;

      // The night: from the sharp window where it reaches, else from the wide one.
      let picture = wide;
      let u = turn * wideN - wide.x;
      let w = v * wideN - wide.y;
      if (u < 0) u += wideN;
      else if (u >= wideN) u -= wideN;
      if (fine) {
        let fu = turn * fineN - fine.x;
        if (fu < 0) fu += fineN;
        else if (fu >= fineN) fu -= fineN;
        const fv = v * fineN - fine.y;
        if (fu < 4 && fv >= 0 && fv < 4) {
          picture = fine;
          u = fu;
          w = fv;
        }
      }
      let red = 0;
      let green = 0;
      let blue = 0;
      if (u < 4 && w >= 0 && w < 4) {
        const { size, pixels } = picture;
        const sx = Math.max(0, u * 0.25 * size - 0.5);
        const sy = Math.max(0, w * 0.25 * size - 0.5);
        const x0 = sx | 0;
        const y0 = sy | 0;
        const x1 = x0 + 1 < size ? x0 + 1 : x0;
        const y1 = y0 + 1 < size ? y0 + 1 : y0;
        const tx = sx - x0;
        const ty = sy - y0;
        const p00 = pixels[y0 * size + x0];
        const p10 = pixels[y0 * size + x1];
        const p01 = pixels[y1 * size + x0];
        const p11 = pixels[y1 * size + x1];
        const k00 = (1 - tx) * (1 - ty);
        const k10 = tx * (1 - ty);
        const k01 = (1 - tx) * ty;
        const k11 = tx * ty;
        red = (p00 & 255) * k00 + (p10 & 255) * k10 + (p01 & 255) * k01 + (p11 & 255) * k11;
        green =
          ((p00 >> 8) & 255) * k00 + ((p10 >> 8) & 255) * k10 + ((p01 >> 8) & 255) * k01 + ((p11 >> 8) & 255) * k11;
        blue =
          ((p00 >> 16) & 255) * k00 + ((p10 >> 16) & 255) * k10 + ((p01 >> 16) & 255) * k01 + ((p11 >> 16) & 255) * k11;
        if (lights < 1) {
          // Only the lights are warm and bright: the ground stays as it is.
          const over = Math.max(0, red - 34) * (1 - lights);
          red -= over;
          green -= Math.min(green, over * 0.8);
          blue -= Math.min(blue, over * 0.55);
        }
      }

      // The day side and the air, as globe/daylight.ts lights them.
      const sun = x * SUN_X + y * SUN_Y + z * SUN_Z;
      const daylight = smooth(-0.1, 0.42, sun);
      if (daylight > 0.004) {
        const dy = (plainRow[lut] * day.height) | 0;
        const dx = (turn * day.width) | 0;
        const p = day.pixels[Math.min(day.height - 1, dy) * day.width + Math.min(day.width - 1, dx)];
        const bright = (0.55 + 0.75 * Math.max(sun, 0)) * daylight;
        red = red * (1 - daylight) + (p & 255) * bright;
        green = green * (1 - daylight) + ((p >> 8) & 255) * bright;
        blue = blue * (1 - daylight) + ((p >> 16) & 255) * bright;
      }
      const edge = 1 - z;
      const lit = smooth(-0.45, 0.65, sun);
      const air = edge * edge * edge * (0.3 + 0.75 * lit) * (1 - 0.4 * daylight) * 255;
      red += (0.1 + 0.32 * lit) * air;
      green += (0.24 + 0.46 * lit) * air;
      blue += (0.46 + 0.54 * lit) * air;
      // The outermost pixels melt into the light behind them, so no dark line runs round the Earth.
      const rim = (1 - Math.sqrt(r2)) * radius * 0.6;
      if (rim < 1) {
        const glow = smooth(-0.35, 0.95, x * SUN_X + y * SUN_Y);
        const strength = Math.min(1, 0.2 + 1.42 * glow) * (1 - rim);
        red = red * rim + (48 + 170 * glow) * strength;
        green = green * rim + (130 + 105 * glow) * strength;
        blue = blue * rim + 255 * strength;
      }
      target[at] =
        (255 << 24) |
        ((blue > 255 ? 255 : blue) << 16) |
        ((green > 255 ? 255 : green) << 8) |
        (red > 255 ? 255 : red);
    }
  }
}
