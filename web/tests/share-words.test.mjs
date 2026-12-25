// The text under every shared facility link, from the published data. Run with: npm test
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { shareWords, VERDICT } from "../scripts/share-words.mjs";

const { findings } = JSON.parse(
  await readFile(new URL("../public/data/v1/pollution-hunter/findings.json", import.meta.url), "utf8"),
);

test("an estimate never appears without its interval, in the text or in the picture's description", () => {
  const measured = findings.filter((f) => f.observed);
  assert.ok(measured.length > 0);
  for (const f of measured) {
    const { description, alt } = shareWords(f);
    for (const text of [description, alt]) assert.match(text, /estimate:? [\d,]+ t, 95% sampling interval [\d,]+ to [\d,]+/);
    assert.match(description, /An estimate, not a finding of non-compliance\./);
  }
});

test("an inconclusive site says so, and why there is no number", () => {
  const inconclusive = findings.filter((f) => f.verdict === "inconclusive");
  assert.ok(inconclusive.length > 0);
  for (const f of inconclusive) {
    const { description, alt } = shareWords(f);
    assert.match(description, /Inconclusive, because a quality check failed/);
    assert.match(alt, /satellite check inconclusive/);
  }
});

test("no link promises an estimate that is not planned, and none says a cluster is one facility", () => {
  for (const f of findings) {
    const { title, description, alt } = shareWords(f);
    assert.doesNotMatch(`${title} ${description} ${alt}`, /\byet\b|undefined|null|NaN|\u2014/);
    if (f.claimed?.n_facilities > 1) assert.match(description, new RegExp(`by ${f.claimed.n_facilities} neighbouring sites together`));
    if (f.verdict && f.verdict !== "inconclusive") assert.ok(description.includes(`${VERDICT[f.verdict]}.`));
  }
});

test("a site with a short display name also carries the register's own name", () => {
  const short = findings.filter((f) => f.subject.display_name && !f.validation_site);
  assert.ok(short.length > 0);
  for (const f of short) assert.ok(shareWords(f).description.startsWith(f.subject.name));
});
