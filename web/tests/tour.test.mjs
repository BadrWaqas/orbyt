// The guided tour: its words carry the published figures, and it adds one history entry.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";

import { createServer } from "vite";

// Just enough of a browser for the address: a stack of entries and a Back button.
const entries = [{ state: null, url: new URL("http://orbyt.test/") }];
let popstate = () => {};
const place = (state, href) => ({ state, url: new URL(href, "http://orbyt.test") });
const history = {
  get state() {
    return entries.at(-1).state;
  },
  pushState: (state, _, href) => entries.push(place(state, href)),
  replaceState: (state, _, href) => entries.splice(-1, 1, place(state, href)),
  back() {
    entries.pop();
    popstate();
  },
};
globalThis.window = {
  history,
  get location() {
    return entries.at(-1).url;
  },
  addEventListener: (name, fn) => {
    if (name === "popstate") popstate = fn;
  },
};
const address = () => entries.map((e) => e.url.pathname + e.url.search);

const vite = await createServer({
  root: fileURLToPath(new URL("..", import.meta.url)),
  server: { middlewareMode: true, ws: false, watch: null },
  appType: "custom",
  logLevel: "error",
});
after(() => vite.close());
const { tourSite, tourSteps } = await vite.ssrLoadModule("/src/tour/steps.ts");
const { tour, touring, TOUR_STEPS } = await vite.ssrLoadModule("/src/tour/tour.ts");
const route = await vite.ssrLoadModule("/src/app/route.ts");
const { findings, showcase } = JSON.parse(
  await readFile(new URL("../public/data/v1/pollution-hunter/findings.json", import.meta.url), "utf8"),
);
const site = tourSite(findings.find((f) => f.subject.id === showcase));

const begin = () => tour.start(() => route.selectFacility(site.subject.id));
beforeEach(() => {
  tour.end();
  entries.splice(0, entries.length, place(null, "/"));
  popstate();
});

test("the published example can be toured, and a site without a verdict cannot", () => {
  assert.ok(site);
  assert.equal(tourSite(findings.find((f) => f.verdict === "inconclusive")), null);
  assert.equal(tourSite(findings.find((f) => !f.observed)), null);
  assert.equal(tourSite(null), null);
});

test("the words carry the published figures, and the interval stands beside the estimate", () => {
  const steps = tourSteps(site, true);
  assert.equal(steps.length, TOUR_STEPS);
  const t = (n) => new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 }).format(n);
  const { claimed, observed, ratio } = site;
  assert.ok(steps[1].body.includes(`${t(claimed.value)} tonnes`));
  assert.ok(steps[1].body.includes(`${t(observed.value)} tonnes (${t(observed.lo)} to ${t(observed.hi)})`));
  assert.ok(steps[2].body.includes(`${ratio.lo.toFixed(1)} to ${ratio.hi.toFixed(1)}`));
  assert.ok(steps[3].body.includes("Consistent with reported"));
});

test("every verdict's words keep to the wording rules", () => {
  for (const verdict of ["consistent", "higher", "lower"]) {
    for (const live of [true, false]) {
      const text = tourSteps({ ...site, verdict }, live).map((s) => `${s.title} ${s.body}`).join(" ");
      assert.doesNotMatch(text, /\u2014|lying|hiding|cheat|fraud|illegal|caught|exposed|cover-up|actual emissions/i);
      assert.match(text, /satellite-based estimate/);
      assert.ok(text.split(/\s+/).length < 260, "about a minute of reading");
    }
  }
});

test("the whole tour is one history entry, and Back from any step is the home screen", () => {
  const steps = tourSteps(site, true);
  begin();
  for (let i = 1; i < steps.length; i += 1) tour.show(i, steps[i].href);
  tour.show(4, steps[4].href);
  assert.equal(address().length, 2);
  assert.ok(address()[1].startsWith("/check?q="));
  assert.ok(touring());
  history.back();
  assert.equal(touring(), false);
  assert.deepEqual(route.currentRoute(), { view: "home", selectedId: null });
});

test("closed half way, the address is the view on show, and closing its panel does not go back", () => {
  begin();
  tour.show(1, tourSteps(site, true)[1].href);
  tour.end();
  assert.equal(route.currentRoute().selectedId, site.subject.id);
  route.selectFacility(null);
  assert.deepEqual(address(), ["/", "/explore?m=pollution-hunter"]);
});

test("going elsewhere ends the tour, and the last actions take its place in the history", () => {
  begin();
  route.navigate("leaderboard");
  assert.equal(touring(), false);
  history.back();
  begin();
  tour.end("/check");
  assert.equal(address().at(-1), "/check");
  assert.equal(touring(), false);
});
