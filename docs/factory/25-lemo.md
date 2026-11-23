# Method C — `lemo` (99-style library, ten mediums)

**Status:** **built, selectable** (2026-11-23). `METHOD_INFO.lemo.available` is
`true`; the wizard offers Lemo beside Factory and Cinematic. The picture, the
router, the style picker and the shared sound spine are done. The 15 s pilot and
the 30 s film still wait on the user's frame/storyboard sign-off, and a listening
sign-off on the Phase 3 mix is outstanding — neither blocks using the method.

## What it is

One video, one method. Lemo draws each part of the story with **one medium**
(type, chart, diagram, document, film-stock, painting, 3d-object, print,
sketch, light-abstract) and applies **one style pack** as its treatment. The
router picks both per beat; the style is either auto-chosen within `K` or forced
in settings. The 96 usable packs only exist here and never leak into A, B or D.

The f0 fidelity rule, agreed for Phase 4: a style is the slug's own palette plus
the house grain/tempo plus **a real drawing of the medium** — not a bespoke
illustration per style. Two packs on the same medium differ by deterministic
traits derived from `style.num` and `hash(style.slug, seed)` — composition form,
layout, type treatment, texture and camera — so the library reads as 96
treatments while the drawing stays honest. Bespoke per-style recipes are
f1/f2, later.

Every segment has a 0.4–0.7 s entrance, continuous movement through the hold,
and a 0.25–0.45 s exit; the renderer cross-dissolves 0.4 s at each boundary.
A still alone is not the gate — `scripts/lemo-motion-gate.ts` samples 4 s clips
at 0.5/1.5/2.5/3.5 s and requires material pixel change in all three spans.

## Files

| File | Role |
|---|---|
| `packs.ts` | 99 packs, 96 usable; `findPack`, medium + slug inventory |
| `router.ts` | per-beat medium + style, `K`, 1.2 s minimum, forced mode, beat-aware demo content |
| `renderer.ts` | scene.js inlining, medium registry, `stillsLemo`, `renderLemo`, `probePasses`, caption geometry + scrim |
| `mediums.test.ts` | mechanical check: every draw inlines (no `__name`/arrows) and pack counts stay honest |
| `globals.d.ts` | the inlining rule and the scene globals a draw may use |
| `mediums/*.ts` | the ten renderers |
| `docs/factory/25-lemo.md` | this record |

Each medium is inlined with `Function.toString()`, so a draw may declare no
local functions, arrows or callbacks (esbuild's `keepNames` wraps them in
`__name`, which scene.js does not define). Scene globals only: `RNG`, `hash`,
`stylePalette`, `housePalette`, `houseGrain`, `houseTempo`, `seg`,
`easeInOutCubic`, `clamp`, `lerp`. Palette strings may be `hsl(...)`, so alpha
is set with `globalAlpha`, never a hex suffix.

## The ten mediums

| Medium | Usable styles | What the drawing is |
|---|---|---|
| `type-only` | 9 | type-led cards, Swiss motion, kinetic words |
| `chart` | 8 | line/bar data, axes, labels |
| `diagram` | 7 | nodes and edges, flow |
| `document` | 6 | dark keynote cards, notes, records |
| `film-stock` | 17 of 19 | graded sky, halation, gate weave, grain, dust |
| `painting` | 12 | washes, ridges, sun, brush strokes |
| `3d-object` | 12 | isometric diorama, lit floor, per-face shading |
| `print` | 8 | stock, ink plate, registration, press grain |
| `sketch` | 7 | board + hand, measured shaft, hatched subject |
| `light-abstract` | 5 | neon, fireflies, flow field, circuit, oscilloscope |

Phase 4 added 61 styles across the six missing mediums. Three packs stay
`unsupported` with the stated reason ("needs image generator").

**Medium routes:** auto-routing preserves the original four cues first
(chart, diagram, document, type-only) and then adds film-stock, painting,
3d-object, print, sketch and light-abstract. Short words are boundary-anchored
(`news`, `live`, `film`, `shot`, `scene`) so "newspaper" belongs to print.
Tests pin each new medium to its own cue, that the original cues still win, and
that every chosen pack is usable and belongs to its routed medium.

**Forced mode:** `lemoStyleMode: "forced"` + `lemoStyle` applies one pack's
medium and treatment to every beat. Unknown, unsupported or empty slugs fail
with a readable error that names the slug only — pack display text and poster
copy are never exposed (legal rule, `23-visual-methods.md` §12).

## Gate A — every medium, twice

`npx tsx scripts/lemo-mediums.ts` renders **three stills at 1080×1920 and one
4 s clip twice per medium**, hashes the PNG bytes and a decoded clip frame, and
fails on any drift. Report: `build/lemo-mediums/report.json`.

Result (2026-11-22): **10/10 mediums pass**, stills and clip identical across
both passes.

| Medium | Canonical style | Edge mean | Black | Frame std |
|---|---|---|---|---|
| 3d-object | pixel-rpg | 46.0 | 0.00% | 46.8 |
| chart | dataviz | 24.2 | 0.00% | 7.0 |
| diagram | blueprint | 23.4 | 0.00% | 5.4 |
| document | dark-keynote | 24.0 | 0.00% | 65.2 |
| film-stock | caption-news | 22.5 | 0.60% | 31.6 |
| light-abstract | circuit-board | 24.4 | 0.00% | 26.1 |
| painting | crayon-book | 197.6 | 0.00% | 31.5 |
| print | risograph | 217.3 | 0.00% | 89.0 |
| sketch | one-line | 238.5 | 0.00% | 20.3 |
| type-only | swiss-motion | 27.0 | 0.00% | 18.7 |

`probePasses` was not loosened: edge luminance, ≤1% near-black edge, and frame
variation are the same thresholds the cinematic gate used.

## Gate B — the 30 s depth showcase

`npx tsx scripts/lemo-deep-spec.ts` writes `output/demo-depth-lemo/spec.json`;
`npx tsx scripts/lemo-check.ts --run demo-depth-lemo` runs the full gate
(voice → score → stills → render → mux → master → verify).

The film carries the same cited facts as the cinematic film — 40 m (PADI),
332 m (Ahmed Gabr), 828 m (Burj Khalifa), 3 800 m (Titanic), 8 849 m
(Everest), 10 935 m (Challenger Deep), 3 700 m mean (NOAA) — on the shared
audio spine (voxcpm2 `narrator-calm`, scored music, two beds, eight SFX,
captions, −14 LUFS / ≤ −1 dBTP).

Result: **all checks passed**.

| Check | Value |
|---|---|
| Still probes | 7/7 PASS; edge 96.0 / 214.3 / 45.9 / 27.9 / 26.7 / 24.4 / 27.0, all 0.00% black |
| Picture | 1080×1920 @ 30 fps, h264, 30.02 s |
| Audio | exactly 1 stream; −14.1 LUFS; −1.2 dBTP |
| SFX / beds | 8/8 resolved (3 library, 5 synth), 2/2 beds |
| Score | 8 sections, 7 designed transitions, 7/7 on a cue |
| Stems | music −23.0 / ambience −27.6 / sfx −20.0 / voice −15.6 LUFS |
| Mediums | 7 — sketch, print, 3d-object, film-stock, painting, light-abstract, type-only |
| Voice | 8 lines, all inside their captions (smallest slack 0.08 s) |
| `npm run verify` | PASS — continuous audio energy |

The encoded file was opened again at the seven segment midpoints; the frames
match the gate stills. Sound is judged by measurement only.

## Round 2 — motion, style picker, storyboard (A3)

The A2 showcase was rejected **0/10**: static poster compositions with a
voiceover, styles chosen by array index. Three things changed.

**Motion.** Every draw takes the segment length and animates an entrance, a
held, continuous move and an exit. `renderAt` cross-dissolves 0.4 s at each
boundary. `scripts/lemo-motion-gate.ts` freezes the bar at diff 24 / ≥0.4%
changed pixels / ≥1% bbox / ≥0.4% centroid, three 1 s spans per 4 s clip;
the old static showcase is the negative control and fails it. Result: **10/10
PASS**, weakest span painting 1.00% changed; chart 7.7–7.9% and print 6.2–6.7%
in every span (they had been 0.013% and 0.006%). Report:
`build/lemo-motion-gate/report.json`.

**Composition.** The first trait pass still produced recolours within a medium
(`dataviz`/`data-physical` were the same chart in two hues). Every medium now
derives ≥3 structural axes from `style.num` and `hash(style.slug, seed)` —
chart form/orientation/grid/annotation, all eight print processes, type
layout/face/device, diagram topology/node/edge, document layout/panels/ground,
nine film-stock scene families, painting horizon/sun/ridges, 3d
arrangement/camera/light, seven sketch layouts, five light motifs. Contact
strips: `build/lemo-traits/<medium>.png`.

**Control.** `catalog.ts` lists all 96 usable styles, grouped by medium, with
display-safe fields only. `scripts/lemo-styles.ts` renders one 540×960 still
per style and optional 2 s loops; the browse sheet is at `?tab=styles`,
reachable from the lemo card while the method stays unavailable. `plan.ts`
derives a per-beat storyboard from the same `routeBeats` the renderer uses;
`settings.lemoPlan` overrides a scene's medium/style, forced mode wins, and
`plan-store.ts` validates before atomically saving into `output/<run>/spec.json`.
`build/lemo-styles/{sheet,sheet-full,sheet-mobile}.png` are the reviewed sheet.

**Verification after round 2:** determinism matrix 10/10 (stills and clips
hash-identical twice), all ten 3-still probes pass at 0.00% black, mediums test
3/3, catalog 8/8, plan 16/16, router 16/16, tsc clean, UI build success, full
suite 1178 pass with the one pre-existing world-catalog failure.

## Round 3 — data spine (Phase 5)

Lemo never read `spec.data`: the chart, diagram and document mediums drew
invented numbers (10, 18, 14, 26, 32 / "Source → Process → Sink") under captions
about real ones. `data-content.ts` now derives those three mediums from
`spec.data.items` — one point per cited value, the value in both the plotted
height and its on-screen label. A spec without data keeps the demo content, so
the sheet, loops and determinism matrix are byte-identical.

`kind: "bars"` also had no renderer in any method: B fell to `sea`, D to `coast`.
Phase 5 gave each method its own bars stage (B: `bars-plan.ts` + `scene/bars.ts`;
D: `scene/bars-shots.ts` + `scene/22_bars.js`, values injected from the spec;
C: the data spine above). No method imports another's drawing. Values are
measured, not styled: 40 / 332 / 828 / 3,800 / 8,849 / 10,935 m, with 10,935 m
the tallest bar in the inspected close. `scripts/bars-gate.ts` checks all three
plans and the rendered probes: **13/13 PASS**. Frozen gates re-run after the
router change: motion 10/10, determinism 10/10. Full suite 1195 pass, the same
one pre-existing world-catalog failure.

## Round 4 — method-aware planning and the honesty guard

Two complaints from the Create wizard, both fixed at the source rather than in
the copy.

**The low-poly shopping list.** Planning was method-blind: every plan ran the
breakdown, matched the needs against the 3D asset library and could stop at gate
2 with offers of low-poly props — for a method that never draws that library. A
Lemo, Cinematic or Animation plan now skips `breakdown` and `match` (both stages
record `state: "skipped"`, exactly like the fixture path), writes no `needs.json`
and never opens `shopping.json`. The factory plan is byte-identical to before.
`planUses3dLibrary()` in `run.ts` states the rule in one place; the writing card
drops the three library stages for non-factory plans, the Summary row says
"Shopping list: not used by this method", and the setup step hides the switch.

**The story prompts claimed a world the method does not draw.** `story-look.ts`
is the one map of "what the camera shows" per method, used by the writer's `see`
rule, the script reader's `see` bullet and the director's opening sentence.
Factory keeps its exact sentence, so every recorded prompt and
`channels.test.ts` are unchanged; Lemo asks for graphic images (type, charts,
diagrams, collage, flat shapes), not a 3D set.

**No invented numbers.** `router.ts` may route to `chart`, `diagram` or
`document` only when `spec.data.items` is non-empty. With no data block those
cues fall through to a pictorial medium; a forced style or a per-beat override
that names a data medium is refused at plan time with a message naming the slug
or beat ("needs figures … choose a style for other content, or add the figures").
`settings.lemoSampleContent` is the one documented way past the check, and only
the gate scripts (`scripts/lemo-demo.ts`) set it — never the product.

Verified in this round: `story-look` 3/3, router 19/19 (three new honesty
tests), plan 16/16, run 8/8 (including a plan test that asserts the two stages
are skipped and no shopping files exist), tsc clean, eslint clean on the touched
files, UI build success, full suite 1203 pass / 1 pre-existing world-catalog
failure / 1 skipped. The frozen gates were re-run for the commit: motion 10/10,
determinism 10/10.

## Commits

| Step | Hash | What |
|---|---|---|
| Phase 1 | `4004f14` | B4 beat direction |
| Phase 2 | `b66654c` | still preview + real segment cache |
| Phase 3 | `a02d472` | score sections + stems; cinematic v5 gate |
| 4.0 | `d6a1532` | forced style wins every beat; beat-aware content; gate tooling |
| 4.1 | `41a2804` | film-stock |
| 4.2 | `807926f` | painting |
| 4.3 | `8fde9ac` | 3d-object |
| 4.4 | `154ca87` | print |
| 4.5 | `5c5ce63` | sketch |
| 4.6 | `0321a77` | light-abstract |
| routing + matrix | `0a15b9e` | all ten mediums reachable; whole-medium gate |
| showcase | `f03043c` | 30 s depth film + full method-C gate (A2, rejected 0/10 — kept as the wrong take) |
| motion + traits | `65fb61d` | ten animated mediums, frozen motion gate 10/10, structural style traits |
| picker + storyboard | `a51bdd3` | 96-style catalogue, browse sheet, per-scene plan, plan-store |
| data spine + bars | `b9973dd` | Phase 5: real `spec.data` values in C's data mediums; bars stages in B/C/D; bars-gate 13/13 |
| method-aware plan | `a85a78f` | non-factory plans skip breakdown/match/gate 2; per-method story look in writer/reader/director |
| honesty guard | `3fb43e8` | data mediums only from `spec.data`; forced/override refusal; `lemoSampleContent` for gates only |
| wizard copy | `d30effc` | Summary method row; shopping list hidden outside the factory; Scenes tab and library stages dropped |
| selectable | `4d538c0` | `METHOD_INFO.lemo.available = true`; UI copy and tests updated |

## Reproduce

```
npx tsx scripts/lemo-stills.ts --medium <medium> --at 1,3,5 --scale 1
npx tsx scripts/lemo-clip.ts   --medium <medium> --seconds 4 --scale 0.5 --workers 3
npx tsx scripts/lemo-mediums.ts
npx tsx scripts/lemo-motion-gate.ts
npx tsx scripts/lemo-styles.ts --all --force
npx tsx scripts/bars-spec.ts && npx tsx scripts/bars-gate.ts
npx tsx scripts/lemo-deep-spec.ts
npx tsx scripts/lemo-check.ts --run demo-depth-lemo
npm run verify -- output/demo-depth-lemo/video.mp4
```

`output/`, `build/` and `public/voice/` are gitignored: the pictures and video
cannot be committed, so these commands are the evidence. Gate stills render at
scale 1, because at 0.5 fixed-pixel renderer fonts read 2× too large relative
to the frame.

## Honest limits (accepted, not gate failures)

- The diver, isometric lander, Everest and Titanic hull are stylised f0
  drawings, not matched to the cinematic film's art. The user accepted this
  for Phase 4.
- `film-stock` is a drawn frame, not archive footage. A `cel-anime-80s` pass
  reads as a stylised anime still rather than a wreck; that is the pack's
  treatment, not a broken render.
- Auto-routing is cue-based. A script with no cue words lands on `type-only` by
  design; forcing a style is the deterministic override.
- The showcase uses the cached voice line "3.7 km." for the close (the same
  line the cinematic gate used), because a new synthesis would not fit the
  caption window and the TTS engine needs ~6 GB free to reload.
- Lemo has no data-extraction stage yet: a wizard-made Lemo video has no
  `spec.data`, so it never routes to a chart, diagram or document. Until such a
  stage exists, the data mediums are reachable only from an authored spec (the
  pilot's `lemo-deep-spec.ts`) or inside the style gates.

## Next

1. User looks at the 96-style sheet (`?tab=styles`), the contact strips and a
   2 s loop; picks one style or approves a per-scene storyboard. A listening
   sign-off on the Phase 3 mix is still outstanding.
2. Build the 15 s depth pilot from the approved storyboard, then the 30 s film.
   Method B (`animation`) is available since 2026-11-23; its own doc records the
   scope and evidence (`24-animation-cookbook.md`, `23-visual-methods.md` 15.12).
