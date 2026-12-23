import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import type { RegisterSite } from "../../src/data/register.ts";
import { hrefOf, readAddress } from "../../src/near/address.ts";
import { bearingDeg, distanceKm } from "../../src/near/geo.ts";
import { latestYears, sitesNear, withheldSites } from "../../src/near/nearby.ts";
import { findBySlug, fold, placeSlug, prefixEdits, searchPlaces, unpackPlaces, type PlacesFile } from "../../src/near/places.ts";

const near = (actual: number, expected: number, tolerance: number) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);

// Distances

test("a degree of latitude is a 360th of the Earth's circumference", () => {
  near(distanceKm({ lat: 50, lon: 10 }, { lat: 51, lon: 10 }), (2 * Math.PI * 6371.0088) / 360, 1e-6);
});

test("a degree of longitude shrinks with the cosine of the latitude", () => {
  const atEquator = distanceKm({ lat: 0, lon: 0 }, { lat: 0, lon: 1 });
  near(distanceKm({ lat: 60, lon: 10 }, { lat: 60, lon: 11 }) / atEquator, 0.5, 0.001);
});

test("Dublin to Cork is about 220 km, the same both ways, and zero to itself", () => {
  const dublin = { lat: 53.33, lon: -6.25 };
  const cork = { lat: 51.9, lon: -8.47 };
  near(distanceKm(dublin, cork), 219, 3);
  assert.equal(distanceKm(dublin, cork), distanceKm(cork, dublin));
  assert.equal(distanceKm(dublin, dublin), 0);
});

test("distances and directions work across the 180th meridian", () => {
  near(distanceKm({ lat: 0, lon: 179.5 }, { lat: 0, lon: -179.5 }), 111.2, 0.1);
  near(bearingDeg({ lat: 0, lon: 179.5 }, { lat: 0, lon: -179.5 }), 90, 1e-6);
});

test("bearings point the right way round the compass", () => {
  const o = { lat: 50, lon: 10 };
  near(bearingDeg(o, { lat: 51, lon: 10 }), 0, 1e-6);
  near(bearingDeg(o, { lat: 50, lon: 10.1 }), 90, 0.1);
  near(bearingDeg(o, { lat: 49, lon: 10 }), 180, 1e-6);
  near(bearingDeg(o, { lat: 50, lon: 9.9 }), 270, 0.1);
});

// Search, over the published towns files

const read = (name: string) =>
  JSON.parse(readFileSync(new URL(`../../public/data/v1/places/${name}.json`, import.meta.url), "utf8")) as PlacesFile;
const towns = unpackPlaces(read("towns"));
const all = [...towns, ...unpackPlaces(read("villages"))];
const names = new Intl.DisplayNames(["en"], { type: "region" });
const label = (c: string) => names.of(c) ?? c;
const first = (q: string) => searchPlaces(all, q, label)[0];
const firstId = (q: string) => {
  const m = first(q);
  return m ? `${m.place.name}, ${m.place.country}` : null;
};

test("the files unpack in step: every place has a name, a country and a position in Europe", () => {
  for (const name of ["towns", "villages"]) {
    const file = read(name);
    const count = file.names.split("\n").length;
    assert.equal(file.regions.reduce((n, r) => n + r[2], 0), count);
    for (const column of [file.lat, file.lon, file.rank]) assert.equal(column.length, count);
  }
  assert.ok(all.every((p) => p.name && p.country.length === 2 && p.lat > 27 && p.lat < 81 && p.lon > -64 && p.lon < 56));
});

test("a name is found with or without its accents, and in other spellings", () => {
  assert.equal(firstId("köln"), "Köln, DE");
  assert.equal(firstId("koln"), "Köln, DE");
  assert.equal(firstId("Koeln"), "Köln, DE");
  assert.equal(firstId("lodz"), "Łódź, PL");
  assert.equal(firstId("aarhus"), "Århus, DK");
});

test("a name is found in another language, and the match says so", () => {
  assert.equal(firstId("Cologne"), "Köln, DE");
  assert.equal(first("Cologne").alias, "Cologne");
  assert.equal(first("köln").alias, null);
  assert.equal(firstId("Wien"), "Vienna, AT");
  assert.equal(firstId("Αθήνα"), "Athens, GR");
  assert.equal(firstId("София"), "Sofia, BG");
});

test("a town that matches by its own name does not show a foreign one", () => {
  for (const m of searchPlaces(all, "Dublin", label)) assert.equal(m.alias, null, m.place.name);
});

test("typos are forgiven", () => {
  assert.equal(firstId("Dubiln"), "Dublin, IE");
  assert.equal(firstId("Limmerick"), "Limerick, IE");
  assert.equal(firstId("Roterdam"), "Rotterdam, NL");
  assert.equal(firstId("Katowce"), "Katowice, PL");
});

test("the start of a name is enough, and the larger town comes first", () => {
  assert.equal(firstId("rotte"), "Rotterdam, NL");
  assert.equal(firstId("dub"), "Dublin, IE");
});

test("towns that share a name are all offered, each with a region of its own", () => {
  const found = searchPlaces(all, "Newport", label).filter((m) => m.place.name === "Newport");
  assert.ok(found.length >= 5);
  assert.equal(new Set(found.map((m) => `${m.place.region}|${m.place.country}`)).size, found.length);
});

test("a region or country after the name narrows it down", () => {
  assert.equal(first("Newport, Tipperary").place.country, "IE");
  assert.equal(first("Newport Ireland").place.country, "IE");
  assert.equal(first("Valencia, Spain").place.country, "ES");
  assert.equal(first("Newport, Wales").place.region, "Wales");
  assert.equal(first("Halle, Belgium").place.country, "BE");
});

test("nonsense and single letters find nothing", () => {
  assert.deepEqual(searchPlaces(all, "zzxqwv", label), []);
  assert.deepEqual(searchPlaces(all, "d", label), []);
  assert.deepEqual(searchPlaces(all, " , ", label), []);
});

test("edits count a swap as one and stop at the limit", () => {
  assert.equal(prefixEdits("dubiln", "dublin", 2), 1);
  assert.equal(prefixEdits("limm", "limerick", 1), 1);
  assert.equal(prefixEdits("abcdef", "uvwxyz", 2), 3);
});

test("folding matches the pipeline's", () => {
  assert.equal(fold("Köln"), "koln");
  assert.equal(fold("Koeln"), "koln");
  assert.equal(fold("Århus"), fold("Aarhus"));
  assert.equal(fold("Saint-Denis"), "saint denis");
});

// Addresses

test("every place has an address of its own that leads back to it", () => {
  const slugs = new Map(all.map((p) => [placeSlug(p), p]));
  assert.equal(slugs.size, all.length);
  for (const q of ["Dublin", "Malsch", "Köln", "Newport, Tipperary"]) {
    const { place } = first(q);
    assert.equal(findBySlug(all, placeSlug(place)), place);
  }
  assert.equal(findBySlug(all, "atlantis-ie"), null);
});

test("the example links on the page lead somewhere", () => {
  const page = readFileSync(new URL("../../src/near/NearBody.tsx", import.meta.url), "utf8");
  const examples = [...page.matchAll(/town: "([^"]+)"/g)].map((m) => m[1]);
  assert.equal(examples.length, 3);
  for (const slug of examples) assert.ok(findBySlug(towns, slug), slug);
});

test("an address survives the round trip and ignores nonsense", () => {
  const address = { town: "dublin-ie-dublin-city", radius: 25, gas: "co2" } as const;
  assert.deepEqual(readAddress(hrefOf(address).split("?")[1]), address);
  assert.equal(hrefOf({ town: null, radius: 50, gas: "nox" }), "/near");
  assert.deepEqual(readAddress("?r=9999&gas=lead"), { town: null, radius: 50, gas: "nox" });
});

test("a position cannot get into an address", () => {
  const withPosition = { town: null, radius: 100, gas: "nox", lat: 53.3498, lon: -6.2603 } as const;
  assert.equal(hrefOf(withPosition), "/near?r=100");
});

// Sites around a point. These rows are made up for the tests.

const site = (id: string, over: Partial<RegisterSite>): RegisterSite => ({
  id, name: id, city: null, country: "IE", sector: null, lat: 53, lon: -6,
  year_nox: 2024, nox_t: 100, year_co2: null, co2_t: null, ph_id: null, ...over,
});
const here = { lat: 53, lon: -6 };

test("sites are cut at the radius and sorted by amount", () => {
  const sites = [
    site("small", { lat: 53.1, nox_t: 10 }),
    site("large", { lat: 53.2, nox_t: 900 }),
    site("outside", { lat: 53.3, nox_t: 5000 }),
  ];
  assert.deepEqual(sitesNear(sites, here, 25, "nox").current.map((s) => s.site.id), ["large", "small"]);
  assert.deepEqual(sitesNear(sites, here, 50, "nox").current.map((s) => s.site.id), ["outside", "large", "small"]);
});

test("a site with no report of the gas is left out, and zero reported stays", () => {
  const sites = [site("none", { nox_t: null, year_nox: null }), site("zero", { nox_t: 0 })];
  assert.deepEqual(sitesNear(sites, here, 25, "nox").current.map((s) => s.site.id), ["zero"]);
  assert.deepEqual(sitesNear(sites, here, 25, "co2").current, []);
});

test("sites are current by their own country's latest year", () => {
  const sites = [
    site("ie-now", {}),
    site("ie-old", { year_nox: 2022, nox_t: 9999 }),
    site("cz-now", { country: "CZ", year_nox: 2022 }),
  ];
  assert.equal(latestYears(sites).get("CZ"), 2022);
  const { current, earlier } = sitesNear(sites, here, 25, "nox");
  assert.deepEqual(current.map((s) => s.site.id).sort(), ["cz-now", "ie-now"]);
  assert.deepEqual(earlier.map((s) => s.site.id), ["ie-old"]);
});

test("an old NOx report is not current because it is the country's last one", () => {
  const sites = [site("is", { country: "IS", year_nox: 2007, year_co2: 2022, co2_t: 5 })];
  assert.equal(sitesNear(sites, here, 25, "nox").current.length, 0);
  assert.equal(sitesNear(sites, here, 25, "nox").earlier.length, 1);
  assert.equal(sitesNear(sites, here, 25, "co2").current.length, 1);
});

test("the nearest site is known when the circle is empty", () => {
  const sites = [site("far", { lat: 55 }), site("nearer", { lat: 54 }), site("old", { lat: 53.5, year_nox: 2022 })];
  const { current, nearest } = sitesNear(sites, here, 25, "nox");
  assert.equal(current.length, 0);
  assert.equal(nearest?.site.id, "nearer");
});

test("sites with a withheld location are never placed, only counted", () => {
  const sites = [site("hidden", { lat: null, lon: null }), site("elsewhere", { lat: null, lon: null, country: "IT" })];
  assert.equal(sitesNear(sites, here, 100, "nox").current.length, 0);
  assert.deepEqual(withheldSites(sites, new Set(["IE"]), "nox").map((s) => s.id), ["hidden"]);
});
