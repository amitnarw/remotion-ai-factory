import { test } from "node:test";
import assert from "node:assert/strict";
import { cinematicScript, composeCinematicHtml, type CinematicBuildOptions } from "./build";
import { coastBlock } from "./scene/coast-shots";
import { deepBlock } from "./scene/deep-shots";
import { frameFor } from "./frame";

function options(over: Partial<CinematicBuildOptions> = {}): CinematicBuildOptions {
  const block = coastBlock(6, "Test Film");
  return {
    outDir: "unused",
    scene: "coast",
    title: "Test Film",
    width: 1080,
    height: 1920,
    fps: 30,
    duration: 6,
    shots: block.shots,
    cues: block.cues,
    ...over,
  };
}

const DEEP_ITEMS = [
  { label: "Recreational dive limit", value: 40 },
  { label: "Deepest scuba dive", value: 332 },
  { label: "Burj Khalifa", value: 828 },
  { label: "Titanic wreck", value: 3800 },
  { label: "Mount Everest", value: 8849 },
  { label: "Challenger Deep", value: 10935 },
];

function deepOptions(over: Partial<CinematicBuildOptions> = {}): CinematicBuildOptions {
  const block = deepBlock(DEEP_ITEMS, 30);
  return {
    outDir: "unused",
    scene: "deep",
    title: "How deep is the ocean?",
    width: 1080,
    height: 1920,
    fps: 30,
    duration: 30,
    shots: block.shots,
    cues: block.cues,
    ...over,
  };
}

test("the kit is concatenated in the only order that works", () => {
  const js = cinematicScript("coast");
  const at = (name: string) => js.indexOf(`// ===== ${name}`);
  for (const before of ["00_core.js", "01_ink.js", "02_paint.js", "03_shapes.js", "04_kit.js", "90_design.js", "20_coast.js"]) {
    assert.ok(at(before) >= 0, `${before} is in the bundle`);
  }
  assert.ok(at("00_core.js") < at("20_coast.js"), "the kit loads before the stage");
  assert.ok(at("20_coast.js") < at("99_main.js"), "99_main starts the page last");
  assert.ok(js.includes("window.renderAt = renderAt"), "the page contract is exported");
});

test("film.html injects VIDEO, BEATS, SHOTS and FRAME before the kit", () => {
  const html = composeCinematicHtml(options());
  const dataAt = html.indexOf("window.VIDEO=");
  const kitAt = html.indexOf("// ===== 00_core.js");
  assert.ok(dataAt >= 0 && dataAt < kitAt, "data comes before the kit");

  assert.match(html, /window\.VIDEO=\{[^}]*"width":1080/);
  assert.match(html, /window\.VIDEO=\{[^}]*"height":1920/);
  assert.match(html, /window\.BEATS=\{/);
  assert.match(html, /window\.SHOTS=\[/);
  assert.match(html, /window\.FRAME=\{/);

  const frame = frameFor(1080, 1920);
  const injected = JSON.parse(html.slice(html.indexOf("window.FRAME=") + "window.FRAME=".length, html.indexOf(";</script>", html.indexOf("window.FRAME="))));
  assert.equal(injected.scale, frame.scale);
  assert.equal(injected.vw, frame.vw);
  assert.equal(injected.x0, frame.x0);

  // A coast film has no depth gauge at all.
  assert.ok(!html.includes("window.DEEP_GAUGE="), "no gauge in a coast build");

  assert.match(html, /window\.__ready = true/);
  assert.ok(html.includes('<canvas id="c" width="1080" height="1920">'));
  assert.ok(!/<audio\s+[a-z]/i.test(html), "no audio element");
  assert.ok(!/getElementById\(['"]snd['"]\)/.test(html), "no sound player hooks");
});

test("a scene string can never close the script tag early", () => {
  const block = coastBlock(6);
  const shots = block.shots.map((s) => ({ ...s, name: `${s.name}</script><script>alert(1)` }));
  const html = composeCinematicHtml(options({ shots }));
  // Data, kit and overlay script closers.
  assert.equal((html.match(/<\/script>/g) ?? []).length, 3);
  assert.ok(html.includes("<\\/script><script>alert(1)"), "the literal is escaped, not dropped");
});

test("the page is self-contained and silent", () => {
  const html = composeCinematicHtml(options());
  assert.ok(html.includes("<style>"));
  assert.ok(html.includes("window.renderAt(t)") || html.includes("function renderAt(t)"));
  assert.ok(!/new Audio\(|AudioContext|<audio\s+[a-z]|\.wav["']|\.mp3["']/i.test(html), "no embedded sound path");
});

test("a deep film bundles only the deep stage", () => {
  const js = cinematicScript("deep");
  assert.ok(js.includes("// ===== 21_deep.js"), "the deep stage is bundled");
  assert.ok(!js.includes("// ===== 20_coast.js"), "the coast stage is NOT bundled");
  assert.ok(js.includes("deepCam("), "the deep drawing code is present");
  assert.ok(!js.includes("function strawHat("), "no coast hat drawing function");
  assert.ok(!js.includes("// ===== 90_design.js"), "no coast design sheet in a deep build");
});

test("the deep stage strokes one axis from the surface to the deepest tick", () => {
  const js = cinematicScript("deep");
  assert.match(js, /moveTo\(G\.x, G\.top\)/, "the axis starts at the surface end");
  assert.match(js, /lineTo\(G\.x, G\.bottom\)/, "the axis runs to the deepest tick");
  assert.match(js, /metres < ticks\[0\]\.metres\) return G\.top/, "a 0 m reading pins to the axis top");
});

test("a coast film bundles only the coast stage", () => {
  const js = cinematicScript("coast");
  assert.ok(js.includes("// ===== 20_coast.js"), "the coast stage is bundled");
  assert.ok(!js.includes("// ===== 21_deep.js"), "the deep stage is NOT bundled");
  assert.ok(!js.includes("deepCam("), "no deep camera helper");
  assert.ok(js.includes("// ===== 90_design.js"), "the coast design sheet is bundled");
});

test("an unknown stage is refused", () => {
  assert.throws(() => cinematicScript("meadow" as never), /unknown cinematic stage/);
});

test("a deep build injects DEEP_GAUGE before FRAME", () => {
  const html = composeCinematicHtml(deepOptions());
  assert.match(html, /window\.DEEP_GAUGE={"width":1080/);
  const gaugeAt = html.indexOf("window.DEEP_GAUGE=");
  const frameAt = html.indexOf("window.FRAME=");
  assert.ok(gaugeAt >= 0 && gaugeAt < frameAt, "DEEP_GAUGE injected before FRAME");
  const shots = JSON.parse(
    html.slice(
      html.indexOf("window.SHOTS=") + "window.SHOTS=".length,
      html.indexOf(";window.CAPTIONS="),
    ),
  ) as Array<{ name: string }>;
  assert.deepEqual(
    shots.map((s) => s.name),
    ["surface", "stop-1", "stop-2", "stop-3", "stop-4", "stop-5", "stop-6", "column"],
  );
});
