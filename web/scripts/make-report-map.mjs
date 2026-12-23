// The land shapes of the site report's locator map (src/report/assets/land.json).
//
//   node scripts/make-report-map.mjs
//
// Source: Natural Earth 1:50m countries, public domain, from the world-atlas package. Only the
// shapes near the places the EU register covers are kept, so the file stays small: Europe with the
// Atlantic islands, and the French overseas departments. Coordinates are rounded to 0.01 degree
// (about 1 km, a tenth of a millimetre on the printed map).

import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

import { feature, mergeArcs } from "topojson-client";

const require = createRequire(import.meta.url);
const atlas = JSON.parse(readFileSync(require.resolve("world-atlas/countries-50m.json"), "utf8"));
const OUT = new URL("../src/report/assets/land.json", import.meta.url);

/** West, south, east, north. A shape is kept when its box touches one of these. */
const REGIONS = [
  [-36, 24, 48, 76], // Europe, the Azores, Madeira and the Canaries
  [-68, -2, -46, 21], // Guadeloupe, Martinique, French Guiana
  [40, -26, 62, -8], // Mayotte, Reunion
];

/** ISO 3166-1 numeric to alpha-2, for the countries in the register. */
const ISO2 = {
  "040": "AT", "056": "BE", "100": "BG", "191": "HR", "196": "CY", "203": "CZ", "208": "DK",
  "233": "EE", "246": "FI", "250": "FR", "276": "DE", "300": "GR", "348": "HU", "352": "IS",
  "372": "IE", "380": "IT", "428": "LV", "440": "LT", "442": "LU", "470": "MT", "528": "NL",
  "578": "NO", "616": "PL", "620": "PT", "642": "RO", "688": "RS", "703": "SK", "705": "SI",
  "724": "ES", "752": "SE", "756": "CH", "826": "GB",
};

/**
 * Natural Earth files Crimea under Russia, as a shape of its own. The map shows it as part of
 * Ukraine, the position of the UN General Assembly (resolution 68/262).
 */
function crimeaToUkraine() {
  const { geometries } = atlas.objects.countries;
  const russia = geometries.find((g) => g.id === "643");
  const ukraine = geometries.find((g) => g.id === "804");
  const inCrimea = ([x, y]) => x > 32 && x < 37 && y > 44 && y < 46.5;
  const i = russia.arcs.findIndex((arcs) =>
    feature(atlas, { type: "Polygon", arcs }).geometry.coordinates[0].every(inCrimea),
  );
  if (i < 0) throw new Error("no Crimea shape under Russia, check the atlas");
  const crimea = { type: "Polygon", arcs: russia.arcs[i] };
  russia.arcs.splice(i, 1);
  Object.assign(ukraine, mergeArcs(atlas, [ukraine, crimea]));
}
crimeaToUkraine();

const round = (v) => Math.round(v * 100);

function touches(ring) {
  let [w, s, e, n] = [180, 90, -180, -90];
  for (const [x, y] of ring) {
    w = Math.min(w, x);
    e = Math.max(e, x);
    s = Math.min(s, y);
    n = Math.max(n, y);
  }
  return REGIONS.some(([W, S, E, N]) => w <= E && e >= W && s <= N && n >= S);
}

/** Whole numbers of 0.01 degree: the first point, then the step to each next one. */
function pack(ring) {
  const out = [];
  let [px, py] = [0, 0];
  for (const [lon, lat] of ring) {
    const [x, y] = [round(lon), round(lat)];
    if (out.length > 0 && x === px && y === py) continue;
    out.push(x - px, y - py);
    [px, py] = [x, y];
  }
  return out;
}

const shapes = [];
for (const f of feature(atlas, atlas.objects.countries).features) {
  const polygons = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  const kept = polygons.filter((p) => touches(p[0])).map((p) => p.map(pack));
  if (kept.length > 0) shapes.push([ISO2[f.id] ?? "", kept]);
}
const missing = Object.values(ISO2).filter((c) => !shapes.some(([iso]) => iso === c));
if (missing.length > 0) throw new Error(`no shape for ${missing}`);

const text = JSON.stringify(shapes);
writeFileSync(OUT, `${text}\n`);
console.log(`${shapes.length} countries, ${(text.length / 1000).toFixed(0)} KB`);
