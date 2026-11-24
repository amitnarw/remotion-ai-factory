# 24. The animation cookbook — build a stage without rediscovering it

This page is the toolbox, not the story. It holds every constant, rule and
failure that cost a render cycle while building *How deep is the ocean?*, so the
next stage (or the next person, or the next session) starts from here instead of
from an empty file. The story of what happened is in
[23-visual-methods.md](23-visual-methods.md) §15.9.

Read §1, then copy from the section you need; §14 is the sign-off checklist.

---

## 1. The loop, in one command

```powershell
npm run method:check -- --demo depth
```

That renders the stills, renders the clip, muxes the shared soundtrack, runs the
same mastering pass every film gets, and prints PASS/FAIL for duration, picture,
audio stream, integrated loudness, true peak and file size. It exits non-zero if
a check fails, so it can gate a commit.

Options: `--demo sea|depth`, `--run <id>`, `--seconds 30`, `--at 6.5,10.5,...`,
`--scale 0.5`, `--workers 3`, `--skip-clip`, `--skip-stills`.

`--demo` (the sea) is the exact shape of a wizard plan: no `spec.data`, so it
names `sea` in `animation.stage` — the same contract a plan uses. It carries
narration, a bed and two SFX cues, so the gate exercises the whole shared spine,
not just the picture. `--demo depth` exercises the data film. Both are expected
to print all checks PASS.

**No fallback.** A spec renders only the stage its plan named
(`spec.animation.stage`) or the data film its block names (`spec.data.kind`).
There is no keyword match and no default: an unmatched story is refused. A demo
(or a plan) that forgets `animation.stage` fails on purpose — do not "fix" it by
adding a fallback.

The three underlying gates still exist when you want one of them alone:

```powershell
npm run method:stills -- --demo depth --at 6.5,10.5,14.5,18.6,22.6,26.6
npm run method:clip   -- --demo depth --seconds 30 --mux --workers 3
npm run method:check  -- --demo depth --skip-stills
```

**Never play audio.** Judge it by measurement (§11).

---

## 2. What already exists

| Piece | File | What you get |
|---|---|---|
| Browser → PNG → MP4 | `src/methods/animation/renderer.ts` | `renderAnimation`, `stillsAnimation`; headless Chrome with a real GPU |
| Stage choice | `src/methods/animation/stages.ts` | `stageFor`, `stageProblem`, `storyStageProblem`, the closed catalog; a data kind wins, a story plan must name a stage, no fallback |
| Plan choice | `src/generator/pipeline/director.ts` | animation-only `STAGE` prompt block, `stage`/`stageWhy`, one repair then refusal |
| Review | `ui/src/pages/create/PlanStep.tsx` | `Picture: Animation — <label> stage.` plus the summary and the plan's `why` |
| Recipe dispatch | `src/methods/animation/index.ts` | `sceneDataFor`; throws when the spec has no stage |
| Scene host | `src/methods/animation/scene/main.ts` | lights, tone mapping, mount, font wait, `__ready` |
| Drawing kit | `scene/kit.ts` | `seg`, `ease`, `paintTexture`, `radialGlow`, `skySphere`, `sunRig` |
| Shore stage | `scene/sea.ts` + `boat.ts` | reference art direction, one clean subject |
| Dive stage | `scene/depth.ts` | plates, schools, jellies, snow, seabed, camera |
| Overlay | `scene/overlay.ts` | the spec's own captions, shared look |
| HUD | `scene/depth-hud.ts` | counter, pressure, zones, rail, stop label, close card |
| Timeline | `depth-plan.ts` | pure, testable; the only source of on-screen numbers |
| Audio spine | `src/generator/render/soundtrack.ts` | `soundtrackKey`, `muxSoundtrack` |
| Master | `src/generator/audio-master.ts` | `masterAudio`, −14 LUFS / −1 dBTP |
| Demos | `scripts/method-demo.ts` | `seaDemo`, `depthDemo`, `stillTimesForArgs` |
| Gate | `scripts/method-check.ts` | the one command above |

A new stage takes five steps:

1. **The stage** — `scene/<name>.ts` exports `build<Name>(duration, block?)`
   returning `{ scene, camera, update(t) }`. Everything is derived from `t`; no
   `Math.random`, no state that survives a frame.
2. **The catalog** — add it to `stages.ts` with a label, a one-line summary, and
   a note on when to choose it. `stageFor()` reads only the catalog;
   `sceneDataFor()` passes its id as the recipe and throws when a spec names none.
3. **The host** — `scene/main.ts` adds a branch in the `built` IIFE and, if the
   stage shows numbers, mounts its HUD beside `mountDepthHud`. The error string
   there names the recipes that exist; update it.
4. **The demo** — `scripts/method-demo.ts` adds a spec and its still times, so
   `method:check` works with no keys.
5. **The gate** — `npm run method:check -- --demo <name>` until it is green.
   The gate disposes the persistent TTS worker when it finishes. Without that
   it writes `probes.json` and then hangs forever, because the worker's piped
   stdio keeps node alive (measured 2026-11-23: results at 4 min, no exit at 30).

Nothing else is wiring: renderer, captions, fonts, audio and mastering are
shared.

---

## 3. The frame — do not guess this

Camera: `FOV 46`, at `(sin(t·0.24)·0.3, y + 0.7 + settle, 0)`, looking at
`(0.1, y − 2.2, −10)`. That is a 16° downward pitch. On the object plane
`z = −9.5`, a point `h` units above the camera projects to

```
y_cam  = 0.960 h + 2.645
z_cam  = −0.278 h + 9.124
screen = y_cam / (z_cam · tan 23°)      # 1 = top edge, −1 = bottom edge
```

| `h` above camera | where it lands (from top) |
|---|---|
| +1.14 | 0 % — top edge, anything above clips |
| +0.62 | 7 % — the tower's spire |
| 0 | 16 % — eye level / horizon |
| −0.7 | 25 % — the stop plane (`y = −toWorld(depth)`) |
| −2 | 41 % |
| −3 | 53 % |
| −4 | 64 % — captions start |
| −5 | 74 % — captions end |
| −7.7 | 100 % — bottom edge |

Rules that follow:

- **Captions own 62–72 %, the stop label 84 %.** Keep a prop's base above 55 %,
  i.e. `h > −3.2`.
- The visible plane is only **8.9 units tall**, not "about 8" — and it is not
  symmetric: 1.14 up, 7.7 down.
- Place by **screen band first**, then back-solve `y`. Do not place by true
  depth and hope; perspective hides hundreds of metres when `z = −46`.
- The 4.1-unit tower fits only because its base sits 3.5 units below the camera
  (`CENTRE_DY −2.055` plus `lift 1.32`). A 4.1-unit prop standing at eye level
  would be clipped by 3 units.
- Props further back (`z = −29`) are smaller than this table says; props at
  `z = −6` (the trench) are bigger. The table is exact only on the object plane.

---

## 4. Plates — the default for anything organic

A person, a ship, a whale, a tower and a submersible are drawings on planes.
At 540p a crisp silhouette with one lit edge reads as the real thing; a
low-poly mesh reads as a toy. Geometry is for surfaces (mountain, terrain,
seabed), not for silhouettes.

```ts
function plate(
  w: number, h: number,
  draw: (x: CanvasRenderingContext2D) => void,
  tint: THREE.Color | number = 1,
): THREE.Mesh {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const x = c.getContext("2d")!;
  draw(x);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false });
  if (typeof tint === "number") mat.color.setScalar(tint);
  else mat.color.copy(tint);
  return new THREE.Mesh(new THREE.PlaneGeometry(1, h / w), mat);
}
```

**Sizing.** The geometry is **1 wide × `h/w` tall**, then three multipliers
apply: `m.scale` inside the builder, the group's `scale`, and `LAYOUT[art].scale`.
The tower is `plate(140, 1400)` → 10 tall, `m.scale 0.41` → 4.1, group scale 1.
The ship is `plate(1200, 280)` → 0.233 tall, `m.scale 3.5` → 0.82, group 0.68
→ 0.56.

**Draw at 2–4× the pixels it will occupy**, in profile, with its own shading.
One detail sells the shape: a regulator, four funnels, a spire, a viewport.

**Depth tint.** `depthTint(m)` is white at the surface, `(0.14, 0.23, 0.30)` at
4 200 m, `k = (m/4200)^0.55`:

```ts
const k = Math.pow(Math.max(0, Math.min(1, depth / 4200)), 0.55);
new THREE.Color(1, 1, 1).lerp(new THREE.Color(0.14, 0.23, 0.3), k);
```

Apply it **at construction** (`plate(..., depthTint(stop.value))`), never as a
later fade — opacity animation will overwrite a later colour. If a deep plate
still reads bright, darken the **drawing**; the multiplier bottoms out near 0.19
and cannot save a near-white face.

---

## 5. Light

Flat `MeshBasicMaterial` fills are the "sticker" look. Use `MeshStandardMaterial`
and this rig:

| Light | Colour | Intensity | Notes |
|---|---|---|---|
| Hemisphere | `#cdf2ff` / `#06222c` | 0.95 | water fill from above |
| Key directional | `#eafcff` | 1.5 | from `(−5, 9, 5)` |
| Rim directional | `#79d6ea` | 0.7 | separates silhouette from water |
| Camera spot | `#e9fbff` | 90 | `angle 0.62`, `penumbra 0.85`, `distance 55` |

Renderer: `ACESFilmicToneMapping`, exposure 1.0, `SRGBColorSpace`. The camera
lamp needs an intensity around 90 to read at all through the tone mapping; it is
a torch, not a fill light.

Light falls with depth: `light = exp(−depth/520)` drives fog density
(`0.008 + 0.02·(1−light)`), the backdrop tint, bubble opacity and jelly
opacity. One number makes the whole dive darken consistently.

---

## 6. Water is never empty

Open water always has particulate. The frame read as "empty" at 900 snow
points; 2 600 fixed it.

- **Marine snow:** `Points`, 2 600, soft radial map, additive, drifting down,
  spread `x ±17`, `y ±18`, `z −2…−32`. Raise count, not size.
- **Bubbles:** two `Points` sets (small fizz / larger slow breath) plus a
  per-diver breath column. Bubbles only in the sunlit and twilight bands.
- **Caustics:** additive plane just under the surface, opacity 0.2, repeating
  texture, fades with `light`.
- **God rays:** 2–3 additive planes, slight rotation, fade before 400 m.
- **Fog:** `FogExp2("#0c3444", 0.012)`, colour lerped toward `#02101a` with
  depth. Background is a camera-locked gradient column, never a screen-space
  gradient (it flips when the camera tilts).

---

## 7. Life — where it can actually live

| Depth | Count | Size | z | Window (s) | Anchor `cx` | Travel |
|---|---|---|---|---|---|---|
| 44 m | 150 | 0.40 | −26 | 2.9–7.4 | 2.8 | 1.3 |
| 62 m | 70 | 0.34 | −38 | 2.9–7.4 | 4.2 | 1.6 |
| 360 m | 110 | 0.38 | −27 | 7.4–11.4 | 2.2 | 1.4 |
| 900 m | 65 | 0.34 | −28 | 11.4–15.4 | −2.0 | 1.2 |
| 3 000 m | 38 | 0.30 | −30 | 15.4–19.4 | 1.6 | 1.0 |

- **Oscillate around an anchor**, never traverse: `head = cx + sin((t−from)·speed + phase)·travel`.
  A school that swims across is a school for 2 s and an empty frame for 8.
- Fish stop below ~4 000 m; the midnight school is lanternfish. **No school
  under the Titanic.**
- Jellyfish at 360 / 640 / 900 m, only visible when
  `|cameraDepth − jellyDepth| < 140 m`, lifted 1.9 units so they enter above
  the captions. A jelly is unlit additive geometry (glassy bell, bright rim,
  faint core, trailing tentacles), not a lit surface.
- Whale at 800 m (beaked whales are recorded at 2 992 m). Keep it clear of the
  tower's spire.
- Trench floor: amphipod specks only. Nothing with a swim bladder at 10 935 m.

---

## 8. Anything resting on the bottom needs a floor

Otherwise it floats. `seabedPatch(width, tint)` is a horizontal plane with
`floorTexture()`, whose radial gradient reaches zero at the rim, so the patch
has **no visible edge**. Put it at the prop's bounding-box minimum:

```ts
const bed = seabedPatch(art === "ship" ? 22 : 40, tint);
bed.position.set(group.position.x * 0.5, box.min.y + 0.02, PLANE_Z - 1);
```

The ship and the mountain have one. The tower and the diver do not — they are
in open water.

---

## 9. The data spine

`depth-plan.ts` is the single source for the camera, the counter, the HUD and
the demo's caption windows. If a number appears on screen, it comes from here.

- `toWorld(m)` is piecewise: `0.02 u/m` to 1 000 m, then `0.004 u/m`. The
  compression is labelled on screen; do not hide it.
- Each stop **holds** its value from `stop.from` to `stop.to`; the camera falls
  between stops. `depthPlan` is pure, so it is unit-tested.
- Caption windows are derived: `from: stop.from + 0.25`, `to: stop.to − 0.2`.
- Every stop needs a cited source in `DEPTH_BLOCK.source` and a `note`. No
  number ships unverified.
- Adding a stop: item + line + keyword in `method-demo.ts`, an `art` the stage
  handles (or a new plate), a still time, then re-run the gate. Captions and
  the ruler follow automatically.

---

## 9a. The `bars` stage — an editorial chart

`scene/bars.ts` draws one cited number per row: a small label, a bar, and the
exact value printed at the bar's end. It is a chart, not a 3D demo.

- **No plates.** Text is a transparent plane with a soft shadow; there is no
  fill, no border and no stroke. A bordered number plate reads as a button, and
  the first version was rejected for exactly that.
- **Rows, not columns.** Six rows at `ROW_PITCH 0.82`, label at `BAR_START`, bar
  from the same x, value at `bar end + 0.12`. The eye reads one number at a time.
- **One shared scale.** `sqrt(value) × MAX_LEN`, stated on screen as
  `square-root scale`; a linear scale makes 40 m a sliver beside 10 935 m.
- **No axis rule.** There is no vertical line at the bar start and no bounding
  box anywhere. Both read as a stray border around the labels at phone size.
- **Arrival.** A row's label fades in at `stop.from − 0.35`; its bar grows once
  and its value appears when the bar lands. Rows that have not started have no
  track and no label.
- **Citation.** `block.source` prints at the foot of the frame; no other text is
  invented.
- **Failure modes seen:** a 3D extrusion with a scan beam (unreadable at phone
  size); a height applied to position but not scale (every bar the same height);
  numbers that appear before their bar.

---

## 9b. The `sky` stage — one endless day

`scene/sky.ts` is the first new story stage. It answers the incident story
(*Endless Day*) and any story whose subject is daylight itself.

- **Composition.** A sphere sky (no screen-space gradient), a warm horizon band,
  a sun sprite stack that crosses only the upper frame, cloud banks on planes and
  four ridge silhouettes. The meadow is not one plane with five trees (the first
  version was, and it read as an empty field): a copse at both frame edges,
  scattered field trees in the middle distance, a hedgerow on the far edge, a
  worn path ribbon, and 60+ verge clumps in the near field.
- **Why the sun stays up.** The stage has no "set" state: the sun arcs from
  `x −30` to `x +28` at `y 50 ± 7`, always above the ridge. A story that needs a
  sunset is a different stage, not a parameter.
- **Camera.** Two moves: lateral drift `−0.9 → +1.1` and a slow crane
  `0 → 0.34 → 0.14`, with the horizon held still. It is a film, not a poster.
- **Clouds.** Five planes at `z −230 … −400`, each 76×30 units scaled, drifting
  `0.85 … 2.8` units/s. The texture is edged with a `destination-in` ellipse so
  a moving plane never shows a straight seam.
- **Caption band.** A gradient apron over the near meadow (alpha ≤ 0.6 at the
  frame edge) keeps the words legible without hiding the path and the verge. No
  cloud or sun crosses the lower third. Keep it that way when editing.
- **Trees are two-tone.** Upper crowns use a 1.16× lift of the tree's own colour
  (`sunward`), lower crowns stay flat, and trunks have a bark tone. A single
  tone per tree reads as a paper cut-out.
- **Near ground detail.** The near plane repeats at ~6 world units per tile; a
  14-unit tile stretches into a featureless wash at this grazing angle.
- **Failure modes seen:** clouds larger than the frustum wash the whole sky
  white; a 460-unit sun bloom blows out the horizon; a cloud texture without an
  alpha edge draws horizontal lines across the frame; a single broad ground tile
  plus a dark apron hides the foreground entirely.

---

## 9c. The `landscape` stage — high ground

`scene/landscape.ts` answers the tallest-mountain story and other land/scale
premises. One heightfield, one peak, one shoulder to stand on.

- **Height is a pure function.** `heightAt(x, z)` sums blended
  Gaussian/decayed-cone terms (quad 0.55, cone 0.45) plus a slow wave base.
  Crags multiply by `min(1, h/140)` so only high ground is broken; the near
  shoulder stays smooth under the words.
- **Colour is per vertex, not a texture tint.** Grass `#2f4526`, rock `#5f636b`,
  snow `#ffffff`; the snowline rises `(1 − normalY) × 26` on cliffs. The grain
  map is neutral (`#f2f0eb`) and multiplies the vertex colour — a tinted grain
  makes snow grey.
- **Composition is numbers.** Camera `y 132`, shoulder `h 66` at `z −150`, peak
  `h 268` at `z −520`: the summit lands in the upper third and the shoulder
  fills the caption band. If the camera drops into the shoulder's Gaussian the
  frame becomes one grey dome.
- **Depth.** Fog 650 → 1700, three radial haze sprites (`y 58 … 98`) across the
  valley, two lower ranges. Do not add a flat silhouette plate: its base shows
  as a pale strip wherever the terrain dips.
- **Failure modes seen:** shoulder too high (grey blob fills the frame); warm
  key at low intensity (snow reads beige); `PlaneGeometry` at 210×230 (visible
  facets on the summit); sun scaled again in `update()` after being set smaller
  (bloom comes back).

---

## 9d. The `space` stage — one orbital view

`scene/space.ts` answers the Moon story and other astronomy premises. One
planet, one companion, one hard sun.

- **Generate the world, do not paint it.** `surface()` writes an equirect colour
  map and a matching 8-bit relief map from seeded 3D fbm plus stamped craters
  (bowl, rim, ejecta). 2 600 craters on the planet, 700 on the moon. The relief
  is normalized across the whole range, not the deepest crater — otherwise the
  bump map flattens.
- **Let one light do the work.** `DirectionalLight` `#fff4e4` at 2.2, azimuth
  70° → 96°: the terminator moves across the limb during the film, so craters
  light one rim at a time. No camera fill; the dark side stays dark.
- **Composition is numbers.** FOV 36, planet radius 8 at the origin, camera
  orbiting 82 → 66 units, aim pushed down `−0.118 × distance`. The planet holds
  the upper two thirds; the lower third is empty sky for captions.
- **Stars.** Three `Points` layers (14 000 / 3 000 / 380) with a band bias; the
  sky sphere turns slowly. Without the band bias the field reads as uniform
  noise and the frame loses depth.
- **Failure modes seen:** relief normalized to the deepest crater (washed-out
  bump); fill light from the camera (the dark side turns grey and the phase
  disappears); stars at one size (no depth). The lit face is still soft — known
  weakness, not a blocker.

---

## 9e. The `city` stage — a skyline after dark

`scene/city.ts` answers the never-sleeps premise. Four tower rows, instanced
windows, one nearer block, and a rooftop in the foreground.

- **Depth is row haze.** Facade colours lerp toward `#4b5b74` by row
  (0.05 / 0.15 / 0.25 / 0.35). Without it, four rows read as one flat cut-out.
- **Windows are one instanced mesh.** 38 % dark; a minority switch state as a
  pure function of `t`. Never use `Math.random()` in `update` — the frame must be
  reproducible for a given time.
- **The foreground is a roof, not a wall.** The camera stands 64 units above a
  tar deck (`y 32`, far edge `z −12`): gravel, mended patches, two lamps and
  their pools, a parapet with a moonlit cap, a water tank, two bulkheads with
  dim doors, a railing, AC boxes and an antenna. A vertical facade at this camera
  height reads as wallpaper; the first version did that, and it was rejected on
  sight.
- **The next block over is close.** The near row starts at `z −60…−150`, so the
  band between the parapet and the nearest roofs is only a few degrees of frame
  — a lit street with traffic, lamps and shopfronts, not a bare plateau. Remove
  those buildings and a strip of bare ground appears above the parapet, which is
  exactly the "plateau" the user saw in the first version.
- **Flat roofs are furnished.** `roofKit` adds a plant box, a tank on legs or a
  vent to most near and mid-rise roofs. Empty flat roofs are the fastest way to
  make a skyline read as cardboard boxes.
- **Captions use a camera-space scrim.** A 0.44×0.76 plane at camera `z −1`, a
  three-stop gradient (alpha 0.62 → 0), `depthTest: false`. It is a gradient, not
  a slab, so the city under it stays visible.
- **Camera.** Aerial push `z 160 → 140` at `y 96`, with a small lift and pan;
  aimed at the skyline, not the deck.
- **Failure modes seen:** a lit facade grid as the foreground (wallpaper);
  repeated vertical texture (band seam); unwrapped tints (lighter rectangles);
  a pale straight parapet cap reading as a kerb; a bare ground strip reading as
  a plateau; a felt-and-seam roof texture reading as bathroom tiles; a roof edge
  with nothing beyond it reading as a cliff; a bulkhead whose body is darker than
  the night beside it, leaving its lit door floating.

---

## 9f. The `interior` stage — inside the chamber

`scene/interior.ts` answers the volcano/cave premise. One room, one lava lake,
one caption band of rock.

- **The lake is a Voronoi crack field.** 7×7 cells, 512² texture: the second-
  nearest minus nearest cell distance gives the seam, per-cell heat varies its
  brightness. The lookup must wrap into `[0, n)` after the warp — an unwrapped
  warp leaves a hard line at u=0.
- **Composition is numbers.** Lake radius 66 at `z −140`, camera `(30,150,215) →
  (−14,132,186)`, aim `(0,2,−140)`, FOV 48: the lake sits in the middle third and
  the near floor carries the captions. Keep bright seams out of the lower third.
- **Lights.** Two orange point lights at the lake with decay 0 (physical falloff
  in r155+ kills them inside a 300-unit cave), plus a cold rim from the roof.
  The key flickers ±0.16 for life.
- **The floor needs its own texture.** A smooth 14×14 basalt with drawn cooling
  cracks and pale veins; a flat brown material reads as a void under the words.
- **Failure modes seen:** a flat orange oval (no seams), a tile seam at u=0,
  a featureless floor, an empty upper wall. All four were fixed before the gate;
  the floor's mid-distance and the upper wall are still the weakest areas.

## 9g. A second environment — the hard cut

A longer story may change place. Do not build a new "combined" stage; reuse the
approved stages and cut.

- **Plan it.** Each scene may name a `stage`; unmarked scenes keep the previous
  one. The film's opening stage is the direction's `stage`. `assemble()` writes
  `spec.animation.stages` (`{ stage, from, to }`), merged and gap-free.
- **Check it.** `stageProblem()` checks every span against the catalog, and
  `sceneDataFor()` refuses the whole film if one is unknown or missing. Never
  render the spans that happen to work.
- **Draw it.** The bundle builds every span's stage once and `renderAt(t)` swaps
  scene and camera at the boundary with a hard cut — no cross-fade. Each stage
  animates on its own clock from the span start, so approved motion is kept.
  Captions and audio are global; put a whoosh on the cut in `events`.
- **Fixture.** `npm run method:stills -- --demo multistage --at 1.2,5.8,8.5`
  shows the sky before the cut and the city after it.
- **Cost.** Every span's stage is built at load, so two stages cost roughly the
  setup of both (the heaviest is the city). Keep a 30 s film to two.

---

## 10. Audio — muxing is not mastering

The method emits silent pictures. `muxSoundtrack()` renders the same cached WAV
the factory uses and remuxes with `-c:v copy`. That is only half the job: the
loudness pass lives in `generate.ts` **after** the render step, so a method film
muxed straight from cache ships at about −27 LUFS and reads as "there is no
soundtrack".

**Rule: if you mux, you master.** `npm run method:check` does both. Measured on
the 30 s dive:

| | Integrated | True peak |
|---|---|---|
| unmastered mux | −27.6 LUFS | −14.9 dBFS |
| after `masterAudio` | −13.9 LUFS | −1.5 dBFS |

Targets: `−14 LUFS ± 1`, true peak `≤ −1 dBTP` (`MASTER_TRUE_PEAK`). AAC
overshoots the WAV by up to ~2.5 dB; `masterAudio` already compensates by
lowering its working peak and re-encoding. Do not hand-roll a gain.

A demo must declare real audio or the keyless run is silent. `depthDemo()` uses
ambient music (loop, fades) plus `ocean_waves` 0–4.5 s and `rumble_deep` 3–28 s.
`seaDemo()` declares narration, an `ocean_waves` bed and two cues (`ocean_splash`,
`rumble_deep`). Its narration uses **KittenTTS 2** (`Bruno`): the gate can then
run on a machine that cannot load VoxCPM2's ~6 GB model, and mux/master are the
same spine for either engine. The four lines cache after one pass.

Measured on the sea demo (2026-11-23): −14.2 LUFS, −1.3 dBTP, SFX 2/2 resolved,
beds 1/1, music `ambient`, voice windows 4 lines with 1.64 / 0.84 / 1.44 s slack.

---

## 11. Judging the result without ears

Measure, never play:

```powershell
$ff = "C:\Users\Narwal\AppData\Local\Programs\Open Design\resources\app\node_modules\@ffmpeg-installer\win32-x64\ffmpeg.exe"
& $ff -hide_banner -i build\method-clip\how-deep-is-the-ocean.mp4 -af ebur128=peak=true -f null NUL
```

Read `I:` (integrated LUFS), `LRA:` and `True peak:`. Remotion's bundled ffmpeg
has no ffprobe; use the full build above. The gate already prints these, so this
is only for a file you did not render through it.

---

## 12. Symptom → cause → fix

| Symptom | Cause | Fix |
|---|---|---|
| Frame feels empty | too few particles / school not live | snow ≥ 2 600; check school window covers the stop |
| School vanishes after 2 s | it traverses a span | oscillate around `cx` |
| Prop floats | no floor | `seabedPatch` at bbox min |
| Prop looks pasted on | tint applied late, or drawing too white | tint at construction; darken the drawing |
| Prop looks like a toy | low-poly mesh | draw a plate |
| Prop covers captions | placed by depth, not screen band | table in §3; base above 55 % |
| Jelly hangs over captions | visible whenever in the window | gate on `abs(cameraDepth − jellyDepth) < 140` |
| Top of prop clipped | top passed `h = +1.14` | shrink, lower, or push `z` back |
| Audio stream present, silent | no `masterAudio` | run `method:check`; expect ≈ −14 LUFS |
| Captions missing | overlay not mounted / font not awaited | `main.ts` mounts overlay and waits before `__ready` |
| Sky flips at night | screen-space gradient | sky sphere / camera-locked column |
| Audio render dies: `Missing ')' or too many args` | a per-frame volume goes above 1.0; Remotion's 98-step ffmpeg expression overflows at depth 100 | `steppedVolume(max, fn)` in `WhatIfVideo/audio.tsx` — quantize per layer on a 96-step grid |
| Colour bands on a big plane | flat/toon material | standard material + painted texture |
| Detail reads as dirt at 540p | too small | delete it or scale it up |
| Stills differ run to run | `Math.random` | `hash01` only; the stage is a pure function of `t` |
| Browser renders black | no GPU in bundled Chromium | `playwright-core`, `channel: "chrome"`, `--use-angle=d3d11` |

---

## 13. Measured cost (this machine, 2026-11-20)

| Run | Cost |
|---|---|
| 6 stills @ 1080×1920 (the default) | ~35 s |
| 30 s clip @ 540×960 | ~40 s |
| 30 s clip @ 1080×1920, 3 workers | 144–190 s (measured twice, same scene) |
| Soundtrack, cold | ~5 s render + ~22 s mux |
| Soundtrack, cached | ~13 s mux |
| `masterAudio` | included in the gate; seconds, not minutes |

Budget a full pass at about **4 minutes**: 35 s stills + 190 s clip + mux/master.
The stills are the cheap loop — look at them before paying for the clip.

---

## 14. Checklist before showing the user

- [x] `npm run method:check -- --demo` and `--demo depth` all PASS.
- [x] Every still is non-empty — water, particle, or animal in each.
- [x] Every prop is recognisable in one second at 540p (draft) and 1080×1920.
- [x] No prop touches the caption band or the stop label.
- [x] The counter equals the plan at each stop's still.
- [x] Audio measures −14 ± 1 LUFS and ≤ −1 dBTP.
- [x] `npx tsc --noEmit`, eslint on touched files, `npm test` (only the known
      `registry.test.ts:84` failure).
- [x] The plan named the stage and the review showed it (label, summary and
      `why`) before anyone pressed Approve — `23-visual-methods.md` §15.14.
- [x] `METHOD_INFO.animation.available` is `true` — the reworked `sky`, `city`
      and `bars` art was signed off on 2026-11-24 (`23-visual-methods.md`
      §15.22).
- [ ] **The card is held again** — review on 2026-11-24 found the narration too
      terse and the picture static within a scene, so `available` is `false`
      until the rework planned in `animation-voice-and-motion.md` is signed off
      (`23-visual-methods.md` §15.23).

The sea and depth gates were measured on 2026-11-23; on 2026-11-24 all eight
coverage films were planned or specced and re-gated on this tree, including the
sea, depth and bars films. The card was taken back once before it was ready
(`0c6be64`): shipping the sea for an unrelated story is not a gate result, it is
the wrong picture. It was taken back again after the picture review, and returned
after the three stages were rebuilt and signed off. See §15.

---

## 15. Still not solved

- Fish are graphic marks, not species. A school reads; an individual does not.
- The trench floor is a lit haze; real hadal footage is near-black with one
  narrow lamp pool and drifting particulates.
- Two data shapes exist: a dive (`depth-plan.ts`) and bars (`bars-plan.ts`).
  Trends and maps are not built; add one only when a film asks for it.
- Eight stages exist: `sea`, `sky`, `landscape`, `space`, `city`, `interior`
  and the data films (`depth`, `bars`). A plan with no `spec.data` and no
  `animation.stage` is refused — the old fallback is gone. The card is held
  again while the narration and the per-scene motion are reworked; the reworked
  `sky`, `city` and `bars` pictures were signed off on 2026-11-24
  (`23-visual-methods.md` §15.22, §15.23).
