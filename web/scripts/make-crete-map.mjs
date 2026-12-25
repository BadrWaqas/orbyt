// The coastlines of the Crete story's two maps (src/crete/land.json).
//
//   node scripts/make-crete-map.mjs
//
// Source: Natural Earth 1:10m land, public domain, from the world-atlas package. Only the shapes
// between Attica and Crete are kept. Coordinates are rounded to 0.001 degree (about 100 m) around
// Crete, which one of the maps shows close up, and to 0.01 degree elsewhere.

import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

import { feature } from "topojson-client";

const require = createRequire(import.meta.url);
const atlas = JSON.parse(readFileSync(require.resolve("world-atlas/land-10m.json"), "utf8"));
const OUT = new URL("../src/crete/land.json", import.meta.url);

/** West, south, east, north: wider than either map, so no cut edge shows at any window size. */
const [W, S, E, N] = [16.5, 33.2, 32.5, 40];

/** Cut a ring to one side of a line (Sutherland and Hodgman). */
function cut(ring, axis, limit, keepAbove) {
  const inside = (p) => (keepAbove ? p[axis] >= limit : p[axis] <= limit);
  const out = [];
  ring.forEach((p, i) => {
    const q = ring[(i + ring.length - 1) % ring.length];
    if (inside(p) !== inside(q)) {
      const t = (limit - q[axis]) / (p[axis] - q[axis]);
      const crossing = [q[0] + t * (p[0] - q[0]), q[1] + t * (p[1] - q[1])];
      crossing[axis] = limit;
      out.push(crossing);
    }
    if (inside(p)) out.push(p);
  });
  return out;
}

const nearCrete = ([lon, lat]) => lat < 35.8 && lon > 23 && lon < 27.4;
const round = (p) => {
  const steps = nearCrete(p) ? 1000 : 100;
  return p.map((v) => Math.round(v * steps) / steps);
};
const rings = [];
for (const f of feature(atlas, atlas.objects.land).features) {
  const polygons = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const [outer] of polygons) {
    let ring = cut(cut(cut(cut(outer, 0, W, true), 0, E, false), 1, S, true), 1, N, false);
    ring = ring.map(round);
    ring = ring.filter((p, i) => i === 0 || p[0] !== ring[i - 1][0] || p[1] !== ring[i - 1][1]);
    if (ring.length > 3) rings.push(ring);
  }
}
if (rings.length === 0) throw new Error("no land in the box, check the atlas");
const text = JSON.stringify(rings);
writeFileSync(OUT, `${text}\n`);
console.log(`${rings.length} shapes, ${(text.length / 1000).toFixed(0)} KB`);
