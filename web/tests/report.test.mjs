// The words and numbers of the site report, for real sites from the published data. Run with: npm test
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

import { createServer } from "vite";

const vite = await createServer({
  root: fileURLToPath(new URL("..", import.meta.url)),
  server: { middlewareMode: true, ws: false, watch: null },
  appType: "custom",
  logLevel: "error",
});
after(() => vite.close());
const { buildReport } = await vite.ssrLoadModule("/src/report/model.ts");
const { project, clipToSquare } = await vite.ssrLoadModule("/src/report/map.ts");

const json = async (path) =>
  JSON.parse(await readFile(new URL(`../public/data/v1/${path}`, import.meta.url), "utf8"));
const { rows, columns } = await json("register/index.json");
const sites = rows.map((row) => Object.fromEntries(columns.map((c, i) => [c, row[i]])));
const { findings, source, period } = await json("pollution-hunter/findings.json");
const shards = new Map();
for (let i = 0; i < 256; i += 1) {
  const key = i.toString(16).padStart(2, "0");
  shards.set(key, await json(`register/sites/${key}.json`).catch(() => ({})));
}

async function report(site) {
  const finding = findings.find((f) => f.subject.id === site.ph_id) ?? null;
  return buildReport({
    site,
    detail: shards.get(site.id.slice(0, 2))[site.id],
    source,
    lastYear: Number(period),
    finding,
    findingDetail: finding?.verdict ? await json(`pollution-hunter/finding/${finding.id}.json`) : null,
    dataVersion: "2026-11",
    methodVersion: "ph-emg-1.2",
    now: new Date(2026, 11, 23, 12),
  });
}
const byId = (id) => report(sites.find((s) => s.id === id));
const words = (m) =>
  [m.title, m.co2.label, m.satellite.reason, m.satellite.basis, m.satellite.ratio, m.satellite.grade, m.meaning]
    .concat(m.nox.notes, m.co2.notes, m.measured, m.limits, m.sources, m.version, m.standing)
    .filter(Boolean)
    .join(" ")
    .replaceAll("\u00a0", " ");

test("an estimate comes with its interval, the fixed verdict and its grade", async () => {
  const m = await byId("12a5336d");
  const finding = findings.find((f) => f.subject.id === "ph-eu-12a5336d");
  assert.equal(m.satellite.kind, "estimate");
  assert.equal(m.satellite.value, finding.observed.value);
  assert.equal(m.satellite.verdictLabel, "Consistent with reported");
  assert.match(m.satellite.grade, /^Grade C /);
  assert.match(m.satellite.interval, /^95% interval [\d,]+ to [\d,]+ t$/);
  assert.match(m.meaning, /95% interval/);
  assert.equal(m.nox.latest.tonnes, 7600);
});

test("a site without an estimate gives its own reason and no number", async () => {
  const cases = {
    "27eb1b72": /quality checks, because .*plume/,
    a43eff1e: /large city or another NO\{2\} hotspot/,
    "7143317a": /adds up to 227 t for 2024/,
    "57c0cb24": /7 other reporting sites within 20 km/,
    "8f4167f0": /inside the area Orbyt studied around Enefit Power AS, Eesti elektrijaam/,
    "6d54ec75": /gives no location/,
    b31de8d4: /holds no NO\{x\} value/,
  };
  for (const [id, reason] of Object.entries(cases)) {
    const m = await byId(id);
    assert.equal(m.satellite.kind, "none", id);
    assert.match(words(m), reason, id);
  }
  assert.equal((await byId("27eb1b72")).satellite.verdictLabel, "Inconclusive");
});

test("no cluster is described as lying within 20 km, since its members are chained", async () => {
  const finding = findings.find((f) => f.subject.id === "ph-eu-27eb1b72");
  assert.equal(finding.claimed.n_facilities, 4);
  // No cluster has an estimate today, so one is made up here to read the words around it.
  const m = buildReport({
    site: sites.find((s) => s.id === "27eb1b72"),
    detail: shards.get("27")["27eb1b72"],
    source,
    lastYear: Number(period),
    finding: { ...finding, observed: { value: 1, lo: 1, hi: 1, unit: "t/yr", interval_basis: "sampling", n_days: 50, method: "test" } },
    findingDetail: null,
    dataVersion: "2026-12",
    methodVersion: "ph-emg-1.2",
    now: new Date(2026, 11, 23, 12),
  });
  assert.match(m.meaning, /4 reporting sites of this group, each within 20 km of another in the group/);
  assert.match(m.satellite.basis, /Covers 4 sites, each within 20 km of another in the group\.$/);
  assert.doesNotMatch(words(m), /(sites|everything) within 20 km/);
});

test("the two CO2 figures are never mixed and CO2 always carries its note", async () => {
  const only = await byId("7a33126a");
  assert.equal(only.co2.label, "CO{2} excluding biomass, to air");
  const both = await byId("57c0cb24");
  assert.equal(both.co2.latest.tonnes, 13379000);
  assert.match(both.co2.notes[1], /^Excluding biomass, a separate figure/);
  for (const m of [only, both]) {
    assert.equal(m.co2.notes[0], "Reported by the site. Orbyt does not check CO{2} by satellite.");
  }
});

test("every site gets a report that keeps the wording rules", async () => {
  const banned =
    /\b(lying|lied|hid|hiding|cheat\w*|fraud\w*|illegal\w*|caught|exposed|thie(f|ves)|cover-up|violat\w*|breach\w*|guilty|actual emissions)\b|\u2014|undefined|null|NaN/i;
  const names = new Set();
  for (const site of sites) {
    const m = await report(site);
    // A register name may hold any word. Ours may not.
    const ours = words({ ...m, title: "" });
    assert.doesNotMatch(ours, banned, site.id);
    assert.match(m.standing, /not findings of non-compliance\.$/);
    assert.match(m.fileName, /^orbyt-site-report-[a-z0-9-]+-2026-12-23\.pdf$/);
    assert.ok(m.fileName.length < 110, m.fileName);
    names.add(m.fileName);
    assert.equal(m.nox.latest?.tonnes ?? null, site.nox_t, site.id);
    if (m.satellite.kind === "none") assert.ok(m.satellite.reason.length > 20, site.id);
  }
  assert.equal(names.size, sites.length);
});

test("map distances are true from the site, and shapes are cut at the edge", () => {
  const [x, y] = project(52, 19, 51, 19);
  assert.ok(Math.abs(x) < 1e-6);
  assert.ok(Math.abs(y - 111.195) < 0.01);
  const cut = clipToSquare([[-10, -10], [10, -10], [10, 10], [-10, 10]], 5);
  assert.ok(cut.length === 4 && cut.every(([a, b]) => Math.abs(a) === 5 && Math.abs(b) === 5));
});

test("the parts of jsPDF that the report does not use stay out of the build", async () => {
  for (const name of ["html2canvas", "dompurify", "canvg"]) {
    const found = await vite.pluginContainer.resolveId(name);
    assert.match(found.id, /src\/report\/notInstalled\.ts$/, name);
  }
});

test("a flagged NOx figure is not turned into a trend", async () => {
  const m = await byId("fe3515b4"); // 4,123 t for 2022 and 9,073 t for 2023, both flagged
  assert.match(m.nox.notes.join(" "), /stands out/);
  assert.doesNotMatch(m.meaning, /higher than in|lower than in/);
  assert.match((await byId("27eb1b72")).meaning, /43% lower than in 2018/);
});
