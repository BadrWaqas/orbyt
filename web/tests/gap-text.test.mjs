// A US test site is set against its monitors, never against a "reported" figure. Run with: npm test
import assert from "node:assert/strict";
import { test } from "node:test";

import { ratioText } from "../src/data/format.ts";

test("the gap says what it is measured against", () => {
  const r = { value: 1.1, lo: 0.6, hi: 2.3 };
  assert.equal(ratioText(r), "1.1\u00d7 reported (0.6 to 2.3)");
  assert.equal(ratioText(r, "the monitors"), "1.1\u00d7 the monitors (0.6 to 2.3)");
});
