import assert from "node:assert/strict";
import { test } from "node:test";

import { facing, paintRows, projector, type Pictures, type View } from "../src/earth/paint.ts";

const view: View = { cx: 100, cy: 80, radius: 50, lon: 26, lat: 35 };

test("the place a view is centred on lands in the middle of the disc", () => {
  const at = projector(view)(26, 35);
  assert.ok(Math.abs(at.x - 100) < 1e-6 && Math.abs(at.y - 80) < 1e-6);
  assert.ok(Math.abs(at.z - 1) < 1e-6);
});

test("north is up, east is right, and the far side is behind", () => {
  const project = projector(view);
  assert.ok(project(26, 45).y < 80);
  assert.ok(project(36, 35).x > 100);
  assert.ok(project(-154, -35).z < -0.99);
});

test("facing puts the place below the middle of the disc", () => {
  const at = projector({ ...view, ...facing(26, 35, 0.4) })(26, 35);
  assert.ok(Math.abs(at.x - 100) < 1e-6);
  assert.ok(Math.abs(at.y - (80 + 0.4 * 50)) < 1e-6);
});

test("the picture is the Earth inside the disc and nothing far outside it", () => {
  const grey = 0xff404040;
  const pictures: Pictures = {
    day: { width: 4, height: 2, pixels: new Uint32Array(8).fill(grey) },
    night: [{ z: 2, x: 0, y: 0, size: 8, pixels: new Uint32Array(64).fill(grey) }],
  };
  const image = { width: 200, height: 160, data: new Uint8ClampedArray(200 * 160 * 4) } as ImageData;
  paintRows(image, view, pictures, 1, 0, 160);
  const pixel = (x: number, y: number) => [...image.data.subarray((y * 200 + x) * 4, (y * 200 + x) * 4 + 4)];
  assert.equal(pixel(100, 80)[3], 255);
  assert.ok(pixel(100, 80)[0] >= 0x3f);
  assert.deepEqual(pixel(1, 1), [0, 0, 0, 0]);
});
