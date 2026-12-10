import assert from "node:assert/strict";
import { coverWindowSize, focalToWindow, windowToFocal } from "../src/lib/focal";

const near = (a: number, b: number, eps = 1e-9) =>
  assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

// Landscape image (1672×941 → aspect ~1.777) into a portrait phone (390/844)
const imgAspect = 1672 / 941;
const phone = 390 / 844;

// window size: image wider than viewport → full height, cropped width
const { w, h } = coverWindowSize(imgAspect, phone);
assert.equal(h, 1);
near(w, phone / imgAspect);
assert.ok(w < 0.3, "portrait crop shows less than a third of width");

// focal 50/50 → window centered
const win = focalToWindow({ x: 50, y: 50 }, imgAspect, phone);
near(win.x, (1 - win.w) / 2);
near(win.y, 0);

// focal 0 → left edge visible; focal 100 → right edge
near(focalToWindow({ x: 0, y: 0 }, imgAspect, phone).x, 0);
near(focalToWindow({ x: 100, y: 0 }, imgAspect, phone).x, 1 - win.w);

// round-trip (x only: the crop spans full height, so y is unconstrained → 50)
for (const f of [{ x: 0, y: 0 }, { x: 50, y: 50 }, { x: 100, y: 100 }, { x: 23, y: 77 }]) {
  const win2 = focalToWindow(f, imgAspect, phone);
  const back = windowToFocal(win2.x, win2.y, imgAspect, phone);
  near(back.x, f.x, 1e-6);
  assert.equal(back.y, 50);
}

// full round-trip on both axes when the image is cropped both ways isn't
// possible (cover always keeps one axis full); use a portrait image into a
// landscape viewport — y round-trips, x is unconstrained → 50
for (const f of [{ x: 0, y: 0 }, { x: 30, y: 80 }]) {
  const win2 = focalToWindow(f, 3 / 4, 16 / 10);
  const back = windowToFocal(win2.x, win2.y, 3 / 4, 16 / 10);
  near(back.y, f.y, 1e-6);
  assert.equal(back.x, 50);
}

// portrait image into landscape viewport: crops vertically
const portrait = coverWindowSize(3 / 4, 16 / 10);
assert.equal(portrait.w, 1);
near(portrait.h, (3 / 4) / (16 / 10));

// same aspect → window covers everything; focal is undefined → 50
const sq = focalToWindow({ x: 10, y: 10 }, 1, 1);
assert.equal(sq.w, 1);
assert.equal(sq.h, 1);
assert.equal(windowToFocal(0, 0, 1, 1).x, 50);
assert.equal(windowToFocal(0, 0, 1, 1).y, 50);

// out-of-range window offsets clamp into valid focal range
// (y unconstrained here since the crop spans the full image height)
const clamped = windowToFocal(-0.5, 9, imgAspect, phone);
assert.equal(clamped.x, 0);
assert.equal(clamped.y, 50);
const clamped2 = windowToFocal(9, -0.5, 3 / 4, 16 / 10);
assert.equal(clamped2.x, 50);
assert.equal(clamped2.y, 0);

console.log("focal: all assertions passed");
