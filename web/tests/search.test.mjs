// The search over the published register lookup. Run with: npm test
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { buildIndex, editDistance, fold, outsideRegister, search } from "../src/check/search.ts";

const { rows, columns, other_names } = JSON.parse(
  await readFile(new URL("../public/data/v1/register/index.json", import.meta.url), "utf8"),
);
const sites = rows.map((row) => Object.fromEntries(columns.map((c, i) => [c, row[i]])));
const index = buildIndex({ sites, other_names });
const all = (q) => search(index, q).groups.flatMap((g) => g.sites);
const group = (q, kind) => search(index, q).groups.find((g) => g.kind === kind)?.sites ?? [];

test("fold drops accents, case, dots and other alphabets", () => {
  assert.equal(fold("Bełchatów"), "belchatow");
  assert.equal(fold("Θήρα"), "thira");
  assert.equal(fold("Ковачево"), "kovachevo");
  assert.equal(fold("Бели извор"), "beli izvor");
  assert.equal(fold("PPC S.A. - AES"), "ppc sa aes");
});

test("a power station is found with or without accents, by typo and by its register name", () => {
  for (const q of ["Bełchatów", "belchatow", "BELCHATOW POWER PLANT", "belchatwo", "pge belchat"]) {
    assert.ok(all(q).some((s) => s.name === "Bełchatów Power Station"), q);
  }
  assert.equal(search(index, "belchatow").close, false);
  assert.equal(search(index, "belchatwo").close, true);
});

test("a company name lists every site with that word in the name, and only those", () => {
  const named = group("holcim", "name");
  assert.ok(named.length >= 12);
  for (const s of named) assert.match(fold(`${s.name} ${other_names[s.id] ?? ""}`), /holcim/);
  // A short word is not looked for inside longer ones: "Verwertung" is not RWE.
  for (const s of all("rwe")) assert.match(fold(`${s.name} ${other_names[s.id] ?? ""}`), /\brwe/);
});

test("cities and countries work, by their English names too", () => {
  assert.ok(group("dublin", "city").length + group("dublin", "name").length >= 5);
  assert.equal(group("ireland", "country").length, sites.filter((s) => s.country === "IE").length);
  assert.ok(all("cologne").every((s) => /k(ö|oe)ln/i.test(`${s.city} ${s.name}`)));
  assert.ok(all("koeln").length > 0);
  assert.ok(all("holcim germany").every((s) => s.country === "DE"));
});

test("every site can be found by its own name", () => {
  const lost = sites.filter((s) => fold(s.name).length > 1 && !all(s.name).some((r) => r.id === s.id));
  assert.deepEqual(lost.map((s) => s.name), []);
});

test("nonsense finds nothing, and one letter does not search", () => {
  assert.equal(search(index, "zzqxkv").total, 0);
  assert.equal(search(index, "Drax").total, 0);
  assert.ok(all("moneypont").some((s) => /Moneypoint/.test(s.name)));
  assert.deepEqual(search(index, "a").tokens, []);
  assert.deepEqual(search(index, "  ").tokens, []);
});

test("countries outside the register get their reason", () => {
  assert.match(outsideRegister("Drax UK"), /2019/);
  assert.equal(outsideRegister("Holcim"), null);
});

test("edit distance counts a swap as one", () => {
  assert.equal(editDistance("belchatwo", "belchatow", 2), 1);
  assert.equal(editDistance("abc", "xyz", 1), 2);
});
