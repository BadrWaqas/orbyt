// The built site in a real browser. Run with: npm run build && npm run test:browser
// The names do not end in .test.mjs, so `npm test` stays free of a browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";

import axe from "axe-core";

import { cutOff, faint, pdfText, unseenFocus } from "./checks.mjs";
import { data, open, origin, stop } from "./harness.mjs";

after(stop);

// What the pages should say comes from the published data, so a new release does not break a test.
const { findings, showcase } = data("pollution-hunter/findings.json");
const example = findings.find((f) => f.subject.id === showcase);
const register = data("register/index.json");
const sites = register.rows.map((row) => Object.fromEntries(register.columns.map((c, i) => [c, row[i]])));
const site = sites.find((s) => s.ph_id === showcase);
const unclear = findings.find((f) => f.verdict === "inconclusive" && f.claimed);

const tonnes = (value) => new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 }).format(value);
const NAME = example.subject.display_name ?? example.subject.name;
const FACILITY = `/explore?m=pollution-hunter&f=${showcase}`;
const SITE = `/site/atherinolakkos-power-station-${site.id}`;
const TOWN = "/near?town=rotterdam-nl-south-holland";
const LEAD = /The largest within 50 km of/;

/** Runs a check on every page, two at a time. */
const everyPage = (t, check, name = (path) => path) =>
  Promise.all(PAGES.map(([path, arrived]) => t.test(name(path), (t) => check(t, path, arrived))));
const TWO = { concurrency: 2 };

const address = (page) => page.url().replace(origin, "");
const heading = (page, name) => page.getByRole("heading", { level: 1, name, exact: true }).waitFor();
const panel = (page, name = NAME) => page.getByRole("complementary", { name: `Facility: ${name}` });
/** Opens the example from the list of facilities, which shows itself to the keyboard. */
async function pick(page) {
  await page.getByRole("combobox", { name: "Site", exact: true }).selectOption(showcase);
  await page.getByRole("button", { name: "Open", exact: true }).press("Enter");
}
const ready = (page) => page.locator("main[data-globe=ready]").waitFor();

/** Every address of the site, and what shows that it has arrived. */
const PAGES = [
  ["/", (page) => page.locator(".home-check[data-ready]").waitFor()],
  ["/explore", (page) => page.getByRole("combobox", { name: "Site", exact: true }).waitFor({ state: "attached" })],
  [FACILITY, (page) => panel(page).getByRole("group", { name: "Show as" }).waitFor()],
  ["/story", (page) => page.locator(".story-pair").waitFor()],
  ["/check", (page) => heading(page, "Check a company")],
  ["/check?q=Holcim", (page) => page.getByRole("option", { name: /Holcim/ }).first().waitFor()],
  [SITE, (page) => heading(page, site.name)],
  ["/leaderboard", (page) => page.getByRole("table").getByText(NAME).first().waitFor()],
  ["/method", (page) => heading(page, "Method")],
  ["/validation", (page) => heading(page, "Validation")],
  ["/data", (page) => heading(page, "Data")],
  ["/about", (page) => heading(page, "About")],
  ["/corrections", (page) => heading(page, "Corrections")],
  ["/near", (page) => page.getByText(LEAD).waitFor()],
  [TOWN, (page) => page.getByText(LEAD).waitFor()],
];

// `open` fails a test when its page logs an error, misses a file or asks an unknown host.
test("every address loads without errors", TWO, async (t) => {
  await everyPage(t, async (t, path, arrived) => {
    const page = await open(t, path, { motion: "no-preference" });
    await arrived(page);
    assert.equal(address(page), path === "/explore" ? "/explore?m=pollution-hunter" : path);
    assert.match(await page.title(), /Orbyt Earth$/);
    await page.waitForLoadState("networkidle");
  });
  await t.test("a share page opens its facility", async (t) => {
    const page = await open(t, `/f/atherinolakkos-power-station-${showcase}/`);
    await panel(page).waitFor();
    assert.equal(address(page), FACILITY);
  });
  await t.test("a share card draws", async (t) => {
    const page = await open(t, `/card/${example.id}`);
    await page.getByText(tonnes(example.observed.value)).first().waitFor();
  });
  await t.test("an address that does not exist leads home, and a site that does not says so", async (t) => {
    const page = await open(t, "/no-such-page");
    await page.locator(".home-check[data-ready]").waitFor();
    assert.equal(address(page), "/");
    await page.goto(`${origin}/site/nobody-00000000`);
    await heading(page, "There is no site at this address");
  });
});

test("the globe draws with WebGL and opens a facility", async (t) => {
  const page = await open(t, "/", { webgl: true });
  await ready(page);
  await page.locator(".home-actions").getByRole("link", { name: "Explore the globe" }).click();
  // The rail of months only comes once the NO2 layer has drawn on the map.
  await page.getByRole("region", { name: "Time" }).waitFor();
  assert.ok(page.requests.some((r) => r.url().includes("/tiles/no2/")), "the NO2 tiles were asked for");
  await pick(page);
  await panel(page).getByText(tonnes(example.observed.value), { exact: false }).first().waitFor();
  assert.equal(await page.locator("main").getAttribute("data-globe"), "ready");
});

test("without WebGL a picture stands in and the facilities still open", async (t) => {
  const page = await open(t, "/");
  await page.getByText("This browser cannot show the live globe.").waitFor();
  assert.ok(await page.locator(".earth-poster").isVisible());
  await page.locator(".home-actions").getByRole("link", { name: "Explore the globe" }).click();
  await pick(page);
  await panel(page).waitFor();
  assert.equal(await page.locator("canvas.maplibregl-canvas").count(), 0);
});

test("search finds a site and opens it, and Back and Forward keep their place", async (t) => {
  const page = await open(t, "/");
  await page.locator(".home-actions").getByRole("link", { name: "Check a company" }).click();
  const field = page.getByRole("combobox", { name: "Company, site, city or country" });
  await field.fill("atherinolakos"); // one letter short, as people type it
  const option = page.getByRole("option", { name: site.name });
  await option.waitFor();
  await page.waitForURL("**/check?q=atherinolakos");
  await field.press("ArrowDown");
  await field.press("Enter");
  await heading(page, site.name);
  assert.equal(address(page), SITE);
  await page.getByText(`${tonnes(site.nox_t)}`).first().waitFor();

  await page.goBack();
  await option.waitFor();
  assert.equal(await field.inputValue(), "atherinolakos");
  await page.goBack();
  await page.locator(".home-actions").waitFor();
  assert.equal(address(page), "/");
  await page.goForward();
  await option.waitFor();
  await page.goForward();
  await heading(page, site.name);

  await page.goto(`${origin}/check?q=zzqqx`);
  await page.getByRole("status").filter({ hasText: "No site found" }).waitFor({ state: "attached" });
  assert.equal(await page.getByRole("option").count(), 0);
});

test("the facility panel shows the published figures, and Back closes it", async (t) => {
  const page = await open(t, "/explore");
  await pick(page);
  const { claimed, observed } = example;
  const body = panel(page);
  const has = (selector, text) => body.locator(selector).filter({ hasText: text }).first().waitFor();
  await has(".pair-record", `${tonnes(claimed.value)}t`);
  await has(".pair-instrument", `${tonnes(observed.value)}t`);
  await has(".instrument-note", `${tonnes(observed.lo)} to ${tonnes(observed.hi)}`);
  await body.getByText("Consistent with reported").first().waitFor();
  await body.getByRole("button", { name: "Table" }).last().click();
  for (const [year, value] of data("register/sites/12.json")[site.id].nox.slice(-3)) {
    await body.getByRole("row", { name: new RegExp(`${year}.*${tonnes(value)}`) }).waitFor();
  }

  await page.goBack();
  await body.waitFor({ state: "detached" });
  assert.equal(address(page), "/explore?m=pollution-hunter");
  await page.goForward();
  await body.waitFor();
  assert.equal(address(page), FACILITY);
  await page.keyboard.press("Escape");
  await body.waitFor({ state: "detached" });

  // A result that failed its quality checks never shows a number.
  await page.goto(`${origin}/explore?m=pollution-hunter&f=${unclear.subject.id}`);
  const other = panel(page, unclear.subject.display_name ?? unclear.subject.name);
  await other.getByText("Inconclusive").first().waitFor();
  assert.equal(await other.locator(".pair-instrument").count(), 0);
});

test("the reports download with the right figures", async (t) => {
  const page = await open(t, SITE, { acceptDownloads: true });
  const report = async (from) => {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      from.getByRole("button", { name: "Download report" }).click(),
    ]);
    return { name: download.suggestedFilename(), text: pdfText(readFileSync(await download.path())) };
  };
  const { claimed, observed } = example;
  const expected = [
    site.name,
    `Reported for ${example.period.label} ${tonnes(claimed.value)}`,
    `Satellite estimate for ${example.period.label} ${tonnes(observed.value)}`,
    `95% interval ${tonnes(observed.lo)} to ${tonnes(observed.hi)} t`,
    `Reported for ${site.year_co2} ${tonnes(site.co2_t)}`,
    "Consistent with reported",
  ];
  const fromSite = await report(page.locator(".site-actions"));
  assert.match(fromSite.name, new RegExp(`^orbyt-site-report-.*${site.id}-\\d{4}-\\d\\d-\\d\\d\\.pdf$`));
  for (const words of expected) assert.ok(fromSite.text.includes(words), `"${words}" in ${fromSite.text}`);

  await page.goto(origin + FACILITY);
  assert.deepEqual(await report(panel(page)), fromSite, "the panel gives the same report");

  await page.goto(`${origin}/explore?m=pollution-hunter&f=${unclear.subject.id}`);
  const { text } = await report(panel(page, unclear.subject.display_name ?? unclear.subject.name));
  assert.ok(text.includes(`${tonnes(sites.find((s) => s.ph_id === unclear.subject.id).nox_t)} t Satellite estimate Inconclusive`), text);
  assert.doesNotMatch(text, /Satellite estimate for|95% interval \d/);
});

const ROTTERDAM = { latitude: 51.9225, longitude: 4.47917 };
/** The largest NOx report within 50 km for the register's latest year, worked out without the page's code. */
function largestNear({ latitude, longitude }) {
  const rad = Math.PI / 180;
  const km = (s) =>
    6371 * Math.acos(Math.min(1, Math.sin(latitude * rad) * Math.sin(s.lat * rad) +
      Math.cos(latitude * rad) * Math.cos(s.lat * rad) * Math.cos((s.lon - longitude) * rad)));
  return sites
    .filter((s) => s.lat !== null && s.nox_t !== null && s.year_nox === register.latest_year && km(s) <= 50)
    .sort((a, b) => b.nox_t - a.nox_t)[0];
}

test("near me finds the largest sites around a town, and Back returns to the town before", async (t) => {
  const page = await open(t, "/near");
  const field = page.getByRole("combobox", { name: "Your town" });
  const visit = async (typed, option) => {
    await field.fill(typed);
    await page.getByRole("option", { name: option }).first().click();
    await page.getByText(new RegExp(`within 50 km of ${typed}`)).waitFor();
  };
  await visit("Rotterdam", /^Rotterdam.*Netherlands/);
  assert.equal(address(page), TOWN);
  const top = largestNear(ROTTERDAM);
  const answer = await page.locator(".near-answer").innerText();
  assert.ok(answer.includes(top.name) && answer.includes(`${tonnes(top.nox_t)} t`), answer);
  await page.getByRole("radio", { name: "25 km" }).check();
  await page.getByText(/within 25 km of Rotterdam/).waitFor();
  assert.equal(address(page), `${TOWN}&r=25`);
  await page.getByRole("radio", { name: "50 km" }).check();
  await visit("Katowice", /^Katowice/);
  await page.goBack();
  await page.getByText(/within 50 km of Rotterdam/).waitFor();
  await page.goForward();
  await page.getByText(/within 50 km of Katowice/).waitFor();
});

test("a location is only asked for on request, and never leaves the browser", async (t) => {
  // Counts the questions to the device, whatever the answer is.
  const watch = (page) =>
    page.addInitScript(() => {
      window.asked = 0;
      const ask = Geolocation.prototype.getCurrentPosition;
      Geolocation.prototype.getCurrentPosition = function (...rest) {
        window.asked += 1;
        return ask.apply(this, rest);
      };
    });
  /** After the button is pressed the page may fetch its own files and nothing else. */
  const checkSilence = async (page, from) => {
    await page.waitForLoadState("networkidle");
    for (const request of page.requests.slice(from)) {
      assert.equal(request.method(), "GET", request.url());
      assert.match(request.url(), new RegExp(`^${origin}/(data|assets)/[^?#]+$`));
    }
    const kept = await page.evaluate(() =>
      JSON.stringify([location.href, history.state, document.cookie, { ...localStorage }, { ...sessionStorage }]));
    assert.doesNotMatch(kept, /51\.9|4\.4/);
    assert.equal(address(page), "/near");
  };
  const button = (page) => page.getByRole("button", { name: "Use my location" });

  await t.test("refused", async (t) => {
    const page = await open(t, "/near", { permissions: [] });
    await watch(page);
    await page.reload();
    await page.getByText(LEAD).waitFor();
    assert.equal(await page.evaluate(() => window.asked), 0, "asked before the button was pressed");
    const from = page.requests.length;
    await button(page).click();
    await page.getByRole("alert").filter({ hasText: "Location is switched off for this site" }).waitFor();
    assert.equal(await page.evaluate(() => window.asked), 1);
    await checkSilence(page, from);
    await page.getByRole("combobox", { name: "Your town" }).fill("Rotterdam"); // the way on still works
    await page.getByRole("option", { name: /^Rotterdam/ }).first().click();
    await page.getByText(/within 50 km of Rotterdam/).waitFor();
    assert.equal(await page.getByRole("alert").count(), 0);
  });
  await t.test("allowed", async (t) => {
    const page = await open(t, "/near", { permissions: ["geolocation"], geolocation: { ...ROTTERDAM, accuracy: 1500 } });
    await page.getByText(LEAD).waitFor();
    const from = page.requests.length;
    await button(page).click();
    await page.getByText(/within 50 km of your location/).waitFor();
    assert.ok((await page.locator(".near-answer").innerText()).includes(largestNear(ROTTERDAM).name));
    await checkSilence(page, from);
  });
});

test("nothing is cut off at the side on a 360 px phone", TWO, async (t) => {
  await everyPage(t, async (t, path, arrived) => {
    const page = await open(t, path, { width: 360, height: 740 });
    await arrived(page);
    assert.deepEqual(await cutOff(page), []);
    if (path === FACILITY) {
      await panel(page).getByRole("button", { name: "Table" }).last().click();
      assert.deepEqual(await cutOff(page), [], "with the table");
    }
    if (path === "/about") {
      await page.getByRole("button", { name: "Menu" }).click();
      await page.getByRole("link", { name: "Results" }).first().waitFor();
      assert.deepEqual(await cutOff(page), [], "with the menu");
    }
  });
});

/** Scrolls what moves on this view by most of a screen: the panel, the story or the home screen. */
const scrollOn = (page) =>
  page.evaluate(() => {
    const el = [...document.querySelectorAll(".facility-panel-scroll, .story, .home")].find(
      (s) => !s.closest("[inert]") && s.scrollHeight > s.clientHeight + 4,
    );
    const from = el?.scrollTop;
    el?.scrollBy({ top: el.clientHeight * 0.8, behavior: "instant" });
    return el !== undefined && el.scrollTop > from;
  });

/** In the story, waits until the chapter in the middle of the screen is the one lit up. */
const chapterSettled = (page) =>
  page.waitForFunction(() => {
    if (!document.querySelector(".story")) return true;
    const box = document.querySelector(".story-chapter[data-active=true]")?.getBoundingClientRect();
    return box !== undefined && box.top <= innerHeight * 0.56 && box.bottom >= innerHeight * 0.44;
  });

test("names, focus and contrast", TWO, async (t) => {
  for (const width of [360, 1280]) {
    await everyPage(t, async (t, path, arrived) => {
      const page = await open(t, path, { width, height: 800 });
      await arrived(page);
      // axe-core for names, roles and structure. Contrast is read from the pixels below.
      await page.evaluate(axe.source);
      const { violations, incomplete } = await page.evaluate(() =>
        window.axe.run(document, { rules: { "color-contrast": { enabled: false } } }));
      // "Incomplete" holds what axe cannot settle. A label on an element that may not have one
      // is a name that is never read out, so it counts. The rest is left to a person.
      const wrong = [...violations, ...incomplete.filter((rule) => rule.id === "aria-prohibited-attr")];
      assert.deepEqual(wrong.map((rule) => `${rule.id}: ${rule.nodes.map((n) => n.target).join(", ")}`), []);

      // The first screen has the Earth behind it. The rest of a page is read in one tall picture.
      assert.deepEqual(await faint(page), [], "text too faint");
      if (await page.locator(".page").count()) {
        await page.setViewportSize({ width, height: await page.locator(".page").evaluate((el) => el.scrollHeight) });
        assert.deepEqual(await faint(page), [], "text too faint further down");
        await page.setViewportSize({ width, height: 800 });
      } else {
        while (await scrollOn(page)) {
          await chapterSettled(page);
          assert.deepEqual(await faint(page), [], "text too faint after scrolling");
        }
      }

      const { stops, problems } = await unseenFocus(page);
      assert.deepEqual(problems, []);
      assert.ok(stops >= 5, `Tab only found ${stops} stops`);
    }, (path) => `${path} at ${width} px`);
  }
});

test("a visitor on the keyboard is never left without a focus", async (t) => {
  const page = await open(t, "/");
  await page.locator(".home-check[data-ready]").waitFor();
  const follow = async (locator) => {
    await locator.focus();
    await page.keyboard.press("Enter");
  };
  /** Waits until the focus is on, or inside, what has just opened. */
  const lands = (selector) =>
    page.waitForFunction((s) => document.activeElement?.matches(s), selector, { timeout: 3000 })
      .catch(async () => assert.fail(`${address(page)}: focus is on ${await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80))}, not ${selector}`));
  const globe = "main, .maplibregl-canvas";
  await follow(page.locator(".home-actions").getByRole("link", { name: "Explore the globe" }));
  await lands(globe);
  await page.goBack();
  await lands(".home");
  await follow(page.locator(".home-check"));
  await lands(".facility-panel");
  await page.keyboard.press("Escape");
  await lands(globe);
  await follow(page.locator(".site-links").getByRole("link", { name: "About" }));
  await lands("h1");
  await follow(page.locator(".page").getByRole("link", { name: "Back to the start" }));
  await lands(".home");
  await follow(page.locator(".home-actions").getByRole("link", { name: "Check a company" }));
  await lands("input");
  await page.getByRole("combobox").fill(site.name);
  await page.getByRole("option", { name: site.name }).first().waitFor();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await lands("h1");
});
