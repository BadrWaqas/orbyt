// The Crete story against the published data. If this fails, the story's words need a new look
// before the data goes out. Run with: npm test
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { creteFacts, OTHER_FINDING, PLANT_FINDING } from "../src/crete/facts.ts";
import type { FindingDetail } from "../src/data/types.ts";

const read = async (id: string): Promise<FindingDetail> =>
  JSON.parse(
    await readFile(new URL(`../public/data/v1/pollution-hunter/finding/${id}.json`, import.meta.url), "utf8"),
  );
const plant = await read(PLANT_FINDING);
const other = await read(OTHER_FINDING);

test("the published data still tells the story", () => {
  const f = creteFacts(plant, other);
  assert.ok(f, "the story no longer holds");
  assert.deepEqual(f.reported, { year: 2024, value: 7600 });
  assert.deepEqual(f.annual, { value: 10519, lo: 9015, hi: 12554, upTo: "2024-12", days: 260 });
  assert.deepEqual(f.before, { value: 10104, lo: 8150, hi: 12278, upTo: "2025-04" });
  assert.deepEqual(f.last, { value: 4060, lo: 3117, hi: 5342, upTo: "2025-08" });
  assert.equal(f.earlierGap, 5);
  assert.deepEqual(f.steady, { min: 10104, max: 11683, lo: 8120, hi: 14398 });
  assert.deepEqual(f.after, { count: 14, badFit: 14, weakSignal: 11, daysMin: 229, daysMax: 254 });
  assert.equal(f.monthsBefore, 8);
  assert.equal(f.other.annual.value, 5838);
  assert.equal(f.other.low.value, 4264);
  assert.equal(f.other.failed, 6);
  assert.equal(f.other.latest.value, 6034);
});

test("the story is withdrawn when a later window passes again", () => {
  const rolling = plant.rolling!.map((w, i, all) =>
    i === all.length - 1 ? { ...w, passed: true, value: 9000, lo: 8000, hi: 10000, gates_failed: [] } : w,
  );
  assert.equal(creteFacts({ ...plant, rolling }, other), null);
});
