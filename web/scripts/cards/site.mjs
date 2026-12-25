// The share card and link text of one site page, /site/<name>-<id> (docs/share-cards.md).
//
// Same rules as the page (PLAN.md 7.2): the site's own figures as filed, each with its year, a
// satellite number only where one is published and never without its interval, the fixed verdict
// labels, and the CO2 sentence with every CO2 figure.

import { cityName, countryName, formatTonnes } from "../../src/data/format.ts";
import { VERDICT } from "../share-words.mjs";
import { INK, MAP } from "./ink.mjs";
import { map } from "./map.mjs";
import { block, line, widthOf, wrap } from "./text.mjs";

/** Goes with every CO2 figure on the site, word for word. The one in src/data/register.ts, copied
 *  because that file belongs to the app. tests/share-cards.test.mjs keeps the two the same. */
export const CO2_NOTE = "Reported by the site. Orbyt does not check CO2 by satellite.";

export const LEFT = 56;
const COLUMN = 600; // width of the text
const SECOND = 376; // where the right-hand column starts
const MAP_BOX = [720, 0, 1200, 630];
const MAP_PX_PER_KM = 0.36; // the map is about 1,300 km across

/** Whole tonnes. Under one tonne, 0 would read as a reported zero. */
export const amount = (t) => (t > 0 && t < 1 ? "under 1" : formatTonnes(t));

/** Line breaks and doubled spaces in a register name are how it was typed, not part of it. */
export const tidy = (name) => name.replace(/\s+/g, " ").trim();

export const svgCard = (inside) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="${INK.void}"/>${inside}</svg>`;

export function brand(label) {
  const size = 24;
  const name = widthOf("Orbyt Earth", "wide", size);
  return (
    line(LEFT, 72, "Orbyt Earth", { font: "wide", size, fill: INK.text }) +
    `<rect x="${(LEFT + name + 14).toFixed(1)}" y="54" width="1" height="22" fill="${INK.text3}"/>` +
    line(LEFT + name + 29, 72, label, { size: 21, fill: INK.text2 })
  );
}

/** A heading that gets smaller until all of it fits. Nothing is cut: names run to 146 characters. */
export function heading(text, y, max = COLUMN) {
  for (const [size, leading, most] of [[46, 52, 2], [38, 44, 3], [31, 36, 4], [26, 31, 5]]) {
    const lines = wrap(text, "wide", size, max);
    if (lines.length > most) continue;
    const first = y + size * 0.78;
    return { svg: block(LEFT, first, lines, leading, { font: "wide", size, fill: INK.text }), bottom: first + (lines.length - 1) * leading };
  }
  throw new Error(`this name does not fit a card: ${text}`);
}

const rule = (y) => `<rect x="${LEFT}" y="${y}" width="${COLUMN}" height="1" fill="${MAP.border}"/>`;

/** A number as large as its column allows. */
function numeral(x, y, text, font, size, max, fill) {
  while (widthOf(text, font, size) > max) size -= 2;
  return line(x, y, text, { font, size, fill });
}

function gasColumn(x, gas, { tonnes, year, last, unusual }) {
  const max = gas === "NOx" ? SECOND - LEFT - 24 : LEFT + COLUMN - SECOND;
  const small = { size: 19, fill: INK.text2 };
  if (tonnes === null) {
    // Two sites filed only the separate CO2 line that leaves out biomass. It is never the total.
    const separate = gas === "CO2" && !last;
    return (
      line(x, 336, gas === "CO2" ? "Total CO2" : gas, { size: 22, fill: INK.text2 }) +
      line(x, 387, "Not reported", { size: 36, fill: INK.text3 }) +
      line(x, 426, separate ? "Only CO2 excluding biomass." : "Missing does not mean zero.", small)
    );
  }
  const note = gas === "CO2" ? CO2_NOTE : tonnes === 0 ? "A reported zero, not a gap." : "Reported by the site.";
  let y = 426;
  let svg =
    line(x, 336, `${gas} ${year < last ? "last reported" : "reported"} for ${year}`, { size: 22, fill: INK.text2 }) +
    numeral(x, 392, `${amount(tonnes)} t`, "record", 60, max, INK.ledger);
  if (unusual) {
    svg +=
      `<circle cx="${x + 9}" cy="${y - 7}" r="9" fill="${INK.text}"/>` +
      line(x + 9, y - 1, "!", { font: "wide", size: 16, fill: INK.void, anchor: "middle" }) +
      line(x + 26, y, "May be a slip in the register", { size: 19, fill: INK.text });
    y += 25;
  }
  return svg + block(x, y, wrap(note, "sans", 19, max), 24, small);
}

function satellite(finding) {
  const { observed, verdict, claimed, period } = finding ?? {};
  const small = { size: 19, fill: INK.text2 };
  const several = claimed?.n_facilities > 1 ? claimed.n_facilities : null;
  if (observed) {
    const days = observed.n_days ? `, ${observed.n_days} clear days` : "";
    return (
      line(LEFT, 530, `Satellite estimate of NOx, ${period.label}`, { size: 20, fill: INK.text2 }) +
      numeral(LEFT, 577, `${formatTonnes(observed.value)} t`, "wide", 46, 300, INK.glow) +
      line(SECOND, 530, verdict ? VERDICT[verdict] : "", { font: "wide", size: 20, fill: INK.text }) +
      block(SECOND, 556, ["95% sampling interval", `${formatTonnes(observed.lo)} to ${formatTonnes(observed.hi)} t${days}`], 24, small) +
      line(LEFT, 608, `${several ? `Covers ${several} neighbouring sites together. ` : ""}An estimate, not a finding of non-compliance.`, { size: 17, fill: INK.text3 })
    );
  }
  if (verdict === "inconclusive") {
    return (
      line(LEFT, 540, `Satellite check of NOx for ${period.label}: ${VERDICT.inconclusive}`, { font: "wide", size: 22, fill: INK.text }) +
      block(
        LEFT,
        572,
        ["A quality check failed, so there is no satellite number.", ...(several ? [`It covered ${several} neighbouring sites together.`] : [])],
        25,
        small,
      )
    );
  }
  return (
    line(LEFT, 540, "No satellite check of its own", { font: "wide", size: 22, fill: INK.text }) +
    line(LEFT, 572, "These are the site's own figures. Orbyt has not checked them.", small)
  );
}

/** One sentence on the satellite result, or null where nothing is published. */
function satelliteSentence(finding) {
  const { observed, verdict, claimed, period } = finding ?? {};
  const covers = claimed?.n_facilities > 1 ? ` It covers ${claimed.n_facilities} neighbouring sites together.` : "";
  if (observed) {
    return (
      `Satellite-based estimate of NOx for ${period.label}: ${formatTonnes(observed.value)} t, 95% sampling interval ` +
      `${formatTonnes(observed.lo)} to ${formatTonnes(observed.hi)}.${verdict ? ` ${VERDICT[verdict]}.` : ""}${covers} An estimate, not a finding of non-compliance.`
    );
  }
  if (verdict === "inconclusive") return `Satellite check of NOx for ${period.label}: Inconclusive, because a quality check failed.${covers}`;
  return null;
}

/**
 * @param {Record<string, any>} site one row of the register index, by column name
 * @param {string[]} unusual the gases whose latest figure stands out ("nox", "co2")
 * @param {Record<string, any> | null} finding the site's Pollution Hunter finding
 * @param {string} source the register's name
 * @returns {{ svg: string, title: string, description: string, alt: string }}
 */
export function siteCard(site, unusual, finding, source) {
  const name = tidy(site.name);
  const withheld = name.startsWith("CONFIDENTIAL");
  const place = [cityName(site.city), countryName(site.country)].filter(Boolean).join(", ");
  const last = Math.max(site.year_nox ?? 0, site.year_co2 ?? 0);

  const title = heading(name, 108);
  // The serif is the voice of the record, and the one font here with Cyrillic and Greek.
  let size = 25;
  const placeLine = withheld ? `${place}. The register withholds the name.` : place;
  while (widthOf(placeLine, "record", size) > COLUMN) size -= 1;

  let art = "";
  if (site.lat !== null && site.lon !== null) {
    const m = map({ lat: site.lat, lon: site.lon, home: site.country, box: MAP_BOX, pxPerKm: MAP_PX_PER_KM });
    const [x, y] = m.at(site.lat, site.lon);
    art =
      m.svg +
      `<circle cx="${x}" cy="${y}" r="24" fill="none" stroke="${INK.text}" stroke-width="2"/>` +
      `<circle cx="${x}" cy="${y}" r="8" fill="${INK.text}"/>`;
  } else {
    const [x0, , x1] = MAP_BOX;
    art =
      `<rect x="${x0}" width="${x1 - x0}" height="630" fill="${MAP.sea}"/>` +
      line((x0 + x1) / 2, 322, "The register gives no location", { size: 21, fill: INK.text3, anchor: "middle" });
  }

  const svg = svgCard(
    art +
      brand(source) +
      title.svg +
      line(LEFT, title.bottom + 38, placeLine, { font: "record", size, fill: INK.text2 }) +
      gasColumn(LEFT, "NOx", { tonnes: site.nox_t, year: site.year_nox, last, unusual: unusual.includes("nox") }) +
      gasColumn(SECOND, "CO2", { tonnes: site.co2_t, year: site.year_co2, last, unusual: unusual.includes("co2") }) +
      rule(496) +
      satellite(finding),
  );

  const filed = [["NOx", site.nox_t, site.year_nox], ["CO2", site.co2_t, site.year_co2]].filter(([, t]) => t !== null);
  const figure = ([gas, t, year]) => `${amount(t)} t of ${gas} for ${year}`;
  const odd = filed.filter(([gas]) => unusual.includes(gas.toLowerCase()));
  const doubt = odd.length ? ` The ${odd.map(([gas]) => gas).join(" and ")} figure stands out: it may be real or a slip in the register.` : "";
  const result = satelliteSentence(finding);
  // The register's own name, where the heading is a short one (PLAN.md 7.2, rule 5).
  const filedAs = finding && tidy(finding.subject.name) !== name ? `In the register: ${tidy(finding.subject.name)}.` : "";
  const reported = filed.length ? `Reported by the site to the EU register: ${filed.map(figure).join(" and ")}.${doubt}` : "The EU register has no NOx or total CO2 figure for this site, only CO2 excluding biomass.";
  return {
    svg,
    title: `${name}, ${place}`,
    description: [
      filedAs,
      reported,
      result ?? "See every year, and whether a satellite check of NOx was possible.",
      "Orbyt does not check CO2 by satellite.",
    ].filter(Boolean).join(" "),
    alt: `Share card for ${name}, ${place}. ${reported} ${result ?? "No satellite check of its own."}`,
  };
}
