// The map on a drawn share card: land and countries seen from straight above one place, cut to a
// box. The shapes are the site report's (src/report/assets/land.json, Natural Earth, made by
// make-report-map.mjs), so Crimea is drawn the same way there and here.

import { readFileSync } from "node:fs";

import { MAP } from "./ink.mjs";

const packed = JSON.parse(readFileSync(new URL("../../src/report/assets/land.json", import.meta.url), "utf8"));
const RAD = Math.PI / 180;
const EARTH_R_KM = 6371.0088;

function unpack(ring) {
  const out = [];
  let [x, y] = [0, 0];
  for (let i = 0; i < ring.length; i += 2) {
    x += ring[i];
    y += ring[i + 1];
    out.push([x / 100, y / 100]);
  }
  return out;
}
const LAND = packed.map(([iso2, polygons]) => ({ iso2, polygons: polygons.map((rings) => rings.map(unpack)) }));
for (const { polygons } of LAND) {
  for (const rings of polygons) {
    const [lons, lats] = [0, 1].map((i) => rings[0].map((p) => p[i]));
    rings.box = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
  }
}

/** Kilometres east and north of the centre, true distances from it (azimuthal equidistant). */
function project(lat, lon, lat0, lon0) {
  const [p, p0, dl] = [lat * RAD, lat0 * RAD, (lon - lon0) * RAD];
  const cosC = Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(dl);
  const c = Math.acos(Math.min(1, Math.max(-1, cosC)));
  const k = c < 1e-9 ? EARTH_R_KM : (EARTH_R_KM * c) / Math.sin(c);
  return [
    k * Math.cos(p) * Math.sin(dl),
    k * (Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(dl)),
  ];
}

/** The centre and scale that show a set of places as large as the box allows, with a margin. */
export function fit(places, [x0, y0, x1, y1], { margin = 30, most = 0.36 } = {}) {
  const [halfW, halfH] = [(x1 - x0) / 2 - margin, (y1 - y0) / 2 - margin];
  const lats = places.map((p) => p.lat);
  const lons = places.map((p) => p.lon);
  const [south, north, west, east] = [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)];
  const STEPS = 24;
  let best = null;
  for (let lat = south; lat <= north; lat += (north - south) / STEPS || 1) {
    for (let lon = west; lon <= east; lon += (east - west) / STEPS || 1) {
      let pxPerKm = most;
      for (const p of places) {
        const [e, n] = project(p.lat, p.lon, lat, lon);
        pxPerKm = Math.min(pxPerKm, halfW / Math.abs(e), halfH / Math.abs(n));
      }
      if (!best || pxPerKm > best.pxPerKm) best = { lat, lon, pxPerKm };
    }
  }
  return best;
}

/** Cuts a ring to a box (Sutherland and Hodgman), so no path runs far outside the picture. */
function clip(ring, [x0, y0, x1, y1]) {
  let out = ring;
  for (const inside of [(p) => p[0] - x0, (p) => x1 - p[0], (p) => p[1] - y0, (p) => y1 - p[1]]) {
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i += 1) {
      const a = input[(i + input.length - 1) % input.length];
      const b = input[i];
      const [da, db] = [inside(a), inside(b)];
      if (da >= 0 !== db >= 0) {
        const t = da / (da - db);
        out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      }
      if (db >= 0) out.push(b);
    }
  }
  return out;
}

/**
 * @param {{ lat: number, lon: number, home?: string, box: number[], pxPerKm: number }} options
 *   box is left, top, right, bottom in card pixels. The centre of it is the place.
 * @returns {{ svg: string, at: (lat: number, lon: number) => [number, number] }}
 */
export function map({ lat, lon, home, box, pxPerKm }) {
  const [x0, y0, x1, y1] = box;
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const at = (la, lo) => {
    const [e, n] = project(la, lo, lat, lon);
    return [cx + e * pxPerKm, cy - n * pxPerKm];
  };
  const wide = [x0 - 4, y0 - 4, x1 + 4, y1 + 4]; // so that the cut edges are out of sight
  // Shapes that cannot reach the box are skipped before the projection, which is the slow part.
  const reach = Math.hypot(x1 - x0, y1 - y0) / 2 / pxPerKm / 111 + 1; // degrees of latitude
  const reachLon = reach / Math.cos(Math.min(Math.abs(lat) + reach, 85) * RAD);
  const near = ([w, s, e, n]) => w < lon + reachLon && e > lon - reachLon && s < lat + reach && n > lat - reach;
  const paths = { land: "", home: "" };
  for (const { iso2, polygons } of LAND) {
    for (const rings of polygons.filter((p) => near(p.box))) {
      for (const ring of rings) {
        const cut = clip(ring.map(([lo, la]) => at(la, lo)), wide);
        if (cut.length < 3) continue;
        let d = "";
        let last = null;
        for (const [x, y] of cut) {
          if (last && Math.abs(x - last[0]) + Math.abs(y - last[1]) < 1) continue;
          d += `${last ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
          last = [x, y];
        }
        paths[iso2 === home && home ? "home" : "land"] += `${d}Z`;
      }
    }
  }
  const shape = (d, fill) => (d ? `<path d="${d}" fill="${fill}" fill-rule="evenodd" stroke="${MAP.border}" stroke-width="1"/>` : "");
  const svg =
    `<svg x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}">` +
    `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="${MAP.sea}"/>` +
    `${shape(paths.land, MAP.land)}${shape(paths.home, MAP.home)}</svg>`;
  return { svg, at };
}
