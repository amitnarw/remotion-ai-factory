# Method C — `lemo` (99-style library, ten mediums)

**Status:** built and gated — awaiting the user's frame sign-off.
`METHOD_INFO.lemo.available` stays `false` until that sign-off (the same rule
as method B). The picture, the router and the shared sound spine are done.

## What it is

One video, one method. Lemo draws each part of the story with **one medium**
(type, chart, diagram, document, film-stock, painting, 3d-object, print,
sketch, light-abstract) and applies **one style pack** as its treatment. The
router picks both per beat; the style is either auto-chosen within `K` or forced
in settings. The 96 usable packs only exist here and never leak into A, B or D.

The f0 fidelity rule, agreed for Phase 4: a style is the slug's own palette plus
the house grain/tempo plus **a real drawing of the medium** — not a bespoke
illustration per style. Two packs on the same medium differ by deterministic
traits derived from the slug, so the library reads as 96 treatments while the
drawing stays honest. Bespoke per-style recipes are f1/f2, later.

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
| showcase | `f03043c` | 30 s depth film + full method-C gate |

## Reproduce

```
npx tsx scripts/lemo-stills.ts --medium <medium> --at 1,3,5 --scale 1
npx tsx scripts/lemo-clip.ts   --medium <medium> --seconds 4 --scale 0.5 --workers 3
npx tsx scripts/lemo-mediums.ts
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

## Next

1. User looks at the seven showcase stills and the film; a listening sign-off
   on the mix is still outstanding.
2. On sign-off, flip `METHOD_INFO.lemo.available` to `true`, update
   `src/methods/index.test.ts` and the status lines in `23-visual-methods.md`.
3. Phase 5 is the animation method's sign-off; lemo does not change it.
