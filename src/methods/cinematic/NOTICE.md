# NOTICE — cinematic method (method D)

## Source

The cinematic kit was ported, with the user's written permission, from:

`C:\Users\Narwal\Downloads\cinematic\cinematic`

Permission granted by the user on 2026-11-21, during the "four methods" planning
session. The user confirmed they own or have permission to use this folder.

## What was vendored

The following files were copied from `template/src/` of the source folder,
keeping their original file-name order:

| Vendored file | Source |
|---|---|
| `vendor/00_core.js` | `template/src/00_core.js` |
| `vendor/01_ink.js` | `template/src/01_ink.js` |
| `vendor/02_paint.js` | `template/src/02_paint.js` |
| `vendor/03_shapes.js` | `template/src/03_shapes.js` |
| `vendor/04_kit.js` | `template/src/04_kit.js` |
| `vendor/90_design.js` | `template/src/90_design.js` |
| `vendor/99_main.js` | `template/src/99_main.js` |

`template/src/10_example.js` was **not** vendored as-is. It was adapted into
`src/methods/cinematic/scene/20_coast.js` — our own first stage, written against
the same drawing kit but with original compositions and a focus on vertical-safe
framing for 9:16 output.

`template/src/beats.json` was read for the cue/duration structure but is not
vendored; `src/methods/cinematic/data.ts` defines our own shot/beat data.

`src/methods/cinematic/scene/21_deep.js` and `src/methods/cinematic/scene/deep-shots.ts`
are original method-D work (the `deep` stage: a painted descent through six real
ocean depths). Nothing in them is copied from the source folder.

## What was changed

**In each vendored file** (minimal edits only, each marked with a header comment):

1. The kit now accepts `window.VIDEO` (width, height, fps, duration), `window.BEATS`,
   and `window.SHOTS` injected by `build.ts`, instead of reading `beats.json` and
   hardcoding `W`, `H`, `FPS`, `DUR` at module load time.
2. The art is drawn in a fixed 1920×1080 art space and presented into the real
   output canvas through the cover-crop framing transform in `frame.ts`
   (never letterboxing).
3. The embedded-audio path was removed: no `<audio>` element, no base64 WAV, no
   ffmpeg loudnorm. The method renders silent video; the repo's shared audio
   spine (src/generator/render/soundtrack.ts + audio-master.ts) muxes and masters.
4. `vendor/00_core.js`: `shot()` ignores a shot name that is not in `window.SHOTS`,
   so a stray stage file can never register frames the spec did not ask for.
   `build.ts` also bundles exactly one stage file per scene, and only the coast
   build carries `90_design.js` (the design sheet draws coast objects).

## What was NOT used

- `template/audio/audio.py` and `template/audio/audiolib.py` — the Python synth
  is not used. All sound comes from the repo's shared audio library.
- `template/build.mjs` and `template/render.mjs` — studied for patterns, but our
  `build.ts` and `renderer.ts` follow the proven animation-method pattern instead
  (Playwright + Chrome → PNG → ffmpeg).

## Licence

The source folder contains no licence file. By the same rule applied to the
animation skill (no licence → clean-room or permission-only), this port is
permitted only by the user's explicit written permission recorded above. Do not
redistribute the vendored kit or the NOTICE outside this repo.
