// What the globe does with a new window size. Run with: npm test
import assert from "node:assert/strict";
import { test } from "node:test";

import { zoomAfterResize } from "../src/globe/refit.ts";

test("a globe seen whole keeps its share of the window, both ways round", () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
  const turned = zoomAfterResize(0.85, 0.85, -0.4, 0.4);
  near(turned, -0.4);
  near(zoomAfterResize(turned, -0.4, 0.85, 0.4), 0.85);
  near(zoomAfterResize(1.05, 0.85, -0.4, 0.4), -0.2);
});

test("a camera close in keeps the scale of its map", () => {
  assert.equal(zoomAfterResize(7.5, 0.85, -0.4, 0.4), 7.5);
});
