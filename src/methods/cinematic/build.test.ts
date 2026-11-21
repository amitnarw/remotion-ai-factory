import { test } from "node:test";
import assert from "node:assert/strict";
import { cinematicScript, composeCinematicHtml, type CinematicBuildOptions } from "./build";
import { coastBlock } from "./scene/coast-shots";
import { frameFor } from "./frame";

function options(over: Partial<CinematicBuildOptions> = {}): CinematicBuildOptions {
  const block = coastBlock(6, "Test Film");
  return {
    outDir: "unused",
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

test("the kit is concatenated in the only order that works", () => {
  const js = cinematicScript();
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

  assert.match(html, /window\.__ready = true/);
  assert.ok(html.includes('<canvas id="c" width="1080" height="1920">'));
  assert.ok(!/<audio\s+[a-z]/i.test(html), "no audio element");
  assert.ok(!/getElementById\(['"]snd['"]\)/.test(html), "no sound player hooks");
});

test("a scene string can never close the script tag early", () => {
  const block = coastBlock(6);
  const shots = block.shots.map((s) => ({ ...s, name: `${s.name}</script><script>alert(1)` }));
  const html = composeCinematicHtml(options({ shots }));
  // Exactly the two real closers around the data and kit scripts.
  assert.equal((html.match(/<\/script>/g) ?? []).length, 2);
  assert.ok(html.includes("<\\/script><script>alert(1)"), "the literal is escaped, not dropped");
});

test("the page is self-contained and silent", () => {
  const html = composeCinematicHtml(options());
  assert.ok(html.includes("<style>"));
  assert.ok(html.includes("window.renderAt(t)") || html.includes("function renderAt(t)"));
  assert.ok(!/new Audio\(|AudioContext|<audio\s+[a-z]|\.wav["']|\.mp3["']/i.test(html), "no embedded sound path");
});
