# Method D — `cinematic` (hand-drawn ink, cel, painted plates)

**Status:** port in progress — `METHOD_INFO.cinematic.available` is `false`.
**Source:** `C:\Users\Narwal\Downloads\cinematic\cinematic`, ported with the user's written
permission (2026-11-21). Provenance: `src/methods/cinematic/NOTICE.md`.

## What it is

A 2D canvas kit in the style of classic Japanese feature animation: tapered ink
lines, cel shading, painted watercolour/gouache backgrounds. Every frame is a
pure function of `t` — `window.renderAt(t)` draws onto a 1920×1080 art-space
canvas, and `frame.ts` cover-crops that art to any output size (9:16, 16:9,
1:1, 4:5, 4K still) without letterboxing.

The kit is plain JavaScript (vendored under `src/methods/cinematic/vendor/`),
concatenated by `build.ts` into one self-contained `film.html`. The renderer
(`renderer.ts`) serves it over localhost, drives installed Chrome with
Playwright, captures the canvas per frame, and pipes MJPEG into ffmpeg for a
silent H.264 MP4. The shared audio spine muxes and masters sound later.

## Files

| File | Role |
|---|---|
| `NOTICE.md` | Source, permission, what was vendored, what was changed |
| `index.ts` | `MethodImpl` stub — throws "not built yet" until available is flipped |
| `renderer.ts` | Chrome → PNG → ffmpeg chain; `renderCinematic`, `stillsCinematic`, `probeCanvas` |
| `build.ts` | Concatenates vendor + stage JS into `film.html`, injects `window.VIDEO/BEATS/SHOTS/FRAME` |
| `frame.ts` | Cover-crop math: `frameFor(W, H, focus)`, `safeBoxVisible`, `artToScreen` |
| `spec.ts` | `CinematicBlockSchema` (scene, shots, focus, action, transition) — pure zod |
| `data.ts` | Demo shot data (one stage: coast) |
| `demo.ts` | Demo spec builder |
| `scene/20_coast.js` | Our first stage (adapted from the kit's example) |
| `vendor/*.js` | The permitted ink/cel/paint kit (7 files, minimal edits only) |
| `frame.test.ts` | Unit tests for the cover-crop math |

## The any-size framing contract

The kit draws in 1920×1080 art space. `frameFor(outW, outH, focus)` returns:

```
scale = max(outW / 1920, outH / 1080)   // cover, never letterbox
vw    = outW / scale                    // art units visible across
vh    = outH / scale                    // art units visible down
x0    = clamp(focusX − vw/2, 0, 1920 − vw)
y0    = clamp(focusY − vh/2, 0, 1080 − vh)
```

- 1920×1080 → window 1920×1080, no crop.
- 1080×1920 → window 607.5×1080 (a vertical slice). Every shot needs a focus point.
- 1080×1080 → window 1080×1080.
- 1080×1350 → window 810×1080.
- 3840×2160 (still only) → same window as 1080p at 2× density.

**Safe box:** x 660–1260, y 120–960. Every shot's subject stays inside it so a
9:16 crop still holds. `safeBoxVisible(frame)` proves it.

## Page / render contract

- `window.renderAt(t)` draws frame at time `t` (seconds) onto canvas `#c`.
- `window.__ready` is true once the page can render.
- `?render=1` skips the interactive player and goes straight to render mode.
- The renderer calls `renderAt(f / fps)` per frame, reads the canvas, pipes to ffmpeg.
- Stills mode captures PNGs at requested times and probes each for size, no
  letterbox bars, and non-flat content.

## Audio

Silent video only. The shared audio spine (`src/generator/render/soundtrack.ts`,
`audio-master.ts`) muxes the mastered track onto the silent MP4. The kit's own
Python audio synth (`template/audio/`) is **not** used.

## Caption overlay

`src/shared/captions/overlay.ts` is shared with method B. It draws `spec.captions`
with the spec's own `CaptionLook` as a DOM layer above the canvas.

## Gating

When `METHOD_INFO.cinematic.available` is flipped to `true`:

- Stills at 1920×1080, 1080×1920, 1080×1080, 1080×1350, 3840×2160 — correct
  pixel size, no letterbox bars, `probePasses` green.
- A 3–5 s clip at 1080×1920 and 1920×1080 — correct fps and frame count.
- Determinism: same still twice, identical SHA-256.
- `tsc --noEmit` clean, eslint clean on touched files.

## What's left

- Wire `index.ts.render` to call `renderCinematic` (guard on `available`).
- Add `scripts/cinematic-stills.ts` and `scripts/cinematic-clip.ts` CLIs.
- Three stages (meadow, coast, town), one lead cast, transitions (phase B3).
- Director integration: AI emits `CinematicBlock` from the spec (phase B4).
- This doc grows with measured render times, frame hashes, and a symptom→fix table.
