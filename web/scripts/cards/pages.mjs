// The share cards of /check, /near, /validation, /leaderboard (Results) and
// the Crete story (docs/share-cards.md). Every
// number and dot on them is read from the published data when the site is built, through the same
// functions the pages use, so a card cannot fall behind its page.

import { VERDICT } from "../share-words.mjs";
import { formatTonnes } from "../../src/data/format.ts";
import { leaderboardRows } from "../../src/data/leaderboard.ts";
import { creteFacts, lastMonth } from "../../src/crete/facts.ts";
import { sitesNear } from "../../src/near/nearby.ts";
import { INK, MAP } from "./ink.mjs";
import { fit, map } from "./map.mjs";
import { brand, heading, LEFT, svgCard } from "./site.mjs";
import { block, line, widthOf, wrap } from "./text.mjs";

/** The mainland and the nearer islands. The picture says that some sites lie outside it. */
const inEurope = (s) => s.lat !== null && s.lat > 34 && s.lon !== null && s.lon > -11 && s.lon < 40;
const ART = [650, 0, 1200, 630];
const COLUMN = 540;

const body = (y, text) => block(LEFT, y, wrap(text, "sans", 25, COLUMN), 35, { size: 25, fill: INK.text2 });
const foot = (text) => {
  const lines = wrap(text, "sans", 18, COLUMN);
  return block(LEFT, 590 - (lines.length - 1) * 24, lines, 24, { size: 18, fill: INK.text3 });
};
const dot = ([x, y], r, fill) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${fill}"/>`;
/** Where the sites fall on the map, without those the register gives no place for or that are off it.
 *  The renderer stops the build on a shape that lies far outside the picture. */
const onMap = (m, sites) =>
  sites
    .filter((s) => s.lat !== null && s.lon !== null)
    .map((s) => ({ site: s, at: m.at(s.lat, s.lon) }))
    .filter(({ at: [x, y] }) => x > ART[0] + 6 && x < ART[2] - 6 && y > 6 && y < ART[3] - 6);

/** Large numbers with a line of text beside each, one under the other. */
function counts(y, rows) {
  const width = Math.max(...rows.map(([n]) => widthOf(String(n), "wide", 50)));
  return rows
    .map(
      ([n, label, fill], i) =>
        line(LEFT + width, y + i * 62, String(n), { font: "wide", size: 50, fill, anchor: "end" }) +
        line(LEFT + width + 20, y + i * 62 - 4, label, { size: 25, fill: INK.text }),
    )
    .join("");
}

function check(register) {
  const n = formatTonnes(register.sites.length);
  const countries = new Set(register.sites.map((s) => s.country)).size;
  const m = map({ ...fit(register.sites.filter(inEurope), ART, { margin: 14 }), box: ART });
  const dots = onMap(m, register.sites).map(({ at }) => dot(at, 2, INK.ledger)).join("");
  const text = "See what a site reported to the EU register, year by year, and whether a satellite could check it.";
  return {
    svg: svgCard(
      m.svg +
        dots +
        brand("Pollution Hunter") +
        heading("Check a company", 150, COLUMN).svg +
        body(248, text) +
        counts(430, [[n, `sites in ${countries} countries`, INK.ledger]]) +
        foot(`${register.source}. Each dot is a site. Some overseas and island sites are off the map.`),
    ),
    description: `${text} ${n} sites that reported NOx or CO2.`,
    alt: `Check a company: ${n} sites in ${countries} countries in the EU register, as dots on a map of Europe.`,
  };
}

/** The page's own first example. The card never holds a place someone looked up. */
const TOWN = { name: "Rotterdam", country: "NL" };
const RADIUS_KM = 50;
function near(register, towns) {
  const names = towns.names.split("\n");
  let [i, first] = [-1, 0];
  for (const [country, , count] of towns.regions) {
    const at = names.indexOf(TOWN.name, first);
    if (country === TOWN.country && at >= 0 && at < first + count) i = at;
    first += count;
  }
  if (i < 0) throw new Error(`${TOWN.name} is not in towns.json`);
  // Thousandths of a degree.
  const origin = { lat: towns.lat[i] / 1000, lon: towns.lon[i] / 1000 };
  const found = sitesNear(register.sites, origin, RADIUS_KM, "nox").current;
  const inside = new Set(found.map((s) => s.site.id));
  const pxPerKm = 4.6;
  const m = map({ ...origin, box: ART, pxPerKm });
  const reporting = onMap(m, register.sites.filter((s) => s.nox_t !== null));
  // The sites in the circle are drawn last, over the others.
  const dots = [false, true]
    .flatMap((lit) => reporting.filter(({ site }) => inside.has(site.id) === lit))
    .map(({ site, at }) => (inside.has(site.id) ? dot(at, 5.5, INK.ledger) : dot(at, 4, INK.text3)))
    .join("");
  const [cx, cy] = m.at(origin.lat, origin.lon);
  const text = "Type a town in Europe to see the industrial sites around it that reported the most NOx or CO2.";
  const example = `Example: ${found.length} sites within ${RADIUS_KM} km of ${TOWN.name} have a NOx figure for the latest year.`;
  return {
    svg: svgCard(
      m.svg +
        `<circle cx="${cx}" cy="${cy}" r="${RADIUS_KM * pxPerKm}" fill="none" stroke="${INK.text}" stroke-width="2"/>${dots}` +
        `<path d="M${cx - 9} ${cy}H${cx + 9}M${cx} ${cy - 9}V${cy + 9}" stroke="${INK.text}" stroke-width="2.5"/>` +
        brand("Pollution Hunter") +
        heading("What's near me", 150, COLUMN).svg +
        body(248, text) +
        body(420, example) +
        foot(`${register.source}. Reported figures, not measurements by Orbyt.`),
    ),
    description: `${text} Reported figures from the EU register, each with its year.`,
    alt: `What's near me. ${example}`,
  };
}

function validation(data) {
  const passed = data.estimates.filter((e) => e.passed && e.estimate_t !== null && e.lo && e.hi && e.monitors_t);
  const [min, max] = [1000, 40000];
  const [x0, y0, x1, y1] = [750, 70, 1150, 530];
  const share = (v) => Math.log(v / min) / Math.log(max / min);
  const x = (v) => x0 + share(v) * (x1 - x0);
  const y = (v) => y1 - share(v) * (y1 - y0);
  for (const e of passed) for (const v of [e.lo, e.hi, e.monitors_t]) if (v < min || v > max) throw new Error(`${e.name} is off the chart`);
  const small = { size: 17, fill: INK.text2 };
  const grid = [1000, 3000, 10000, 30000]
    .map(
      (t) =>
        `<path d="M${x0} ${y(t).toFixed(1)}H${x1}M${x(t).toFixed(1)} ${y0}V${y1}" stroke="${MAP.home}" stroke-width="1"/>` +
        line(x0 - 10, y(t) + 6, formatTonnes(t), { ...small, anchor: "end" }) +
        line(x(t), y1 + 26, formatTonnes(t), { ...small, anchor: "middle" }),
    )
    .join("");
  const marks = passed
    .map(
      (e) =>
        `<path d="M${x(e.monitors_t).toFixed(1)} ${y(e.lo).toFixed(1)}V${y(e.hi).toFixed(1)}" stroke="${INK.glow}" stroke-width="2"/>` +
        dot([x(e.monitors_t), y(e.estimate_t)], 7, INK.glow),
    )
    .join("");
  const text = `US power plants measure the NOx in their stacks. We ran the method at ${data.n_sites} such sites and compared.`;
  const result = `${passed.length} of ${data.estimates.length} satellite estimates passed every quality check`;
  return {
    svg: svgCard(
      grid +
        `<path d="M${x0} ${y1}L${x1} ${y0}" stroke="${INK.text}" stroke-width="1.5" stroke-dasharray="7 6"/>` +
        marks +
        line(x0, 48, "Satellite estimate, t a year", small) +
        line(x1, y1 + 54, "Stack monitors, t a year", { ...small, anchor: "end" }) +
        brand("Pollution Hunter") +
        heading("Tested against stack monitors", 126, COLUMN).svg +
        body(272, text) +
        counts(428, [[passed.length, `of ${data.estimates.length} estimates passed`, INK.glow]]) +
        body(470, "every quality check. A small sample.") +
        foot("Dashed line: estimate equals monitors. Bars: 95% sampling interval."),
    ),
    description: `${text} ${result}. See every point, and where the method falls short.`,
    alt: `Chart of the ${passed.length} satellite estimates that passed, against stack monitors at US power plants. ${result}.`,
  };
}

function leaderboard(findings) {
  const rows = leaderboardRows(findings);
  const tests = rows.filter((r) => r.kind === "test").length;
  const european = rows.filter((r) => r.kind !== "test");
  // Every label with a site in it, in the order of the page's filter.
  const verdicts = ["higher", "consistent", "lower", "inconclusive", "unpaired"]
    .map((v) => [european.filter((r) => r.finding.verdict === v).length, VERDICT[v], v === "inconclusive" ? INK.text2 : INK.text])
    .filter(([n]) => n > 0);
  const m = map({ ...fit(european.map((r) => r.finding.subject), ART), box: ART });
  const dots = european
    .map(({ finding: { subject, verdict } }) => {
      const at = m.at(subject.lat, subject.lon);
      if (verdict === "inconclusive") return `<circle cx="${at[0].toFixed(1)}" cy="${at[1].toFixed(1)}" r="7" fill="${MAP.sea}" stroke="${INK.text2}" stroke-width="2.5"/>`;
      return dot(at, 9, INK.text);
    })
    .join("");
  const list = verdicts.map(([n, label]) => `${n} ${label}`).join(", ");
  return {
    svg: svgCard(
      m.svg +
        dots +
        brand("Pollution Hunter") +
        heading("Results", 150, COLUMN).svg +
        body(248, `${european.length} European sites, reported NOx against a satellite-based estimate:`) +
        counts(400, verdicts) +
        foot(`Also ${tests} US test sites. Rings: inconclusive. An estimate is not a finding of non-compliance.`),
    ),
    description: `${european.length} European sites checked so far: ${list}. The reported figure, the satellite-based estimate and the gap with its interval.`,
    alt: `Results so far. ${european.length} European sites: ${list}. Also ${tests} US test sites.`,
  };
}

const monthYear = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const nameOf = (month) => monthYear.format(new Date(`${month}-01T00:00:00Z`));

/** The Crete story: every 12-month estimate with its interval, and the windows without one. Like the
 *  story, it says that the estimate fell and not why. Its text is in make-share-pages.mjs. Null when the data no longer tells it. */
function crete({ plant, other }) {
  const facts = creteFacts(plant, other);
  if (!facts) return null;
  const windows = plant.rolling;
  const passed = windows.filter((w) => w.passed);
  const top = Math.ceil(Math.max(...passed.map((w) => w.hi)) / 5000) * 5000;
  const [x0, y0, x1, y1] = [740, 90, 1156, 510];
  const x = (i) => x0 + 8 + (i / (windows.length - 1)) * (x1 - x0 - 16);
  const y = (t) => y1 - (t / top) * (y1 - y0);
  const small = { size: 17, fill: INK.text2 };
  let art = line(x0, 46, "Satellite-based estimate, t of NOx a year", small);
  for (let t = 0; t <= top; t += 5000) {
    art += `<path d="M${x0} ${y(t).toFixed(1)}H${x1}" stroke="${t ? MAP.home : MAP.border}" stroke-width="1"/>`;
    art += line(x0 - 10, y(t) + 6, formatTonnes(t), { ...small, anchor: "end" });
  }
  windows.forEach((w, i) => {
    const at = x(i).toFixed(1);
    if (w.passed) art += `<path d="M${at} ${y(w.lo).toFixed(1)}V${y(w.hi).toFixed(1)}" stroke="${INK.glow}" stroke-width="2"/>${dot([x(i), y(w.value)], 5, INK.glow)}`;
    else art += `<path d="M${at} ${y1 - 14}V${y1 - 4}" stroke="${INK.text3}" stroke-width="2"/>`;
  });
  const first = nameOf(lastMonth(windows[0]));
  art += line(x0, y1 + 28, `12 months to ${first}`, small);
  art += line(x1, y1 + 28, nameOf(lastMonth(windows[windows.length - 1])), { ...small, anchor: "end" });
  art += line(x0, y1 + 58, "Short grey marks: no estimate, a quality check failed", { size: 16, fill: INK.text3 });
  const row = (at, e) =>
    line(LEFT, at, `12 months to ${nameOf(e.upTo)}`, { size: 20, fill: INK.text2 }) +
    line(LEFT, at + 44, `${formatTonnes(e.value)} t`, { font: "wide", size: 42, fill: INK.glow }) +
    line(LEFT + 230, at + 27, "95% sampling interval", { size: 18, fill: INK.text2 }) +
    line(LEFT + 230, at + 50, `${formatTonnes(e.lo)} to ${formatTonnes(e.hi)} t`, { size: 18, fill: INK.text2 });
  const say = (e) => `${formatTonnes(e.value)} t (95% sampling interval ${formatTonnes(e.lo)} to ${formatTonnes(e.hi)}) for the 12 months to ${nameOf(e.upTo)}`;
  return {
    svg: svgCard(
      art +
        brand("Pollution Hunter") +
        heading("The plume that disappeared", 108, COLUMN).svg +
        body(250, "The satellite estimate for a power station on Crete fell through 2025. We do not know why.") +
        row(374, facts.before) +
        row(466, facts.last) +
        foot("An estimate, not a finding of non-compliance."),
    ),
    alt: `The plume that disappeared. Satellite-based estimates of NOx for a power station on Crete: ${say(facts.before)}, then ${say(facts.last)}. None of the ${facts.after.count} later periods passed every quality check.`,
  };
}

/** @returns {Record<"check" | "near" | "validation" | "leaderboard" | "the-plume-that-disappeared", { svg: string, description?: string, alt: string }>} */
export function pageCards({ register, towns, validation: tested, findings, crete: story }) {
  const plume = crete(story);
  return {
    check: check(register),
    near: near(register, towns),
    validation: validation(tested),
    leaderboard: leaderboard(findings),
    ...(plume && { "the-plume-that-disappeared": plume }),
  };
}
