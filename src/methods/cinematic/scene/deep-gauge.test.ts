import { test } from "node:test";
import assert from "node:assert/strict";
import { deepGauge, gaugeYFromTicks } from "./deep-gauge";
import { SAFE_AREA } from "../../../generator/layout";

function expectAspect(width: number, height: number) {
  const g = deepGauge(width, height);
  const shape: "portrait" | "square" | "landscape" =
    height > width * 1.1 ? "portrait" : width > height * 1.1 ? "landscape" : "square";
  const safe = SAFE_AREA[shape];
  const unit = Math.min(width, height) / 1080;

  test(`deepGauge ${width}x${height} geometry`, () => {
    assert.equal(g.width, width);
    assert.equal(g.height, height);
    assert.equal(g.unit, unit);

    // x sits in the left safe band.
    assert.ok(g.x >= safe.left * width - 0.01, `x ${g.x} below safe left ${safe.left * width}`);
    assert.ok(g.x < width / 2, `x ${g.x} should be left of centre`);

    // top and bottom.
    assert.ok(g.top >= safe.top * height - 0.01, `top ${g.top} below safe top`);
    assert.ok(g.bottom <= 0.61 * height, `bottom ${g.bottom} too low (captions overlap)`);

    // ticks.
    assert.equal(g.ticks.length, 6);
    for (let i = 1; i < g.ticks.length; i++) {
      assert.ok(g.ticks[i].y > g.ticks[i - 1].y, `tick ${i} not below tick ${i - 1}`);
    }
    // first tick (40 m) is below top on the log axis; last tick (10 935 m) is at bottom.
    assert.ok(g.ticks[0].y > g.top, `first tick ${g.ticks[0].y} not below top ${g.top}`);
    assert.ok(Math.abs(g.ticks[g.ticks.length - 1].y - g.bottom) < 0.01, `last tick ${g.ticks[g.ticks.length - 1].y} != bottom ${g.bottom}`);

    // minimum gap between adjacent ticks (anti-collision).
    const minGap = Math.max(18 * unit, g.tickFont * 1.4);
    for (let i = 1; i < g.ticks.length; i++) {
      const gap = g.ticks[i].y - g.ticks[i - 1].y;
      assert.ok(gap >= minGap - 0.01, `gap ${gap} below minGap ${minGap} between ticks ${i - 1} and ${i}`);
    }

    // labels are non-empty and monotone in depth.
    const metres = g.ticks.map((t) => t.metres);
    for (let i = 1; i < metres.length; i++) {
      assert.ok(metres[i] > metres[i - 1], "tick depths not increasing");
    }
  });

  test(`deepGauge ${width}x${height} labels`, () => {
    assert.equal(g.ticks[0].label, "40 m");
    assert.equal(g.ticks[1].label, "332 m");
    assert.equal(g.ticks[2].label, "828 m");
    assert.equal(g.ticks[3].label, "3.8k m");
    assert.equal(g.ticks[4].label, "8.8k m");
    assert.equal(g.ticks[5].label, "10.9k m");
  });

  return g;
}

const g169 = expectAspect(1920, 1080);
const g916 = expectAspect(1080, 1920);
const g45 = expectAspect(1080, 1350);

test("gaugeYFromTicks exact at each tick", () => {
  for (const t of g916.ticks) {
    assert.ok(Math.abs(gaugeYFromTicks(g916.ticks, t.metres) - t.y) < 0.01, `not exact at ${t.metres}`);
  }
});

test("gaugeYFromTicks monotone between ticks", () => {
  const ys = g916.ticks.map((t) => gaugeYFromTicks(g916.ticks, t.metres));
  for (let i = 1; i < ys.length; i++) {
    assert.ok(ys[i] > ys[i - 1], "not monotone");
  }
  // between 828 and 3800, intermediate value lies between.
  const mid = gaugeYFromTicks(g916.ticks, 2000);
  assert.ok(mid > gaugeYFromTicks(g916.ticks, 828) && mid < gaugeYFromTicks(g916.ticks, 3800));
});

test("gaugeYFromTicks clamps outside range", () => {
  assert.equal(gaugeYFromTicks(g916.ticks, 1), gaugeYFromTicks(g916.ticks, 40));
  assert.equal(gaugeYFromTicks(g916.ticks, 1000000), gaugeYFromTicks(g916.ticks, 10935));
});

test("a 0 m marker rides the axis top, not the 40 m tick", () => {
  for (const g of [g916, g45, g169]) {
    // The 40 m tick is meaningfully below the surface end of the axis.
    assert.ok(g.ticks[0].y > g.top, `40 m tick ${g.ticks[0].y} sits at the axis top ${g.top}`);
    // Passed the axis top, a surface reading pins there instead of clamping
    // onto the first tick — the v4 collision put "0 m" and "40 m" on one row.
    assert.equal(gaugeYFromTicks(g.ticks, 0, g.top), g.top);
    assert.equal(gaugeYFromTicks(g.ticks, 1, g.top), g.top);
    // The 40 m row itself is untouched, so its own label still prints.
    assert.equal(gaugeYFromTicks(g.ticks, 40, g.top), g.ticks[0].y);
  }
});

test("the readout clears the surface marker at the axis top", () => {
  for (const g of [g916, g45, g169]) {
    assert.ok(
      g.readoutY + g.readoutFont * 0.5 < g.top,
      `readout bottom ${g.readoutY + g.readoutFont * 0.5} runs into the axis top ${g.top}`,
    );
  }
});

test("mean depth 3700 lies between 828 and 3800 tick ys", () => {
  const y3700 = gaugeYFromTicks(g916.ticks, 3700);
  const y828 = gaugeYFromTicks(g916.ticks, 828);
  const y3800 = gaugeYFromTicks(g916.ticks, 3800);
  assert.ok(y3700 > y828 && y3700 < y3800, `3700m y=${y3700} not between 828m=${y828} and 3800m=${y3800}`);
});

test("gauge geometry is stable across aspects (x scales with short side)", () => {
  // 1080x1920 and 1080x1350 share the same short side -> same x and unit.
  assert.equal(g916.unit, g45.unit);
  assert.equal(g916.x, g45.x);
  // 1920x1080 has short side 1080 too but landscape safe area -> different x.
  assert.equal(g169.unit, g916.unit);
});

test("labels never share a column: tick labels left, marker label right", () => {
  for (const g of [g916, g45, g169]) {
    // tick labels are right-aligned and end left of the axis
    assert.ok(g.labelX < g.x, `labelX ${g.labelX} must sit left of the axis ${g.x}`);
    // the marker label starts past the end of the tick line
    assert.ok(g.markerTextX > g.x + g.tickLen, `markerTextX ${g.markerTextX} overlaps the tick line`);
    // the tick label cannot reach the marker label: the axis plus tick line is between them
    assert.ok(g.markerTextX - g.tickLen - g.x > 0, "axis gap is positive");
  }
});

test("the readout sits above the first tick, not on top of it", () => {
  for (const g of [g916, g45, g169]) {
    assert.ok(g.readoutY < g.top, `readoutY ${g.readoutY} must be above the axis top ${g.top}`);
    assert.ok(g.headerY < g.readoutY, `headerY ${g.headerY} must be above the readout`);
  }
});

test("the scale stays clear of the caption block", () => {
  // The caption block on 9:16 is centred at 65.5% and is ~84 px tall, so its
  // top edge is a little above 63%. The axis must end above that.
  for (const g of [g916, g45]) {
    assert.ok(g.bottom < 0.63 * g.height, `bottom ${g.bottom} runs into the captions`);
  }
});
