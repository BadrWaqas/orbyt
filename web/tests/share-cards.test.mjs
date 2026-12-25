// The drawn share cards, from the published data (docs/share-cards.md). Run with: npm test
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { inflateSync } from "node:zlib";

import { loadCardData } from "../scripts/cards/data.mjs";
import { pageCards } from "../scripts/cards/pages.mjs";
import { render, toPng } from "../scripts/cards/render.mjs";
import { CO2_NOTE, siteCard, tidy } from "../scripts/cards/site.mjs";
import { FONTS } from "../scripts/cards/text.mjs";

const data = await loadCardData();
const { register, findings } = data;
const bySubject = new Map(findings.map((f) => [f.subject.id, f]));
const whole = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });

/** The card of every site. Without the map, which has no text and takes most of the time. */
const cards = register.sites.map((site) => {
  const finding = site.ph_id ? bySubject.get(site.ph_id) : null;
  const unusual = register.unusual[site.id] ?? [];
  return { site, finding, unusual, card: siteCard({ ...site, lat: null, lon: null }, unusual, finding, register.source) };
});

const widthsByFamily = new Map(Object.values(FONTS).map((f) => [f.family, f.widths]));
const unescape = (t) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
/** The pieces of text on a card, with where each one ends. */
const pieces = (svg) =>
  [...svg.matchAll(/<text [^>]*x="([\d.]+)" y="([\d.]+)" font-family="([^"]+)" font-size="([\d.]+)"[^>]*>([^<]*)</g)].map(
    ([, x, y, family, size, raw]) => {
      const text = unescape(raw);
      const width = [...text].reduce((sum, ch) => sum + widthsByFamily.get(family).get(ch.codePointAt(0)) * size, 0);
      return { text, x: Number(x), y: Number(y), size: Number(size), end: Number(x) + width };
    },
  );
const textOf = (svg) => pieces(svg).map((p) => p.text).join(" ");

test("every site has a card with all of its name, and no text leaves its column", () => {
  assert.equal(cards.length, 2660);
  for (const { site, card } of cards) {
    const all = pieces(card.svg);
    // One name has a Greek capital iota where a Latin I is meant. It is drawn as the I it looks like.
    const squash = (t) => t.replace(/\s/g, "").replace(/\u0399/g, "I");
    assert.ok(squash(all.map((p) => p.text).join("")).includes(squash(site.name)), site.name);
    for (const p of all) {
      if (p.text === "The register gives no location") continue;
      assert.ok(p.end <= 700, `${site.name}: "${p.text}" ends at ${p.end}`);
      // The left column stops before the right one starts.
      if (p.x < 300 && p.y > 300 && p.y < 490) assert.ok(p.end <= 370, `${site.name}: "${p.text}" ends at ${p.end}`);
      assert.ok(p.y < 616);
    }
    const name = all.filter((p) => p.y > 90 && p.y < 300);
    assert.ok(Math.max(...name.map((p) => p.y)) < 300, `${site.name} runs into the figures`);
  }
});

test("a card shows the latest reported figure of each gas with its own year, and no other", () => {
  for (const { site, card } of cards) {
    const text = textOf(card.svg);
    for (const [tonnes, year] of [[site.nox_t, site.year_nox], [site.co2_t, site.year_co2]]) {
      if (tonnes === null) continue;
      const shown = tonnes > 0 && tonnes < 1 ? "under 1 t" : `${whole.format(tonnes)} t`;
      assert.ok(text.includes(shown) && text.includes(`for ${year}`), `${site.name}: ${shown} for ${year}`);
      assert.ok(card.alt.includes(shown) && card.description.includes(shown));
    }
    const missing = [site.nox_t, site.co2_t].filter((t) => t === null).length;
    assert.equal(text.split("Not reported").length - 1, missing, site.name);
  }
});

test("CO2 is always marked as reported only, in the words of the site", async () => {
  const app = await readFile(new URL("../src/data/register.ts", import.meta.url), "utf8");
  assert.ok(app.includes(`CO2_NOTE = "${CO2_NOTE}"`));
  const note = CO2_NOTE.replace(/\s/g, "");
  for (const { site, card } of cards) {
    // The note is broken over two lines, and the 2 of CO2 is a piece of its own.
    if (site.co2_t !== null) assert.ok(textOf(card.svg).replace(/\s/g, "").includes(note), site.name);
    assert.match(card.description, /Orbyt does not check CO2 by satellite\.$/);
  }
});

test("a satellite number is there only where one is published, with its interval", () => {
  let measured = 0;
  let inconclusive = 0;
  for (const { site, finding, card } of cards) {
    const text = textOf(card.svg);
    if (finding?.observed) {
      measured += 1;
      const { value, lo, hi } = finding.observed;
      assert.ok(text.includes(`${whole.format(value)} t`) && text.includes(`${whole.format(lo)} to ${whole.format(hi)} t`));
      for (const t of [card.alt, card.description]) {
        assert.ok(t.includes(`${whole.format(value)} t, 95% sampling interval ${whole.format(lo)} to ${whole.format(hi)}`));
        assert.match(t, /not a finding of non-compliance/);
      }
    } else {
      assert.doesNotMatch(text, /interval|Satellite estimate/, site.name);
      if (finding?.verdict === "inconclusive") {
        inconclusive += 1;
        assert.match(text, /Inconclusive/);
      } else assert.match(text, /No satellite check of its own/, site.name);
    }
  }
  assert.equal(measured, findings.filter((f) => f.observed && !f.validation_site).length);
  assert.equal(inconclusive, findings.filter((f) => f.verdict === "inconclusive").length);
});

test("a figure the register export marks as unusual is flagged, and no other is", () => {
  let flagged = 0;
  for (const { site, unusual, card } of cards) {
    const flags = textOf(card.svg).split("May be a slip in the register").length - 1;
    assert.equal(flags, unusual.length, site.name);
    assert.equal(/may be real or a slip/.test(card.alt), unusual.length > 0);
    assert.equal(/may be real or a slip/.test(card.description), unusual.length > 0);
    flagged += unusual.length > 0 ? 1 : 0;
  }
  assert.equal(flagged, Object.keys(register.unusual).length);
});

test("the page cards count what the pages count", () => {
  const pages = pageCards(data);
  const european = findings.filter((f) => f.verdict && !f.validation_site);
  assert.ok(pages.check.alt.includes(`${whole.format(register.sites.length)} sites`));
  assert.ok(pages.leaderboard.alt.includes(`${european.length} European sites`));
  assert.ok(pages.validation.alt.includes(`${data.validation.estimates.filter((e) => e.passed).length} of ${data.validation.estimates.length}`));
  const plume = pages["the-plume-that-disappeared"];
  const windows = data.crete.plant.rolling.filter((w) => w.passed);
  const last = windows[windows.length - 1];
  assert.ok(plume.alt.includes(`${whole.format(last.value)} t (95% sampling interval ${whole.format(last.lo)} to ${whole.format(last.hi)})`));
  assert.match(textOf(plume.svg), /We do not know why/);
  for (const { svg, description = "", alt } of Object.values(pages)) {
    assert.doesNotMatch(`${textOf(svg)} ${description} ${alt}`, /undefined|null|NaN|\u2014/);
  }
});

test("words on a card and under a link hold no gaps or stray line breaks", () => {
  // A group of sites is chained, so two of them can be further apart than 20 km (data/footprint.ts).
  for (const { card } of cards) assert.doesNotMatch(`${textOf(card.svg)} ${card.description}`, /20 km/);
  for (const { card } of cards) assert.doesNotMatch(`${card.title} ${card.description} ${card.alt}`, /undefined|null|NaN|\u2014|\s\s|\n/);
  assert.equal(tidy("Balti\n    Elektrijaam "), "Balti Elektrijaam");
});

test("a card is saved as a small PNG of 1200 x 630, and its colours come back", () => {
  const site = register.sites.find((s) => s.id === "27eb1b72");
  const png = render(siteCard(site, [], bySubject.get(site.ph_id), register.source).svg);
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  assert.ok(png.length < 60_000);

  // Two pixels: the amber of an estimate and black. Red, green and blue of each, through the palette.
  const tiny = toPng(Uint8Array.from([255, 176, 46, 255, 0, 0, 0, 255]), 2, 1);
  const at = (type) => tiny.indexOf(type) + 4;
  const row = inflateSync(tiny.subarray(at("IDAT"), at("IDAT") + tiny.readUInt32BE(at("IDAT") - 8)));
  const colour = (slot) => [...tiny.subarray(at("PLTE") + slot * 3, at("PLTE") + slot * 3 + 3)];
  assert.deepEqual([colour(row[1] >> 4), colour(row[1] & 15)], [[255, 176, 46], [0, 0, 0]]);
});
