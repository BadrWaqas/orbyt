import { jsPDF } from "jspdf";

import { formatTonnes } from "../data/format";
import land from "./assets/land.json";
import { drawMap, MAP_RADIUS_KM, type Land } from "./map";
import type { ReportedGas, ReportModel, SatellitePoint } from "./model";
import { Typesetter, type Colour, type FontName, type Style } from "./text";

// The page itself: one sheet of A4, white, for paper. The site's two voices carry over (PLAN.md
// 9.1). What was reported is set in the serif. What the satellite measured is set in the wide sans
// and marked in amber. Each gas is one band: the numbers on the left, the years on the right, and
// both charts share one time axis so a year can be read straight down the page.
//
// It is a data sheet and must not pass for a certificate: no frame, seal, stamp or signature line,
// and the foot says who made it and what it is not.

const PAGE = { w: 210, h: 297 };
const LEFT = 18;
const RIGHT = PAGE.w - 18;
const CHART_LEFT = 90;
const COLUMN = 62; // the width of the numbers

const INK: Colour = [20, 24, 29];
const INK_2: Colour = [74, 83, 94];
const INK_3: Colour = [101, 110, 121];
const RULE: Colour = [213, 217, 222];
const REPORTED: Colour = [148, 156, 166];
const REPORTED_LATEST: Colour = [44, 51, 60];
const AMBER: Colour = [201, 133, 0]; // --hue-no2-mark, for marks
const AMBER_INK: Colour = [135, 86, 0]; // the same hue, dark enough for text on white
const WHITE: Colour = [255, 255, 255];

const style = (font: FontName, size: number, colour: Colour, leading?: number): Style => ({
  font,
  size,
  colour,
  leading,
});
const HEADING = style("wide", 9.5, INK);
const LABEL = style("instrument", 8, INK_2);
const BODY = style("instrument", 8, INK_2, 1.4);
const LEAD = style("instrument", 9.5, INK, 1.42);
const RECORD = style("record", 8.5, INK_2, 1.35);
const AXIS = style("instrument", 6.8, INK_3);

/** The largest step from 1, 2, 2.5 and 5 (times a power of ten) that gives this many intervals. */
function niceStep(max: number, intervals: number): number {
  const raw = max / intervals;
  const power = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / power;
  return (fraction >= 5 ? 5 : fraction >= 2.5 ? 2.5 : fraction >= 2 ? 2 : 1) * power;
}

/** Axis numbers. Large ones are in millions, so CO2 does not need nine digits. */
function axisUnit(top: number): { divide: number; name: string } {
  return top >= 2e6 ? { divide: 1e6, name: "million tonnes a year" } : { divide: 1, name: "tonnes a year" };
}
const axisNumber = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });

class Page {
  constructor(
    readonly doc: jsPDF,
    readonly t: Typesetter,
  ) {}

  rule(y: number) {
    this.doc.setDrawColor(...RULE);
    this.doc.setLineWidth(0.2);
    this.doc.line(LEFT, y, RIGHT, y);
  }

  /** Annual columns from zero, one for each year that has a value, and the estimates on top. */
  chart(gas: ReportedGas, satellite: SatellitePoint[], model: ReportModel, top: number, bottom: number) {
    const { doc, t } = this;
    const max = Math.max(...gas.series.map(([, v]) => v), ...satellite.map((s) => s.hi), 0);
    if (max <= 0) return;
    const step = niceStep(max, bottom - top > 36 ? 3 : 2);
    const peak = Math.ceil(max / step - 1e-9) * step;
    const unit = axisUnit(peak);
    const plotTop = top + 8;
    const plotLeft = CHART_LEFT + 13;
    const slot = (RIGHT - plotLeft) / (model.lastYear - model.firstYear + 1);
    const x = (year: number) => plotLeft + (year - model.firstYear + 0.5) * slot;
    const y = (value: number) => bottom - (value / peak) * (bottom - plotTop);

    // The key: what the marks are, in the unit of the axis.
    const keyY = top + 2.6;
    let at = CHART_LEFT;
    doc.setFillColor(...REPORTED_LATEST);
    doc.rect(at, keyY - 2, 2, 2, "F");
    at += 3.2;
    const reported = `Reported, ${unit.name}`;
    t.line(reported, at, keyY, LABEL);
    if (satellite.length > 0) {
      at += t.width(reported, LABEL) + 6;
      doc.setDrawColor(...AMBER);
      doc.setLineWidth(0.5);
      doc.line(at, keyY - 2.6, at, keyY + 0.6);
      doc.setFillColor(...AMBER);
      doc.circle(at, keyY - 1, 1, "F");
      t.line("Satellite estimate and 95% interval", at + 2.4, keyY, LABEL);
    }

    for (let value = 0; value <= peak * 1.0001; value += step) {
      doc.setDrawColor(...(value === 0 ? INK_3 : RULE));
      doc.setLineWidth(value === 0 ? 0.25 : 0.15);
      doc.line(plotLeft, y(value), RIGHT, y(value));
      t.line(axisNumber.format(value / unit.divide), plotLeft - 1.8, y(value) + 0.85, AXIS, "right");
    }

    const values = new Map(gas.series);
    const latestYear = gas.latest?.year;
    for (let year = model.firstYear; year <= model.lastYear; year += 1) {
      const value = values.get(year);
      if (value === undefined) {
        // An empty year gets a hollow dot on the line, so it cannot be read as a zero.
        doc.setDrawColor(...INK_3);
        doc.setFillColor(...WHITE);
        doc.setLineWidth(0.2);
        doc.circle(x(year), bottom, 0.55, "FD");
      } else {
        doc.setFillColor(...(year === latestYear ? REPORTED_LATEST : REPORTED));
        const height = Math.max(bottom - y(value), 0.25);
        const w = slot * 0.62;
        doc.rect(x(year) - w / 2, bottom - height, w, height, "F");
      }
      if (year === model.firstYear || year === model.lastYear || year % 5 === 0) {
        t.line(String(year), x(year), bottom + 4, AXIS, "center");
      }
    }

    for (const s of satellite) {
      const sx = x(s.year);
      // White underneath lifts the mark off the column.
      for (const [colour, extra] of [[WHITE, 0.55], [AMBER, 0]] as const) {
        doc.setDrawColor(...colour);
        doc.setLineWidth(0.6 + extra * 1.6);
        doc.line(sx, y(s.lo), sx, y(s.hi));
        doc.setFillColor(...colour);
        doc.circle(sx, y(s.value), 1.15 + extra, "F");
      }
    }
  }

  emptyYearsNote(gas: ReportedGas, model: ReportModel): string | null {
    const missing = model.lastYear - model.firstYear + 1 - gas.series.length;
    return missing > 0 ? "Hollow dots: no value in the register for that year. That is not a zero." : null;
  }

  verdictMark(verdict: string, x: number, y: number) {
    // The icons of VerdictBlock: arrow up, arrow down, equals, question mark.
    const { doc } = this;
    doc.setDrawColor(...INK);
    doc.setLineWidth(0.4);
    doc.setLineCap("round");
    if (verdict === "consistent") {
      doc.line(x, y - 1.9, x + 2.6, y - 1.9);
      doc.line(x, y - 0.7, x + 2.6, y - 0.7);
    } else if (verdict === "higher" || verdict === "lower") {
      const [tip, tail, back] = verdict === "higher" ? [y - 2.7, y, 1.2] : [y, y - 2.7, -1.2];
      doc.line(x + 1.3, tip, x + 1.3, tail);
      doc.line(x + 1.3, tip, x + 0.1, tip + back);
      doc.line(x + 1.3, tip, x + 2.5, tip + back);
    }
    doc.setLineCap("butt");
  }

  number(value: string, top: number, font: "record" | "wide", colour: Colour): number {
    const big = this.t.fit(value, style(font, font === "wide" ? 21 : 25, colour, 1.05), COLUMN, 1, 12);
    return this.t.block(value, LEFT, top, COLUMN, big);
  }
}

function header(p: Page, m: ReportModel): number {
  const { doc, t } = p;
  t.line("Orbyt Earth", LEFT, 17, style("wide", 11, INK));
  t.line(`Site report, made on ${m.generated}`, RIGHT, 17, LABEL, "right");

  const radius = 23;
  const cx = RIGHT - radius;
  const cy = 24 + radius;
  const textWidth = m.position ? cx - radius - 10 - LEFT : RIGHT - LEFT;
  if (m.position) {
    drawMap(doc, land as Land, { ...m.position, country: m.country }, cx, cy, radius, {
      sea: [250, 251, 252],
      land: [230, 232, 235],
      home: [199, 204, 212],
      border: WHITE,
      rim: REPORTED,
      site: AMBER_INK,
    });
    t.line(`${(2 * MAP_RADIUS_KM).toLocaleString("en-GB")} km across`, cx, cy + radius + 4, AXIS, "center");
  }

  const title = t.fit(m.title, style("record", 23, INK, 1.12), textWidth, 3, 13);
  let y = t.block(m.title, LEFT, 27, textWidth, title) + 2.5;
  if (m.registerName) y = t.block(`In the register: ${m.registerName}`, LEFT, y, textWidth, RECORD) + 1;
  y = t.block(m.place, LEFT, y, textWidth, style("record", 11, INK, 1.3)) + 1;
  y = t.block(m.sector, LEFT, y, textWidth, LABEL);
  if (m.position) {
    const { lat, lon } = m.position;
    const position = `${Math.abs(lat).toFixed(3)}° ${lat < 0 ? "S" : "N"}, ${Math.abs(lon).toFixed(3)}° ${lon < 0 ? "W" : "E"}`;
    y = t.block(position, LEFT, y, textWidth, LABEL);
  } else {
    y = t.block("The register gives no location for this site.", LEFT, y, textWidth, LABEL);
  }
  t.block(`Register ID ${m.registerId}`, LEFT, y, textWidth, LABEL);
  return m.position ? cy + radius + 7.5 : Math.max(y + 10, 60);
}

function reportedColumn(p: Page, gas: ReportedGas, name: string, top: number): number {
  const { t } = p;
  if (!gas.latest) {
    const y = t.block("Reported", LEFT, top, COLUMN, LABEL) + 0.5;
    const bottom = t.block("No value", LEFT, y, COLUMN, style("record", 15, INK_2, 1.15));
    return t.block(`The register has no ${name} value for this site. That does not mean zero.`, LEFT, bottom + 0.5, COLUMN, RECORD);
  }
  const { year, tonnes } = gas.latest;
  let y = t.block(`Reported for ${year}`, LEFT, top, COLUMN, LABEL) + 0.3;
  y = p.number(tonnes > 0 && tonnes < 1 ? "under 1 t" : `${formatTonnes(tonnes)} t`, y, "record", INK) + 1;
  for (const note of gas.notes) y = t.block(note, LEFT, y, COLUMN, RECORD);
  return y;
}

function satelliteColumn(p: Page, m: ReportModel, top: number): number {
  const { t } = p;
  const s = m.satellite;
  let y = t.block(s.kind === "estimate" ? `Satellite estimate for ${s.year}` : "Satellite estimate", LEFT, top, COLUMN, LABEL) + 0.5;
  if (s.kind === "none") {
    y = t.block(s.verdictLabel ?? "None for this site", LEFT, y, COLUMN, style("wide", 11.5, INK, 1.25)) + 0.6;
    return t.block(s.reason, LEFT, y, COLUMN, BODY);
  }
  y = p.number(`${formatTonnes(s.value)} t`, y, "wide", AMBER_INK) + 0.8;
  y = t.block(s.interval, LEFT, y, COLUMN, style("instrument", 9, INK));
  y = t.block(s.basis, LEFT, y, COLUMN, BODY) + 1.6;
  if (s.verdictLabel && s.verdict) {
    p.verdictMark(s.verdict, LEFT, y + 3.4);
    y = t.block(s.verdictLabel, LEFT + 4.2, y, COLUMN - 4.2, style("wide", 10, INK, 1.35)) + 0.4;
  }
  if (s.ratio) y = t.block(s.ratio, LEFT, y, COLUMN, BODY);
  if (s.grade) y = t.block(s.grade, LEFT, y, COLUMN, BODY);
  return y;
}

function band(p: Page, m: ReportModel, gas: ReportedGas, top: number, minHeight: number, stretch: number, column: (y: number) => number, heading: string, satellite: SatellitePoint[]): number {
  p.rule(top);
  p.t.line(heading, LEFT, top + 6.2, HEADING);
  const contentTop = top + 9.5;
  const end = column(contentTop);
  const bottom = Math.max(end, top + minHeight) + stretch;
  if (gas.series.length > 0) {
    const note = p.emptyYearsNote(gas, m);
    // The plot keeps one height, so a tall column of notes does not stretch the marks.
    const axis = Math.min(bottom - (note ? 9 : 5), contentTop + 64);
    p.chart(gas, satellite, m, top + 3.6, axis);
    if (note) p.t.line(note, CHART_LEFT + 13, axis + 8, AXIS);
  }
  return bottom + 4;
}

function bulletless(p: Page, heading: string, items: string[], x: number, top: number, width: number): number {
  let y = p.t.block(heading, x, top, width, HEADING) + 0.8;
  for (const item of items) y = p.t.block(item, x, y, width, BODY) + 1;
  return y;
}

export interface DrawnReport {
  blob: Blob;
  /** Where the content ends and where the foot starts, in mm. Tests check that they never meet. */
  contentEnd: number;
  footTop: number;
  /** Characters that could not be set. */
  missing: string[];
}

/** Room the layout leaves above the foot before it lets the charts grow, and how much they may. */
const AIR = 7;
const MAX_STRETCH = 13;

/**
 * Lays the page out twice. The first pass finds how much room is left over, and the second gives
 * it to the two chart bands, so a site with little to say still fills its page.
 */
export async function drawReport(m: ReportModel): Promise<DrawnReport> {
  const first = await layOut(m, 0);
  const spare = (first.footTop - first.contentEnd - AIR) / 2;
  return spare > 1 ? layOut(m, Math.min(spare, MAX_STRETCH)) : first;
}

async function layOut(m: ReportModel, stretch: number): Promise<DrawnReport> {
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true, putOnlyUsedFonts: true });
  doc.setLanguage("en-GB");
  doc.setProperties({ title: `Orbyt Earth site report: ${m.title}`, creator: "Orbyt Earth", subject: m.standing });
  const t = await Typesetter.create(doc);
  const p = new Page(doc, t);

  let y = header(p, m);
  y = band(p, m, m.nox, y, 44, stretch, (top) => {
    const end = reportedColumn(p, m.nox, "NO{x}", top);
    return satelliteColumn(p, m, end + 3);
  }, "Nitrogen oxides (NO{x}) to air", m.satellitePoints);
  y = band(p, m, m.co2, y, 38, stretch, (top) => reportedColumn(p, m.co2, "CO{2}", top), m.co2.label, []);

  p.rule(y);
  y = t.block("What this means", LEFT, y + 3, 170, HEADING) + 0.8;
  y = t.block(m.meaning, LEFT, y, RIGHT - LEFT, LEAD) + 3.5;

  const half = (RIGHT - LEFT - 10) / 2;
  const measuredEnd = bulletless(p, "How it was measured", m.measured, LEFT, y, half);
  const limitsEnd = bulletless(p, "Limits", m.limits, LEFT + half + 10, y, half);
  const contentEnd = Math.max(measuredEnd, limitsEnd);

  // The foot is set from the bottom up, so it sits in the same place on every report.
  const small = style("instrument", 6.8, INK_2, 1.38);
  const wide = RIGHT - LEFT;
  const foot = [m.sources.map((s) => `${s}.`).join(" "), `${m.version}.`];
  const footLines = foot.flatMap((s) => t.wrap(s, small, wide));
  const standing = `${m.standing} This is not an official document and no authority issued it.`;
  const standingStyle = style("instrument", 8, INK, 1.4);
  const standingLines = t.wrap(standing, standingStyle, wide);
  const footHeight =
    2.5 + footLines.length * t.lineHeight(small) + 1.2 + t.lineHeight(LABEL) + 1 + standingLines.length * t.lineHeight(standingStyle);
  const footTop = PAGE.h - 11 - footHeight;
  p.rule(footTop);
  let fy = footTop + 2.5;
  for (const line of foot) fy = t.block(line, LEFT, fy, wide, small);
  fy += 1.2;
  const linkTop = fy;
  fy = t.block(`Live page: ${m.link.replace("https://", "")}`, LEFT, fy, wide, style("instrument", 8, AMBER_INK));
  doc.link(LEFT, linkTop, wide, fy - linkTop, { url: m.link });
  t.block(standing, LEFT, fy + 1, wide, standingStyle);

  return { blob: doc.output("blob"), contentEnd, footTop, missing: [...t.missing] };
}
