import { test } from "node:test";
import assert from "node:assert/strict";
import { ART_H, ART_W, artToScreen, focusForAspect, frameFor, safeBoxVisible } from "./frame";

const near = (a: number, b: number, eps = 1e-9) =>
  assert.ok(Math.abs(a - b) <= eps, `expected ${a} ≈ ${b}`);

test("1920×1080 shows the whole art with no crop", () => {
  const f = frameFor(1920, 1080);
  near(f.scale, 1);
  near(f.vw, 1920);
  near(f.vh, 1080);
  near(f.x0, 0);
  near(f.y0, 0);
  assert.equal(f.artW, ART_W);
  assert.equal(f.artH, ART_H);
  assert.deepEqual(artToScreen(f, 0, 0), { x: 0, y: 0 });
  assert.deepEqual(artToScreen(f, 1920, 1080), { x: 1920, y: 1080 });
  assert.equal(safeBoxVisible(f), true);
});

test("1080×1920 covers with a 607.5×1080 window and crops the sides", () => {
  const f = frameFor(1080, 1920);
  near(f.scale, 1920 / 1080);
  near(f.vw, 607.5);
  near(f.vh, 1080);
  near(f.x0, 656.25);
  near(f.y0, 0);
  assert.equal(f.x0 + f.vw, 1263.75);
  // The safe box is 600 wide; the 9:16 window is 607.5 wide, so it fits.
  assert.equal(safeBoxVisible(f), true);
});

test("1080×1080 covers with a 1080×1080 window centred", () => {
  const f = frameFor(1080, 1080);
  near(f.scale, 1);
  near(f.vw, 1080);
  near(f.vh, 1080);
  near(f.x0, 420);
  near(f.y0, 0);
  assert.equal(safeBoxVisible(f), true);
});

test("1080×1350 covers with an 864×1080 window centred", () => {
  const f = frameFor(1080, 1350);
  near(f.scale, 1.25);
  near(f.vw, 864);
  near(f.vh, 1080);
  near(f.x0, 528);
  near(f.y0, 0);
  // 864 wide cannot hold the 600-wide safe box only if it were off-centre.
  assert.equal(safeBoxVisible(f), true);
});

test("3840×2160 is the 1080p window at twice the pixel density", () => {
  const f = frameFor(3840, 2160);
  near(f.scale, 2);
  near(f.vw, 1920);
  near(f.vh, 1080);
  near(f.x0, 0);
  near(f.y0, 0);
  assert.deepEqual(artToScreen(f, 960, 540), { x: 1920, y: 1080 });
});

test("focus clamps at the art edges instead of showing empty space", () => {
  const topLeft = frameFor(1080, 1920, { x: 0, y: 0 });
  near(topLeft.x0, 0);
  near(topLeft.y0, 0);

  const bottomRight = frameFor(1080, 1920, { x: ART_W, y: ART_H });
  near(bottomRight.x0, ART_W - bottomRight.vw);
  near(bottomRight.y0, 0); // the window is already full height

  const squareRight = frameFor(1080, 1080, { x: ART_W, y: 0 });
  near(squareRight.x0, ART_W - squareRight.vw);
  near(squareRight.y0, 0);

  const squareBottom = frameFor(1080, 1080, { x: 0, y: ART_H });
  near(squareBottom.x0, 0);
  near(squareBottom.y0, ART_H - squareBottom.vh);
});

test("focus moves the window where there is room, and stays inside the art", () => {
  const f = frameFor(1080, 1920, { x: 960, y: 540 });
  near(f.x0, 656.25);
  const left = frameFor(1080, 1920, { x: 700, y: 540 });
  near(left.x0, 700 - left.vw / 2);
  const right = frameFor(1080, 1920, { x: 1200, y: 540 });
  near(right.x0, 1200 - right.vw / 2);
  // Never beyond the art, whatever the focus says.
  assert.ok(left.x0 >= 0 && left.x0 + left.vw <= ART_W);
  assert.ok(right.x0 >= 0 && right.x0 + right.vw <= ART_W);
});

test("focusForAspect is the centre of the visible window", () => {
  for (const [w, h] of [
    [1920, 1080],
    [1080, 1920],
    [1080, 1080],
    [1080, 1350],
    [3840, 2160],
  ]) {
    const f = frameFor(w, h);
    const c = focusForAspect(w, h);
    near(c.x, f.x0 + f.vw / 2);
    near(c.y, f.y0 + f.vh / 2);
  }
});

test("bad sizes are rejected, not silently 1×1", () => {
  assert.throws(() => frameFor(0, 1080), /outW must be a positive number/);
  assert.throws(() => frameFor(1080, Number.NaN), /outH must be a positive number/);
});
