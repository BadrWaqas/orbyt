import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("CORRECTIONS.md holds the same entries as the corrections page", async () => {
  const page = await readFile(new URL("../src/app/CorrectionsBody.tsx", import.meta.url), "utf8");
  const file = await readFile(new URL("../../CORRECTIONS.md", import.meta.url), "utf8");
  const dates = [...page.matchAll(/^    date: "([\d-]+)"/gm)].map((m) => m[1]);
  assert.ok(dates.length > 0);
  assert.deepEqual([...file.matchAll(/^## ([\d-]{10})/gm)].map((m) => m[1]), dates);
  const numbers = (text) => new Set(text.match(/\d[\d,]*(?= t\b)/g));
  assert.deepEqual(numbers(file), numbers(page));
});
