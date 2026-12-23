import type { jsPDF } from "jspdf";

import type { Colour } from "./text";

// The locator map: the land around the site as seen from straight above it, inside a disc. The
// projection is azimuthal equidistant and centred on the site, so distances from the site are true
// in every direction and the disc's edge is one distance all round. Shapes are Natural Earth
// (public domain), cut by scripts/make-report-map.mjs.

const EARTH_R_KM = 6371.0088;
const RAD = Math.PI / 180;

/** Distance from the site to the edge of the disc. */
export const MAP_RADIUS_KM = 500;
/** The area a satellite estimate covers. */
const FOOTPRINT_KM = 20;

type Ring = [number, number][];
export type Land = [iso2: string, polygons: number[][][]][];

/** Degrees to kilometres east and north of the centre. */
export function project(lat: number, lon: number, lat0: number, lon0: number): [number, number] {
  const [p, p0, dl] = [lat * RAD, lat0 * RAD, (lon - lon0) * RAD];
  const cosC = Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(dl);
  const c = Math.acos(Math.min(1, Math.max(-1, cosC)));
  const k = c < 1e-9 ? EARTH_R_KM : (EARTH_R_KM * c) / Math.sin(c);
  return [
    k * Math.cos(p) * Math.sin(dl),
    k * (Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(dl)),
  ];
}

/** Cuts a ring to the square from -half to half (Sutherland and Hodgman). */
export function clipToSquare(ring: Ring, half: number): Ring {
  let out = ring;
  for (const [axis, sign] of [[0, 1], [0, -1], [1, 1], [1, -1]] as const) {
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i += 1) {
      const a = input[(i + input.length - 1) % input.length];
      const b = input[i];
      const [da, db] = [half - sign * a[axis], half - sign * b[axis]];
      if (da >= 0 !== db >= 0) {
        const t = da / (da - db);
        out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      }
      if (db >= 0) out.push(b);
    }
  }
  return out;
}

function unpack(packed: number[]): Ring {
  const ring: Ring = [];
  let [x, y] = [0, 0];
  for (let i = 0; i < packed.length; i += 2) {
    x += packed[i];
    y += packed[i + 1];
    ring.push([x / 100, y / 100]);
  }
  return ring;
}

interface MapStyle {
  sea: Colour;
  land: Colour;
  home: Colour;
  border: Colour;
  rim: Colour;
  site: Colour;
}

export function drawMap(
  doc: jsPDF,
  land: Land,
  site: { lat: number; lon: number; country: string },
  cx: number,
  cy: number,
  radius: number,
  style: MapStyle,
) {
  const scale = radius / MAP_RADIUS_KM;
  doc.saveGraphicsState();
  doc.circle(cx, cy, radius, null);
  doc.clip();
  doc.discardPath();
  doc.setFillColor(...style.sea);
  doc.rect(cx - radius, cy - radius, 2 * radius, 2 * radius, "F");
  doc.setDrawColor(...style.border);
  doc.setLineWidth(0.18);
  doc.setLineJoin("round");
  // The site's own country goes last, so its outline is whole.
  const ordered = [...land].sort(([a], [b]) => Number(a === site.country) - Number(b === site.country));
  for (const [iso, polygons] of ordered) {
    doc.setFillColor(...(iso === site.country ? style.home : style.land));
    for (const polygon of polygons) {
      const path: { op: string; c: number[] }[] = [];
      for (const packed of polygon) {
        const ring = unpack(packed).map(([lon, lat]) => project(lat, lon, site.lat, site.lon));
        const cut = clipToSquare(ring, MAP_RADIUS_KM * 1.05);
        if (cut.length < 3) continue;
        cut.forEach(([x, y], i) => {
          path.push({ op: i === 0 ? "m" : "l", c: [cx + x * scale, cy - y * scale] });
        });
        path.push({ op: "h", c: [] });
      }
      if (path.length === 0) continue;
      doc.path(path);
      doc.fillStrokeEvenOdd();
    }
  }
  doc.restoreGraphicsState();

  doc.setDrawColor(...style.rim);
  doc.setLineWidth(0.25);
  doc.circle(cx, cy, radius, "S");
  // The 20 km ring at its true size, and a dot so the site is findable on paper.
  doc.setDrawColor(...style.site);
  doc.setLineWidth(0.35);
  doc.circle(cx, cy, Math.max(FOOTPRINT_KM * scale, 1.6), "S");
  doc.setFillColor(...style.site);
  doc.circle(cx, cy, 0.65, "F");
}
