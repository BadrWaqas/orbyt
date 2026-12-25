// The numbers behind the drawer's diagrams, for every facility with an estimate. Run with: npm test
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { intervals, spread } from "../src/data/methodDiagram.ts";

const json = async (path) =>
  JSON.parse(await readFile(new URL(`../public/data/v1/pollution-hunter/${path}`, import.meta.url), "utf8"));
const { findings } = await json("findings.json");
const measured = findings.filter((f) => f.observed);

test("the wide interval holds the narrow one, and both hold the estimate", () => {
  assert.ok(measured.length > 0);
  for (const f of measured) {
    const { sampling, full } = intervals(f);
    assert.ok(sampling.lo <= f.observed.value && f.observed.value <= sampling.hi, f.id);
    assert.equal(full === null, f.validation_site === true, f.id);
    if (full) assert.ok(full.lo < sampling.lo && full.hi > sampling.hi, f.id);
  }
  assert.equal(intervals(findings.find((f) => !f.observed)), null);
});

test("every facility with an estimate has the data for all five diagrams", async () => {
  for (const f of measured) {
    const { evidence, profile, days } = await json(`finding/${f.id}.json`);
    assert.ok(evidence.stack_image && evidence.flipbook, f.id);
    assert.equal(days.length, evidence.stack.n_days, f.id);
    assert.equal(profile.t_h.length, profile.fit_mol_s.length, f.id);
    assert.equal(spread(days.filter((d) => d.frame !== null), 8).length, 8, f.id);
  }
});

test("a spread starts at the first item, keeps the order and never repeats", () => {
  assert.deepEqual(spread([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 5), [0, 2, 4, 6, 8]);
  assert.deepEqual(spread([1, 2], 8), [1, 2]);
  assert.deepEqual(spread([], 8), []);
});
