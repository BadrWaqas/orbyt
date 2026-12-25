// The days picked for a still picture of the plume are real days with a frame. Run with: npm test
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { CLEAR_DAYS, clearDayIndex } from "../src/data/clearDays.ts";

const json = async (path) =>
  JSON.parse(await readFile(new URL(`../public/data/v1/pollution-hunter/${path}`, import.meta.url), "utf8"));

test("every picked day has a frame at the story's facility", async () => {
  const { findings, showcase } = await json("findings.json");
  const finding = findings.find((f) => f.subject.id === showcase);
  const { days } = await json(`finding/${finding.id}.json`);
  const frames = days.filter((d) => d.frame !== null).sort((a, b) => a.frame - b.frame);
  for (const date of CLEAR_DAYS) assert.ok(frames.some((d) => d.date === date), date);
  assert.equal(frames[clearDayIndex(frames)].date, CLEAR_DAYS[0]);
});

test("another facility falls back to its first frame", () => {
  assert.equal(clearDayIndex([{ date: "2023-01-01", frame: 0, wind_dir_deg: 0, wind_ms: 3 }]), 0);
  assert.equal(clearDayIndex([]), 0);
});
