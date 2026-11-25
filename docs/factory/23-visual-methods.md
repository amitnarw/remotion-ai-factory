# Four Separate Video Methods — v4.0

**v4.0** adds a fourth method, `cinematic` (the hand-drawn ink/cel/paint kit, ported with permission), and keeps the v3.1 answers: default method `factory`; length chosen by you in the wizard; the 3 image-generator styles skipped; one method per video, never a mix; voice / music / SFX / subtitles always come from the repo.

---

## 1. The rule

Every video is made by **exactly one method**, chosen in the wizard at creation time.

| # | Method | Look | Status |
|---|---|---|---|
| **A** | `factory` | today's Remotion stage kits | **default**, unchanged |
| **B** | `animation` | hand-coded 3D film (WebGL) | **held** (2026-11-24): no fallback; eight premises pass the full gate (§15.21) and the reworked `sky`, `city` and `bars` art is signed off (§15.22), but review found the narration too terse and the picture static within a scene, so the card is off until the rework is signed off (§15.23) |
| **C** | `lemo` | 99 library styles, auto-chosen per segment | **built, available** (2026-11-23) (`25-lemo.md`) |
| **D** | `cinematic` | hand-drawn 2D ink, cel shading, painted plates | **built, available** (2026-11-22) |

- No video is ever made by two methods.
- No method borrows another's picture, palette, type, assets or code.
- The 99 styles exist **only** in method C.

For how the four methods compare with the four hand-built code films the user
shared (don-film, go-satori, noroi-iwai, the-last-page), read at source with
measured render times, see [29-reference-films.md](29-reference-films.md).

---

## 2. Always reused from the repo (all four methods)

Your voice, background music, SFX, subtitles, loudness mastering and beat timings already work. Every method consumes them; none reinvents them.

| Thing | Source | Used by |
|---|---|---|
| Voice | existing TTS stage | A, B, C, D |
| Background music | existing audio library | A, B, C, D |
| SFX | existing library | A, B, C, D |
| Subtitle captions (text, timing, style) | existing caption system | A, B, C, D |
| Loudness master | existing `audio-master.ts` | A, B, C, D |
| Beat / cue timings | existing timeline | A, B, C, D |
| Length, format, fps | the wizard | A, B, C, D |

**What each method owns alone:** its renderer, its scene code, its decorative typography, its palette, its grain, its transitions, its style system (only C has one).

**Subtitles rule:** the burned-in captions are the repo's caption system in all four methods — same style, same timing, by design, so a channel looks consistent whichever method made the video. A method may add its own *decorative* type (a big title, a graphic word) on top, but it never replaces the subtitles.

---

## 3. Length is the user's choice

The wizard's **Format & length** step already has a length field (`video.targetDuration`, with presets plus a custom value). Nothing new is needed there except reading it in the new methods.

Consequences for lemo:

- `K` (max styles in one lemo video) is **derived** from whatever length you pick, not hardcoded:
  `K = clamp(1, ceil(durationSeconds / 3), 8)` → 10 s → 4, 15 s → 5, 30 s+ → 8.
- Segment minimum stays 1.2 s.
- A 60 s lemo video can use up to 8 media; a 10 s short gets 4. That's the only place length affects the look.

---

## 4. Method A — `factory` (default, unchanged)

Nothing changes. Same kits, same stages, same captions, same render. The only addition is the `method: "factory"` field so the pipeline knows which branch to run.

**Acceptance:** re-render an existing run — pixels, frames, duration, loudness all identical to the recorded baseline (SSIM ≥ 0.995).

---

## 5. Method B — `animation` (isolated)

A hand-coded 3D film: real camera, real perspective, painted textures — the ocean/beach/boat prototype, inside the repo.

- Own renderer: Playwright + installed Chrome + ffmpeg, deterministic frame stepping.
- Own scenes and primitives (clean-room; the source skill has no licence).
- Own decorative type.
- Uses the repo's voice, music, SFX and subtitles.
- **No styles.** One look, made well.
- **A closed stage catalog.** A story films only the stage its plan names; there is no fallback, and an unmatched story is refused before a picture is made (§15.13).

**Acceptance:** 10 s @ 1080×1920 = 240 frames exactly, silent video, repo audio muxed, `npm run verify` green.

---

## 6. Method C — `lemo` (isolated, 99 styles)

### 6.1 What lemo is

99 film styles in 15 categories — watercolour, risograph, ink wash, Swiss graphic, maps, charts, globes, comics, newsreel… Each is a text description of how a film should look, plus a demo. **It is not a renderer:** it says *how* to draw, the drawing is still code.

### 6.2 What we build

1. **99 packs** — each style turned into machine-readable data: palette, texture, type treatment, motion, the medium it suits, what breaks it, 9:16 fitness, whether it needs an image generator.
2. **12 medium renderers** — map, chart, diagram, type-only, document, painting, print, sketch, 3D object, globe/orbital, light/abstract, film stock. A style is a *treatment* of a medium, so 99 styles need 12 renderers, not 99.
3. **A lemo-only style guide** — one palette, one type, one grain, one tempo, held across the styles used **within a single lemo video**, so a multi-style lemo video still reads as one film. It applies to lemo only and never leaks into A or B.
4. **A router** — decides per beat which medium and which style.

### 6.3 The router (lemo only)

1. Split the story into beats (times already come from the voice).
2. Classify each beat's **medium** — map, chart, globe, diagram, quote…
3. Keep only packs that do that medium, survive 9:16, need no image generator, and aren't marked broken.
4. Score on subject fit, contrast with the previous segment, cost. Deterministic tie-break.
5. Apply hard rules: ≤ `K` styles, ≥ 1.2 s per segment, changes only on beats, first and last segment use the guide's default style, every change has a written reason.
6. A critic pass may veto a choice and pick the next best from the same list. It cannot invent styles or change timing.

### 6.4 The 3 styles that need an image generator — skipped

**Manga Panels**, **Text Flash Cuts**, **Comic History Cartoon** draw characters using an AI image model. You said skip them, everything offline.

- They are ingested and marked `status: "unsupported"` with the reason.
- The router never selects them.
- The UI shows 96 usable styles, and says why the other 3 are unavailable.
- No image-provider dependency, no cost, no network call.
- If an image model is ever added (we already pay for AI models), flipping those three on is a config change, not a rewrite.

### 6.5 Fidelity, honestly

| Level | Meaning |
|---|---|
| `f0` | palette + grain + type on a generic drawing of the medium — usable, shallow |
| `f1` | real medium renderer + the style's texture, inks, motion — close |
| `f2` | bespoke recipe for that one style — could pass as the original |

Day one: all 96 usable styles at `f0`. Promotion to `f1`/`f2` happens in batches, driven by actual use. A style that can't work is marked `unsupported` rather than rendering a bad frame.

**Acceptance:** 96 packs validate and route; one lemo video with ≥ 3 media renders end to end and reads as one film.

---

## 7. Pipeline

```
premise ─► script ─► voice + music + SFX ─► audio.wav  (repo, shared)
                            │
                    beats + cue map + subtitles  (repo, shared)
                            │
                  method chosen in the wizard
                            │
          ┌─────────────────┼─────────────────┐
          ▼                 ▼                 ▼
       method A       method B          method C
       factory      animation          lemo
          └─────────────────┼─────────────────┘
                            │
              ┌─────────────┼─────────────┐
              ▼             ▼             ▼
          (silent video)      D      silent video
          exact frames   cinematic   (own captions)
          (own captions)
              └─────────────┴─────────────┘
                            ▼
                  mux repo audio → final MP4
```

One video, one branch. The branches meet only at the final mux.

---

## 8. Wizard change (one control)

On the **Format & length** step (`ui/src/pages/create/SetupSteps.tsx`), add:

- **Method** — a segmented control: `Factory (default)` · `Animation` · `Lemo` · `Cinematic`.
- When `Lemo` is selected, a second control appears: **Style: Auto** (router chooses) or **Force: <style name>** (you pick one).
- Length stays exactly as it is today (`video.targetDuration`).

Everything else in the wizard is untouched. The choice is stored on the run and read by `generate.ts` (`--method`, `--lemo-style`).

---

## 9. Repo layout

```
src/methods/
  factory/     # method A — thin wrapper over today's pipeline; otherwise untouched
  animation/   # method B — own renderer, scenes, captions
  lemo/        # method C — packs, 12 media renderers, router, style guide
  cinematic/   # method D — hand-drawn ink/cel/paint kit, ported with permission
src/shared/
  captions/    # the caption overlay layer shared by canvas methods (B and D)
```

---

## 10. Phases

| # | Phase | Days |
|---|---|---|
| 0 | Baseline + docs (`docs/factory/23-visual-methods.md`) | 0.5 |
| 1 | `method` field, registry, factory passthrough | 0.5 |
| 2 | Wizard: method + lemo style controls | 0.5 |
| 3 | Method B: renderer, scenes, captions | 3 |
| 4 | Method C: ingest 96 usable packs + audit | 2.5 |
| 5 | Method C: 12 medium renderers + style guide | 2.5 |
| 6 | Method C: router + critic | 3 |
| 7 | Method C: render path + multi-style showcase film | 1.5 |
| 8 | Options CLI, comparison tool, verification | 1 |
| B1 | Method D (cinematic): port + any-aspect framing shell | 0.5 |
| B2 | Method D: design sheet, vertical-safe framing, example stage | 0.5 |
| B3 | Method D: three stages, one lead cast, transitions | 3 |
| B4 | Method D: director integration + gates | 2 |

**Total ≈ 16 working days with two agents.** Phases 3–5 (B built, C partial) are independent of phases B1–B4 (cinematic, done). Sound work (Phase S) runs after A–C phases complete.

**Status (2026-11-23):** phases 0-3 done, then method B was reopened. A (`factory`), C (`lemo`) and D (`cinematic`) are built and available. Animation is **not selectable** while its stage library is rebuilt: the sea-for-everything fallback is gone, the director must name a stage from a closed catalog, the review shows that stage and its reason before approval, and an unmatched story is refused (§15.13, §15.14). Lemo's ten mediums animate with structural per-style traits (motion gate 10/10) and it became selectable after method-aware planning and the no-invented-numbers guard (`25-lemo.md`). Each method's gate and evidence live in its own doc.

---

## 11. Verification

### 11.1 Isolation (proves "do not mix")

- [ ] `src/methods/factory/**` imports nothing from `animation/**` or `lemo/**` — import-graph test fails the build on violation.
- [ ] `animation/**` imports nothing from factory or lemo.
- [ ] `lemo/**` imports nothing from factory or animation, except types in `src/shared/**`.
- [ ] `cinematic/**` imports nothing from factory, animation or lemo; it reads only vendored JS from its own `vendor/` folder.
- [ ] `src/shared/**` contains no palettes, no type, no renderers, no styles — only spec, timing, audio, subtitles, mux, probe.
- [ ] At runtime, each method run loads zero other-method components.

### 11.2 Per method

- [ ] **A:** baseline run re-renders identically (frames/duration/loudness, SSIM ≥ 0.995).
- [ ] **B:** 900 frames for 30 s @ 30 fps, silent video, repo audio muxed, `method:check` green.
- [x] **C:** multi-media film renders, exact frames, one audio stream, `verify` green. (`demo-depth-lemo`: 7 mediums, 900 frames, 30.02 s, one audio stream, `verify` PASS.)
- [ ] **D:** stills at 1920×1080 / 1080×1920 / 1080×1080 / 1080×1350 / 4K, correct fps and frame count, no letterbox bars, deterministic repeat (SHA-256 match).
- [ ] All four: audio duration = video duration ± 1 frame; loudness within ±1 LU.

### 11.3 Shared assets, actually shared

- [ ] Same run time, four methods: identical audio waveform (compare RMS per second) and identical subtitle text/timing.
- [ ] Subtitles render in all four with the repo's caption style.
- [ ] Voice/music/SFX are not regenerated by B, C or D — they consume the existing track.

### 11.4 Lemo internals

- [x] 96 packs validate; 3 marked `unsupported` with the reason "needs image generator".
- [x] Router deterministic; `K` derived from the chosen length and never exceeded; no segment < 1.2 s; no `unsupported` or `needsImageGen` style ever selected.
- [x] Every style change has a written reason and sits on a beat boundary.
- [ ] Compilation test: 5 reviewers, ≥ 4 say "this is one film" for a 3-media lemo video.

### 11.5 Wizard

- [ ] Method control persists into the run and is honoured by `generate.ts`.
- [ ] Choosing Lemo shows the style control; Factory, Animation and Cinematic don't.
- [ ] Length control still works exactly as before for all four.

---

## 12. Legal

- **lemo styles:** commercial and client films are explicitly permitted; no credit needed for the film. **Not permitted:** redistributing or selling the style docs. Never expose pack text in a UI, API, export or error message.
- Source clone lives outside the repo (`Desktop\lemo-src`); only our adapted packs are committed.
- If the factory is ever open-sourced, packs go behind a removable build flag.
- **animation skill:** no licence stated → clean-room reimplementation only.
- **cinematic kit:** ported with the user's written permission from `C:\Users\Narwal\Downloads\cinematic\cinematic` (2026-11-21). Provenance and what changed are recorded in `src/methods/cinematic/NOTICE.md`. The vendored Python audio synth is not used — the repo's shared audio spine handles all sound.

---

## 13. Pitfalls

- Never let one method import another's code — the import test exists for this.
- Keep style logic inside `src/methods/lemo/`; `src/shared/` is plumbing only.
- `ffmpeg -pattern_type glob` doesn't work on Windows → contiguous `%d`.
- Raw AAC needs `-f mp4`.
- A 16:9 vignette at 9:16 shows a ring → disable or make it aspect-aware.
- Bundled Chromium has no GPU → `playwright-core` + `channel: "chrome"` + `--use-angle=d3d11`.
- Flat/toon materials band on big planes → standard material + painted texture.
- Screen-space sky gradients flip to night-blue when the camera tilts → sky sphere.
- Tiny detail at 9:16 reads as dirt → delete or scale up.
- Cinematic kit is authored in 1920×1080 art space; a 9:16 frame shows only ~607 px of width → every shot needs a focus point and a vertical-safe box (x 660–1260, y 120–960). Design both crops in the design sheet.
- The vendored kit has its own Python audio synth — deliberately not used. The repo's shared audio spine handles all sound; the synth's architecture informs Phase S only.

---

## 14. Open items

1. **Animation method (B):** reopened on 2026-11-23 after a wizard film rendered the sea for an unrelated story. The fallback is deleted, the method is not selectable, and it returns only when the 8-story coverage bar in §15.13 passes. The stage plan is in `animation-stage-library.md` (planning notes).
2. **Editor smart re-render for method B:** per-stop `pose` field (side/scale/overflow) is in the schema; the Inspector panel and still-preview endpoint are in progress (Agent C). Segmented re-render (only the affected stop re-renders) not yet built.
3. **Cinematic (D):** built and available (2026-11-22). The deep stage passed the stills / determinism / clip / full-film gate; see `26-cinematic.md` § Evidence. A planned story is timed by its beats but still drawn by the coast stage; a story-specific stage is future work.
4. **Lemo (C):** available (2026-11-23). Ten mediums with sustained motion, structural per-style traits (96 styles), a sheet at `?tab=styles`, 2 s loops and an editable per-scene storyboard; motion gate 10/10, determinism 10/10. Plans for the non-factory methods skip the breakdown/library match and gate 2, and a data medium runs only when `spec.data` carries the figures. The A2 30 s showcase was rejected 0/10 and stays on disk as the wrong take; the 15 s pilot and 30 s film still await the user's frame sign-off. See `25-lemo.md`.
5. **Sound (Phase S):** curated music + SFX, score block, stems, depth-aware bed — starts after A–C phases complete.

---

## 15. Execution log (measured, not planned)

Everything here was observed on this machine. A number not in this table does not exist.

### 15.1 Environment

| Item | Value |
|---|---|
| Branch | `dev` |
| Commit at start | `658df74 issue fix or video generation error` |
| Platform | Windows (win32), Node 22 |

### 15.2 Baseline tests (Phase 0)

`npm test` → **985 tests, 983 pass, 1 fail, 1 skipped**, 62 s.

The one failure is **pre-existing and unrelated** to the visual-methods work:

```
not ok 244 - one entry per world catalog model; the cast catalog's id and tags fold into it by file
  src/generator/library/registry.test.ts:84
  Expected values to be strictly equal: 43 !== 40
```

Three catalog models were added without updating the expected count. Left as-is (not our change, and fixing it by guessing the intended number would hide a real drift). `npx tsc --noEmit` is clean.

`npm run lint` also **already fails** on the branch, in files this work does not touch:

```
[icons] 4 emoji/symbol glyph(s) found in ui/src
  ui/src/api.ts:906            [—]
  ui/src/components/MemoryMeter.tsx:38,69   [–]
  ui/src/pages/create/PlanStep.tsx:732      [—]
```

`eslint` and `tsc` both pass; only the icon gate (`scripts/check-ui-icons.mjs`) fails, on four em/en dashes used as UI text in three untouched files. Recorded rather than "fixed" silently — replacing a dash with a lucide icon is a visual decision, not a lint cleanup.

### 15.3 Baseline video (Phase 0)

An existing rendered run, re-verified rather than re-rendered (same spec, same pipeline path the factory method calls):

| Field | Value |
|---|---|
| Run | `documentary-about-phones-and-how-they-evolved-d9711d` |
| File | `output/…/video.mp4` (7.7 MB) |
| Picture | 1080×1920, h264 High, 30 fps |
| Frames | **900** (30.00 s) |
| Audio | AAC LC, 48 kHz, stereo |
| `npm run verify` | **PASS — continuous audio energy** |

Full-length numbers (render wall clock, loudness LUFS) are recorded the first time
method A is re-rendered end to end in Phase 1 acceptance.

### 15.4 Phase log

| Phase | State | Evidence |
|---|---|---|
| 0 — baseline + docs | **done** | this section; baseline video above |
| 1 — method seam, zero behaviour change | **done** | `src/methods/**`, `npm run method:list`, 9 new tests green, tsc clean |
| 2 — wizard controls | **done** | Method cards on the Format step; `method`/`lemoStyle*` in the payload; tsc clean |
| 3 - animation method (B) | **done, card held for rework** | renderer + `sea`/`sky`/`landscape`/`space`/`city`/`interior`/depth/bars stages; the plan chooses a catalog stage, the review shows it, and all eight premises passed the gate (§15.21). The `sky`, `city` and `bars` art was rebuilt after picture review and signed off on 2026-11-24 (§15.22), then the card was held again the same day when review found the narration too terse and the picture static within a scene (§15.23). |
| 4 — lemo packs | **done** | 99 packs, 96 usable, 3 marked unsupported; `auditPacks()` and 13 tests green |
| 5 — lemo media + house look | **done** | 10 mediums built; 61 new styles across film-stock, painting, 3d-object, print, sketch, light-abstract (see `25-lemo.md` § Gate A) |
| 6 — lemo router | **done, gated** | deterministic per-beat router, K and 1.2 s minimum; forced mode wired to `settings.lemoStyle`; every medium reachable by cue (tests 24/24) |
| 7 — lemo render + showcase | **A2 done, rejected 0/10** | 7-medium 30 s depth film: 7/7 stills PASS, −14.1 LUFS / −1.2 dBTP, one audio stream, `verify` PASS (`25-lemo.md` § Gate B). Kept as the labelled wrong take. |
| A3 — motion + traits | **done, gated** | all ten mediums animate; frozen motion gate 10/10 (3 spans each); determinism 10/10; `65fb61d` |
| A3 — picker + storyboard | **done, awaiting look** | 96 stills + 10 loops, sheet at `?tab=styles`, per-scene overrides via `plan-store`; `a51bdd3` |
| Phase 5 — data spine + bars | **done, gated** | `spec.data` now feeds lemo's chart/diagram/document; `kind: "bars"` renders a real chart in B/C/D instead of falling through to sea/coast; `bars-gate` 13/13, stills probed and inspected, determinism green; `b9973dd` |
| 8 — options, comparison, verification | not started | — |
| B1–B4 — cinematic method (D) | **done** | deep film gate green, `available: true`; story specs timed by beats and validated with fallback (15.11) |

### 15.5 What Phase 1 actually did

- `src/generator/spec.schema.ts`: added `METHODS`, `MethodId`, `LEMO_STYLE_MODES`,
  `LemoStyleMode`, and three **optional** settings fields — `method`,
  `lemoStyleMode`, `lemoStyle`. Absent `method` means `factory`, so no existing
  spec changes shape (verified: `npm test` and `tsc` unchanged after the addition).
  A `superRefine` rejects `lemoStyleMode: "forced"` with no `lemoStyle`.
- `src/methods/types.ts` — `MethodContext`, `MethodResult`, `MethodImpl`.
- `src/methods/factory/index.ts` — thin adapter over the unchanged `renderChunked`.
- `src/methods/animation/index.ts`, `src/methods/lemo/index.ts` — honest
  `available: false` stubs with a readable "not built yet, see Phase N" error.
- `src/methods/index.ts` — registry + `resolveMethod`, `methodIdOf`, `listMethods`.
- `src/methods/index.test.ts` (7 tests) and `src/methods/isolation.test.ts`
  (the build-time "do not mix" check).
- `src/generator/generate.ts`: the render step now asks `resolveMethod(spec)` for
  the picture and refuses an unavailable method with a readable error. The
  chunked path calls `method.render(...)`, which for `factory` is the same
  `renderChunked` call with the same arguments; the non-chunked factory path
  (Remotion CLI) still runs exactly as before.
- `scripts/methods-list.ts` + `npm run method:list`.
- `npx tsc --noEmit` clean; the 8 new tests pass.

### 15.6 What Phase 2 actually did

- `src/methods/types.ts` now holds `METHOD_INFO` — one pure catalogue (label,
  summary, `available`, `note`) that the server, the CLI and the UI all read.
  Each implementation takes `available`/`summary` from it, and a test fails if
  they drift.
- `ui/src/pages/create/wizard.ts`: `VideoSettingsForm` gains `method`,
  `lemoStyleMode`, `lemoStyle` (defaults `factory` / `auto` / blank, so saved
  older settings load unchanged). `videoSettingsToPayload` sends `method` and,
  for lemo, the style choice. A saved value for a method that is not available
  is reset to `factory` on load, so an unbuildable choice can never be created.
- `ui/src/pages/create/SetupSteps.tsx`: the Format step gains **How it's made** —
  one card per method, built from `METHOD_INFO`. Factory, Lemo and Cinematic are
  selectable; Animation renders disabled with its note while its stage library
  is rebuilt. For Lemo the Auto / One style chips and the style-id field appear.
  The step also says how the video is made in the Summary row, and the
  shopping-list switch only shows for the factory (the other methods draw their
  own picture and never shop the 3D library).
- `src/generator/generate.ts`: `--method`, `--lemo-style`, `--lemo-auto` flags,
  documented in the usage header. `--settings-json` already carries the field
  from the server, so the wizard path works without new CLI plumbing.
- `npx tsc --noEmit` clean; `eslint` clean on every touched file.

Final full-suite run after Phases 0–2: **994 tests, 992 pass, 1 fail, 1 skipped** — the same single pre-existing `registry.test.ts` failure, unchanged, and the 9 new method tests pass.

### 15.7 What Phase 3 has actually built so far

Method B is a clean-room reimplementation. The animation skill folder has no
licence, so nothing was copied from it; the prototype's own `kit.js` also
descends from that skill and was used only as a reference for what the *film*
looks like, not as source. What exists now is written against the Three.js and
Playwright APIs directly.

**Files**

| File | Role |
|---|---|
| `src/methods/animation/renderer.ts` | esbuild → static server → Playwright + installed Chrome → `renderAt(t)` per frame → ffmpeg pipe → MP4. Also `stillsAnimation` for the art loop. |
| `src/methods/animation/scene/kit.ts` | Seeded RNG, easing, sky sphere, painted textures, sun rig, glow. |
| `src/methods/animation/scene/boat.ts` | Lofted hull (not boxes), tan sheer strake, deck, gunwale, curved lateen sail, rigging. |
| `src/methods/animation/scene/sea.ts` | The approved hero stage: deep sky, cream horizon, soft sun, per-vertex water gradient, wake ring. |
| `src/methods/animation/scene/main.ts` | Browser entry; `window.renderAt(t)` + `__ready`. Recipe dispatch (`sea`, `depth`). |
| `src/methods/animation/index.ts` | The `MethodImpl`: spec → `SceneData` → renderer. Refuses a spec with no chosen stage; `available: false` while the stage library is rebuilt. |
| `scripts/method-stills.ts` | `npm run method:stills` — PNG stills for art review. |
| `scripts/method-clip.ts` | `npm run method:clip` — short silent clip, the render gate. |

**Art direction.** The reference is the approved prototype hook
(`build/compare/skill-hook.jpg`): deep blue sky, a cream haze band on the
horizon, a soft low sun with a wide halo, deep teal water, one sailboat with a
pale sail and a wake ring, and the lower half calm because captions land there.
The first in-repo still was a pastel beach with an inverted sky gradient, a
blown-out sun, rocks floating *inside* the water and a wet-sand strip that read
as a beige step. That pass was thrown away rather than tuned.

**Measured (this machine, 2026-11-20).**

| Check | Result |
|---|---|
| Stills | 1080×1920 PNGs at 1, 4, 6, 9, 11 s |
| Clip, draft | 90 frames · 540×960 · h264 · 30 fps · **6.2 s** render (3 workers) |
| Clip, full | 45 frames · 1080×1920 · 30 fps · **6.5 s** render → ~7 fps → a 900-frame film ≈ 2.2 min |
| Determinism | same still rendered twice in separate browser launches: identical SHA-256 (`0688B6C5…D209BBCAF`) |
| Sky banding | measured column through the gradient: +1–2 RGB per 4 px, no step; the visible "line" in previews is a mach band, not geometry |
| Tests | 995 total, 993 pass, 1 pre-existing fail, 1 skipped |
| `tsc` / `eslint` | clean on every new file |

**Not done at this point (the stage gap remains; availability changed later — see 15.12):**

- Only two stages exist: `sea` (one shoreline) and `depth` (the data film in
  §15.8). Buildings, interior, abstract and weather stages are unbuilt.
- The stills gate in §9 was not yet signed off then; it was signed off by
  measurement on 2026-11-23.

**How to look at it now**

```bash
npm run method:stills -- --demo --at 2,6,10
npm run method:stills -- --demo depth --at 1.2,6.5,14.5,26.6
npm run method:clip   -- --demo --seconds 3
npm run method:clip   -- --demo depth --seconds 30 --scale 0.5 --mux --id demo-depth
```

Both write under `build/`, both accept `--run <id>` to use a real spec instead
of the demo scene.

### 15.8 Phase 3b — the data film ("How deep is the ocean?")

The shoreline proved the method can hold a mood. It could not prove it can
carry *information*, which is most of what the factory makes. So Phase 3b adds
a second stage whose whole job is to show numbers: one continuous dive from the
surface to the Challenger Deep, with the counter climbing beside it.

**Files**

| File | Role |
|---|---|
| `src/methods/animation/depth-plan.ts` | The pure timeline: stops, holds, `depthAt(t)`, `toWorld`. No three.js, no DOM, so the stage, the HUD and the demo's captions all read one truth. |
| `src/methods/animation/scene/depth.ts` | The 3D dive: water column, overhead light, marine snow, the hull we came from, and one silhouette per stop. |
| `src/methods/animation/scene/depth-hud.ts` | The readout: counter, ruler with a tick per stop, the current stop's name and note, the closing source card. DOM, so the figures stay crisp. |
| `src/methods/animation/scene/overlay.ts` | Captions, drawn with the spec's own `CaptionLook` — the same words and look the factory uses. |
| `src/generator/caption-fonts.ts` | One font list shared by the factory HUD and method B's overlay. |
| `src/generator/render/soundtrack.ts` | `soundtrackKey` + `muxSoundtrack`: the shared audio spine. Renders or reuses the mastered track, then `-c:v copy`. |
| `src/methods/animation/depth-plan.test.ts` | The plan holds its numbers: order, arrival, the whole hold, monotonic descent, the scale elbow. |
| `scripts/method-demo.ts` | The keyless demo specs (`sea`, `depth`). |

**The numbers, and where each one comes from.** Every stop is a real, cited
comparison; nothing is rounded to sound better.

| Stop | Depth | Source |
|---|---|---|
| Recreational dive limit | 40 m | PADI open-water depth limit |
| Deepest scuba dive | 332 m | Ahmed Gabr, 2014 — Guinness World Records |
| Burj Khalifa | 828 m | Total height of the building |
| RMS Titanic wreck | 3 800 m | Wreck site, North Atlantic |
| Mount Everest | 8 849 m | 2020 joint China–Nepal survey |
| Challenger Deep | 10 935 m | NOAA |
| Mean ocean depth | 3 700 m | NOAA (closing line) |

**Honest scale.** 1 world unit = 50 m down to 1 000 m, then 1 unit = 250 m.
A true-scale trench would sit 10 935 units away and nothing would be visible, so
the axis is piecewise — and the rail says so on screen, at the elbow:
*"scale compressed below 1 000 m"*. The ruler ticks are placed by the same
`toWorld`, so the label is attached to the geometry it describes, not to a
guess.

**One plan, no drift.** The caption for a stop is written from that stop's own
window (`depthPlan`), and the counter is a `Math.round` of the same `depthAt(t)`
the camera uses. The camera therefore lands on 40 m exactly when the caption
says 40, and stays there for the whole hold. A test pins this: depth is
constant from arrival to the end of each stop, and never goes backwards.

**Measured (this machine, 2026-11-20).**

| Check | Result |
|---|---|
| Stills | 1080×1920 PNGs at 1.2, 6.5, 10.5, 14.5, 18.5, 22.6, 26.6, 28.9 s |
| Clip | 900 frames · 540×960 · h264 High · 30 fps · **39.7 s** render (3 workers) |
| Container | 30.00 s · video 540×960 h264 + audio AAC LC 48 kHz stereo · 2.2 MB |
| Audio spine | `muxSoundtrack` rendered the track once (5.9 s) then **reused** it on the re-run (3.5 s), video copied, not re-encoded |
| Determinism | same frame twice: identical PNG (the plan is pure; the stage is a function of `t`) |
| Plan tests | 6 / 6 |
| `tsc` / `eslint` | clean on every touched file |
| Suite | 1008 tests, 1006 pass, 1 pre-existing fail (`registry.test.ts:84`, 43 ≠ 40), 1 skipped |

**Fixed during this pass, and why it mattered**

- The counter lagged the caption (324 while the words said 332). Cause: stops
  were evenly spaced *time*, while captions were authored separately. Fixed by
  deriving both from `depthPlan`, and by adding the hold to the key track
  instead of a single arrival instant.
- Reference objects were nearly white cutouts floating at mid-frame and
  colliding with the captions. They now sit in the upper third, use a light
  cyan-grey, and are sized per silhouette.
- A diver read as a white sausage at first: capsule radii too fat and limbs
  buried in the torso. Rebuilt as a side profile with clear gaps.
- The trench stop showed a bright hairline that looked like a table edge. The
  seabed is now just a calmer, darker plate.

**Still missing for this stage**

- The dive was the only data shape; Phase 5 added bars (`scene/bars.ts`,
  `scene/22_bars.js`, lemo's `data-content.ts`). Trends and maps are not built;
  this stage claims "depth" and "bars" only.
- The closing card is a static source line, not a sourced footnote per stop.
  Each stop's source is in `note` (on screen) and in the doc above.
- The sign-off that kept the method unavailable at the time was given on
  2026-11-23 by measurement; see 15.12.

### 15.9 Phase 3b, second pass — what the first viewing changed

The first cut of the dive was rejected on sight, in three specific ways: the
water was empty ("in the ocean there are bubbles, fishes, a lot of things"),
the soundtrack was inaudible, and the reference objects "don't look like what
they represent — zero out of ten". This pass is the response. It is recorded at
this length because every item below cost a render cycle to find, and none of
them is obvious from the code.

**1. The objects are drawn plates, not models.**

Every organic subject (diver, liner, tower, whale, bathyscaphe) is a
`CanvasTexture` on a `PlaneGeometry`, drawn in profile at 2–4× the pixels it
will occupy, then tinted by depth. A low-poly mesh of a person or a ship at
540p reads as a toy: the silhouette is wrong, the lighting is wrong, and there
is no way to add the one detail that sells the shape (a regulator, a funnel, a
spire). A plate is a drawing, and a drawing can be right. `Mountain`, lifecycle
and terrain stay geometry because they are surfaces, not silhouettes.

**2. Every plate is multiplied by the depth it sits at.**

`depthTint(m)` is white at the surface and `(0.14, 0.23, 0.30)` at 4 200 m,
with a `^0.55` curve. Two things matter here:

- Plate materials are `MeshBasicMaterial` with `toneMapped: false`, so the tint
  is the whole colour — there is no light response to rescue a bad value.
- The tint must be applied *at construction* (`plate(..., tint)` →
  `mat.color.copy(tint)`), not faded afterwards, or the object's opacity
  animation will overwrite it.

The 3 800 m liner was still white after the first tint pass because the plate's
own face was near-white and the tint only reaches ~0.19 at that depth: it read
as "bright" even though it was dark. The fix was to darken the *drawing* as
well as the tint (black hull, buff funnels) rather than push the multiplier.

**3. Framing maths you must not guess.**

The camera looks down at `LOOK_DOWN = 2.2` from `CAM_UP = 0.7`, so the view is
pitched ~16°. A point at height `h` above the camera on the object plane
`z = -9.5` lands at

```
y_cam = 0.96h + 2.641        z_cam = -0.278h + 9.12
screen = y_cam / (z_cam · tan(23°))
```

Consequences that cost renders:

- The eye-level point (`h = 0`) is already 68 % of the way to the top edge.
- The frame is not symmetric: it reaches `h = +1.14` above the camera and
  `h = −7.7` below it. A prop is clipped the moment its top passes +1.14.
- The 4.1-unit tower fits only because its base sits 3.5 units *below* the
  camera (`CENTRE_DY −2.055` plus `lift 1.32`); a 4.1-unit prop standing at eye
  level would lose 3 units to the top edge.
- An object "placed at its true depth" can still be visible 400 m below the
  camera when it is far away (`z = −46`), because perspective hides the drop.
  Jellyfish were sitting on the captions for exactly this reason.

The practical rule: place props by their *screen band*, then back-solve the
world y. The captions own 62–72 %; the stop label owns 84 %; props live above
55 %.

**4. Life must be placed where it can live, and only shown when the camera is
there.**

- Fish schools: 150 fish at 44 m, 70 at 62 m, 110 at 360 m, 65 at 900 m, 38 at
  3 000 m — each only during its own stop, oscillating around a fixed anchor
  (`cx`), never traversing a `span` that takes the school off-frame (that bug
  is why "there are no fish").
- A school that traverses looks like a school for 2 s and an empty frame for
  the other 8. Oscillate around the anchor instead.
- Jellyfish: only when `|cameraDepth − jellyDepth| < 140 m`, lifted 1.9 units so
  they enter above the captions. Three of them (360, 640, 900 m).
- Whale at 800 m (beaked whales are recorded at 2 992 m), swimming left to
  right below the zone label, clear of the spire.
- Trench floor: amphipod specks only, no fish — nothing with a swim bladder
  lives at 10 935 m. Bubbles only in the sunlit/twilight bands.

**5. Water is not a background.**

- 2 600 marine-snow points with a soft radial map, additive, drifting. At 900
  they were invisible; the frame read as "empty".
- Two bubble systems (small fizz, larger slow bubbles) plus a per-diver breath
  column.
- Three-point light (`HemisphereLight` 0.95, key 1.5, rim 0.7) plus a
  camera-mounted `SpotLight` at intensity 90, on `MeshStandardMaterial`. Flat
  `MeshBasicMaterial` fills were the "sticker" look.
- The seabed is a `floorTexture()` plane whose radial gradient goes to zero at
  the rim, so it dissolves instead of ending on a horizon line. It is placed at
  the prop's bounding-box minimum — anything resting on the bottom needs one,
  or it floats.

**6. The audio bug: muxing is not mastering.**

`muxSoundtrack()` reuses the shared cached WAV and muxes it with `-c:v copy`.
That is correct — but the loudness pass (`masterAudio`, −14 LUFS / −1 dBTP)
lives in `generate.ts`, *after* the render step, not in the mux. So a method
film muxed straight from the cache shipped at −27.6 LUFS, which reads as "there
is no soundtrack" even though the stream is there.

Measured before and after on the same 30 s film:

| | Integrated | True peak | Stream |
|---|---|---|---|
| unmastered mux | −27.6 LUFS | −14.9 dBFS | AAC LC 48 kHz stereo |
| after `masterAudio` | −13.9 LUFS | −1.5 dBFS | AAC LC 48 kHz stereo |

`scripts/method-clip.ts --mux` now runs the same master, so the gate measures
what ships. The rule for every future method: **if you mux, you master.**

**7. Measured (this machine, 2026-11-20, second pass).**

| Check | Result |
|---|---|
| Stills | 6 × 1080×1920 PNG at 6.5 / 10.5 / 14.5 / 18.6 / 22.6 / 26.6 s |
| Clip | 900 frames · 1080×1920 · h264 High · 30 fps · **190.4 s** (3 workers) |
| Container | 30.00 s · 11.84 MB · video + AAC LC 48 kHz stereo |
| Audio | track reused from cache (13.5 s mux) then mastered −27.6 → −13.9 LUFS |
| Determinism | repeated stills byte-identical (the stage is a pure function of `t`) |
| `tsc` / eslint | clean on `depth.ts`, `method-clip.ts` |
| Suite | 1009 tests, 1007 pass, 1 pre-existing fail (`registry.test.ts:84`), 1 skipped |

**8. The iteration loop, in three commands.**

```
npx tsx scripts/method-stills.ts --demo depth --at 6.5,10.5,14.5,18.6,22.6,26.6
npx tsx scripts/method-clip.ts  --demo depth --seconds 30 --mux --workers 3
& $ffmpeg -hide_banner -i build/method-clip/how-deep-is-the-ocean.mp4 -af ebur128=peak=true -f null NUL
```

The stills run wipes `build/method-stills/stills/` on every invocation, so
render every time you want to compare; a 6-still pass is ~35 s. A 30 s/1080p
clip is ~3 min. Probe audio with the full ffmpeg
(`C:\Users\Narwal\AppData\Local\Programs\Open Design\resources\app\node_modules\@ffmpeg-installer\win32-x64\ffmpeg.exe`),
not Remotion's bundled build, which has no `ffprobe`.

**Still missing**

- The animation stills gate (§9) is not signed off, so `available` stays
  `false`.
- Fish are still graphic marks rather than animals; a school of 150 at 540p
  reads as a school, but an individual fish does not read as a species.
- The trench floor is a lit haze; real hadal footage is near-black with a
  narrow lamp pool and drifting particulates.
- One data shape existed (a dive); Phase 5 added bars. Trends and maps are not built — no film has asked for them yet.

**Everything above is collected as constants and rules in
[24-animation-cookbook.md](24-animation-cookbook.md)**, together with the
one-command gate (`npm run method:check`) and a symptom → cause → fix table. Use
that page to build the next stage; use this one to know why the rules exist.

### 15.10 Phase 3b, third pass — the toolbox (2026-11-20)

The second pass proved the method can carry a film. It also proved that finding
things out was the expensive part: the frame maths, the plate sizing, the tint,
the life placement, the audio rule and the failure modes were each learned with
a render. This pass turns all of it into reusable parts, so the next stage
starts from them instead of from a blank file.

**Added**

| Piece | Role |
|---|---|
| `scripts/method-check.ts` + `npm run method:check` | The whole gate in one command: stills → clip → mux → the shared master → measurement, with PASS/FAIL and a non-zero exit. |
| `scripts/method-demo.ts` `stillTimesForArgs()` | Each demo names the moments worth judging, so the gates do not hard-code stage times. |
| `docs/factory/24-animation-cookbook.md` | Every constant and rule: frame projection table, plate recipe and sizing, light rig, water, life table, seabed, data spine, audio, cost, symptom → fix. Linked from HANDOFF and the docs README. |

**Corrected in §15.9**

The earlier note said "a 4.1-unit tower reaches the top edge". That is only true
because the tower's base sits 3.5 units below the camera. The frame itself is
asymmetric: at the object plane it spans `h = +1.14` above the camera to
`h = −7.7` below it, and anything whose top passes +1.14 is clipped. The
projection table and the screen-band rules are now in the cookbook §3.

**First gate run (2026-11-20, `--demo depth`)**

| Check | Result |
|---|---|
| Stills | 6 × 1080×1920, one per stop |
| Clip | 900 frames · 1080×1920 · 30 fps · 3 workers · **143.7 s** |
| Duration | 30.02 s (asked 30.00) |
| Audio stream | AAC LC 48 kHz stereo |
| Integrated | −13.9 LUFS (target −14) |
| True peak | −1.5 dBTP (ceiling −1) |
| Size | 12.40 MB |
| Verdict | all checks passed |

The clip has now measured 144 s and 190 s on the same machine and the same
scene, so the budget in the cookbook is a range, not a constant: machine load
matters more than the frame count.

**What this saves.** The old loop was three commands, two of them easy to run
without the third, and the missing master is exactly how a cut shipped at
−27.6 LUFS. Now one command either passes every check or fails loudly, and the
constants a new stage needs are written down instead of rediscovered.

### 15.11 Method D landed; a planned story now steers its own cuts (2026-11-22)

Method D (`cinematic`) moved from gate-pending to selectable, then closed its
last open phase (B4). The move took eight commits: the deep stage with a
continuous depth axis, a determinism proof, multi-aspect stills, the clip gate,
the full-film gate, a font-load fix, two art passes, and the availability flip.
The final deep-film gate is in `26-cinematic.md` § Evidence: 30.02 s at
1080×1920 / 30 fps, H.264 + AAC 48 kHz stereo, **−14.0 LUFS**, **−1.3 dBTP**,
11.71 MB, SFX 8/8, beds 2/2, 900 frames in 18.4 s.

Determinism was the one finding that changed the renderer, not the art. The
font fix was necessary but not enough: a frame at `t=13` still moved by one LSB
in green/blue depending on whether it was captured first, second or fourth.
Chrome was converting the canvas through the monitor profile on some readbacks
(forcing sRGB cut 610 624 differing pixels to 6), and the readback path settled
over the first grabs (the last 6 pixels). `openPage` now pins
`--force-color-profile=srgb` and draws/reads/discards two frames before any
real grab. `t=1.50s` (`737aea83…8b6100`) and `t=13.00s` (`8b8d82fd…eb4d31`)
then hash identically as the first, second or fourth still and across separate
processes.

**B4, the direction path.** `cinematicDataFor()` now tries four direction
sources in order and uses the first that parses and covers the film exactly:
an explicit block, a `data.kind === "depth"` film, a planned story's timed
beats, then the reviewed coast demo. A candidate that fails the schema or
leaves a gap is recorded in `data.warnings` and the next source is used; a
malformed block can no longer crash or blank a render.

`scene/beat-shots.ts` times the coast stage's three shots from the story's
beats: the beats are split into three contiguous groups and each group's first
beat starts its shot; the hook and tail are absorbed by the first and last
shots. The middle shot's action follows the covered beats' pace
(`quick → lift`, `linger → rest`, else `lean`). Untimed beats, fewer than two
usable cuts, or a split that would collapse a shot fall back to the reviewed
35/35/30 rhythm. Names and focus stay on the three shots the stage registers,
because `shot()` ignores unknown names and any invented name would render black.

Measured on a keyless 30 s spec with nine timed beats
(`output/demo-story-cinematic`):

| Check | Result |
|---|---|
| Stills | 3/3 PASS at 1080×1920, `edgeBlack 0.00%`, `frameStd` 46.5–49.1 |
| Full render | 900/900 frames, 1080×1920, H.264, silent, **21.1 s** |
| Beat cuts | 13.33 s and 20.67 s (beats 4 and 7), not the 10.5 / 21 default |
| Fallback tests | invalid schema → coast; 6 s block in a 30 s film → coast; both reported in `warnings` |
| Deep film | `t=1.5` and `t=13` still `737aea83…` / `8b8d82fd…`, byte-identical on repeat |

**Honest limit:** the picture is still the coast stage's hat story. A planned
story now sets the cuts and pacing, not the subject. Painting a story-specific
stage is the next real picture step, and it is listed as such in
`26-cinematic.md` § What's left rather than claimed here.

### 15.12 Round 5 — animation becomes selectable (2026-11-23)

The user asked for the fourth card to work. `METHOD_INFO.animation.available`
is now `true`, its note is gone, and the card summary states the honest scope:
"Hand-coded 3D film with a real camera: coasts and data films today."

Gated by measurement on the **no-data path a wizard video takes** (`--demo`,
14 s, no `spec.data`), after the demo was given the content a real plan has:

| Check | Result |
|---|---|
| Stills | 3/3 `ok` at 1.2 / 4.2 / 7.6 s, 1080×1920 |
| Clip | 420 frames, 14.02 s, H.264, AAC 48 kHz stereo, 1.21 MB |
| Loudness | −14.2 LUFS (target −14), −1.3 dBTP (ceiling −1) |
| SFX / beds / music | 2/2 resolved (1 library, 1 synth), 1/1 bed, `ambient` |
| Voice windows | 4 lines, hook excluded, slack 1.64 / 0.84 / 1.44 s |
| Frames | boat and wake move between 1.2 s and 7.6 s; captions clear of the subject |

The sea demo used to declare music only, so three gate rows (SFX, beds, voice)
could never pass and the gate could not certify the spine for the path being
enabled. It now declares narration, an `ocean_waves` bed and two cues. Narration
runs on **KittenTTS 2** (`Bruno`) because VoxCPM2 needs ~6 GB of free commit and
the machine had 3.9 GB; mux and mastering are the same spine for either engine.

**Honest limit, stated on the card and in the cookbook:** `recipeFor` chooses
`depth` or `bars` only from `spec.data`, else a coastal cue, else `sea`. A
wizard plan never writes `spec.data`, so every wizard video renders the sea
stage whatever its subject. Checked on a real 15 s pipeline spec (`Endless
Day`, rendered under `output/animation-wizard-check`): the picture, audio and
mastering checks pass; the one failing row was a stale caption fit in that
reused pre-fit spec (a 1.60 s voice line inside a 1.20 s caption window), not a
renderer property. More stages are future work.

**Reversed the same day.** The fallback this paragraph describes is deleted and the
card is disabled again; see 15.13.

**Commit:** `192ba34`; suite 1203 pass / 1 pre-existing world-catalog failure /
1 skipped, `tsc` and eslint clean, UI build success.

### 15.13 Round 5b — the fallback removed, the card taken back (2026-11-23)

A wizard film (*Endless Day*, a sun-never-sets story) selected Animation and
rendered the sea stage for its whole 15 s. `recipeFor` returned `sea` for
anything that was not a data film or a coastal keyword, and the review screen
never named the stage, so the first sight of the decision was the finished
picture. The user's reaction was right: a caveat on the card is not disclosure.

**Decision: no fallback, at all.**

- `src/methods/animation/stages.ts` is now the only chooser. Its catalog holds
  the stages that exist and have passed their gates (`sea`, `depth`, `bars`
  today; `sky`, `landscape`, `space`, `city`, `interior` join it as they land).
- `spec.data.kind` names a data film exactly; `spec.animation.stage` names a
  story stage. Anything else resolves to `null`, and `stageProblem()` explains
  why before a render starts. There is no keyword path.
- `METHOD_INFO.animation.available` is `false`, with a note saying the stage
  library is still being built. The wizard already falls back to `factory` for
  an unavailable method.
- The card returns only after the 8-story coverage bar passes: sun never sets
  (`sky`), Moon disappears (`space`), tallest mountain (`landscape`), city that
  never sleeps (`city`), inside a volcano (`interior`), ocean depth (`depth`,
  existing), a number compared (`bars`, existing), a coastal story (`sea`,
  existing). Each needs a correct stage named by its plan, 3 approved stills and
  the 14-check `method:check` gate.
- The demos declare their stage explicitly (`animation.stage`), so the gate
  exercises the same contract a wizard plan does.

**Regression tests:** `stages.test.ts` — a no-data, no-coast spec has no stage
and is refused; an unknown id is refused; a data stage cannot be borrowed
without its block. `index.test.ts` — animation has a renderer but is not
available and carries its note.

This is not a gate failure. The measured sea and depth evidence stands; the
scope claim was wrong.

**Commit:** `0c6be64`. **Suite after this change:** 1211 tests, 1209 pass, 1
pre-existing world-catalog failure, 1 skipped; `tsc`, eslint on touched files
and the UI build clean.

### 15.14 Phase 1 — the plan chooses the stage, the review shows it (2026-11-23)

The seam that was missing from the incident:

- **The director chooses.** For `method: "animation"` only, the director prompt
  gains a `STAGE` block built from `stages.ts` (id, label, what it draws, when to
  choose it), and the JSON shape gains `"stage"` / `"stageWhy"`. The factory,
  Lemo and Cinematic prompts are byte-identical; a test asserts the factory text
  has neither the block nor the field.
- **A bad choice is repaired, then refused.** `stageChoiceProblem()` checks the
  answer against the catalog while the plan can still be re-asked. If the stage
  is still missing or unknown, `finish()` throws before the spec can be approved:
  > animation: no stage was chosen … Choose Factory, Cinematic or Lemo for this
  > story.
  `server/error-hints.ts` turns that into the same advice in the plan-error
  banner. A data film ignores a director stage; its block names its own.
- **`assemble()` writes it.** A method-B spec carries
  `animation: { stage, why }`; no other method's spec carries the key, even when
  a direction happens to include one.
- **The review names it.** Above the plan tabs, method B shows
  `Picture: Animation — <label> stage.` plus the stage's one-line summary and the
  plan's `why`. This is the line whose absence made *Endless Day* a surprise.
- `sea`, `sky` and `landscape` are the story stages today, so the wizard still
  cannot select Animation (`available: false`). The seam is ready for the rest.

**Regression tests:** the animation prompt carries the catalog and the factory
prompt does not; `stageChoiceProblem` refuses a missing or unknown id and ignores
other methods; `normalizeDirector` reads `stage`/`stageWhy` (and snake-case
spellings); `assemble` writes `animation` for method B and not for the factory.

**Commit:** `e50bb1a`; suite 1217 tests, 1215 pass / 1 pre-existing
world-catalog failure / 1 skipped; `tsc`, eslint on touched files and the UI
build clean.

### 15.15 Phase 2 — the `sky` stage (2026-11-23)

`scene/sky.ts` is the first stage built after the fallback was removed, and it
answers the incident story directly.

- Sphere sky with a warm horizon band; a solid-core sun disc with halo and
  bloom that arcs across the upper frame and **never sets**; five ridge
  silhouettes with a conifer stand on the middle one; five cloud planes with an
  alpha-edged texture so moving clouds leave no straight seam; a meadow in
  raking shadow bands, sized for the caption band.
- Two camera moves (lateral drift, slow crane) so it is a film rather than a
  poster. All values derive from `t`; texture noise uses the seeded `rng`.
- Catalogued as `sky`; the demo (`--demo sky`) is *Endless Day* with the shared
  narration, score, bed and two cues.
- Three stills at 1.2 / 6.5 / 12.5 s show the sun, cloud movement and a clear
  caption band. The gate is green: 14/14 checks — 14.02 s, 1080x1920 @ 30 fps,
  h264, AAC 48 kHz stereo, −14.4 LUFS, −1.4 dBTP, 2/2 cues, 1/1 bed, 3.76 MB,
  and every voice line inside its caption window.
- Two defects the first gate stills exposed, both fixed before commit: the sun
  was a soft glow hidden inside a cloud bank (the banks now sit beyond the sun
  at `z −410 … −540`, and the disc is a solid-core texture), and the meadow was
  one flat tint because the ground repeated 2.5x over 1 600 units while the near
  field covers ~20 units (it now carries a second, 30x detail plane with a
  seamless grass texture).
- 15 s and 30 s silent clips (3 workers, 1080×1920) render in **167 s** and
  **327 s**.
- Suite: 1217 tests — 1215 pass, 1 pre-existing world-catalog failure,
  1 skipped. `tsc` and eslint clean on the touched files.

**Commit:** `1a4cb90`. While gating this stage, `method:check` was found to
write its probes and then never exit (results at 4 min, still alive at 30); the
voice worker's piped stdio keeps node alive. `6eb72a9` disposes it in all three
`*-check` scripts.

### 15.16 Phase 3 — the `landscape` stage (2026-11-24)

`scene/landscape.ts` answers the tallest-mountain premise and the other
high-ground stories (ice, desert, scale).

- One heightfield (`PlaneGeometry` 2000×2200, 240×260) displaced by a pure sum
  of blended Gaussians/decayed cones: a 268-unit summit with a lower spire, two
  ranges behind it, and a 66-unit shoulder the camera stands on. Radial crags
  only bite above 140 units, so the near shoulder stays smooth.
- Per-vertex colour by height and slope: grass `#2f4526`, rock `#5f636b`, snow
  `#ffffff`; the snowline rises on steep faces. A seamless neutral grain
  (54× repeat) breaks up the facets without tinting the snow. Directional key
  from the camera's left (`#fff0d8`, 3.0) plus a cool hemisphere, so the face we
  see is lit and the snow reads white.
- Depth comes from fog (650 → 1700), three soft haze sprites across the valley,
  and the two lower ranges; there is no far silhouette plate (its flat base
  showed as a pale strip). A conifer crest on the shoulder gives scale without
  crossing the caption words.
- Camera: one aerial push `z 250 → 180`, lift `132 → 152 → 142`, drift
  `x 0 → 14`, aimed at `(20, 124, −500)`; the summit stays in the upper third
  and the near slope carries the caption band. All motion is a function of `t`.
- Catalogued as `landscape` (label "High ground"); `--demo landscape` is the
  mountain premise on the shared narration/score/bed/cue spine.
- Three stills at 1.2 / 6.5 / 12.5 s. The first pass was a grey dune: the
  camera sat inside the shoulder's Gaussian and the grain tinted the snow.
  Lowering the shoulder, narrowing the peak, lifting the key and making the
  grain neutral fixed it before the gate.
- Gate: 14/14 — 14.02 s, 1080x1920 @ 30 fps, h264, AAC 48 kHz stereo,
  −14.2 LUFS, −1.5 dBTP, 2/2 cues, 1/1 bed, 3.12 MB, 4 voice lines in window.
- **Audio defect found by this gate:** the first run died in ffmpeg with
  `Missing ')' or too many args`. Remotion compiles a per-frame volume function
  into one nested `if()` per distinct value, and ffmpeg caps expression depth at
  100. Remotion's 98-step rounding only covers gains ≤ 1; a library bed whose
  resolved level is ~1.89 overflowed. `b7978ff` quantizes each curve on a
  96-step grid across that layer's own maximum (≤ 97 values, exact ends, under
  0.2 dB steps), so every layer is safe whatever its level.
- `a8cda32` moves the seamless texture and the conifer from `sky.ts` into
  `kit.ts`; re-rendering the 6.5 s sky still gave the same SHA-256, so approved
  art is unchanged.
- 15 s and 30 s silent clips (3 workers, 1080×1920) render in **181 s** and
  **358 s**.

**Commits:** `b7978ff` (audio), `a8cda32` (kit), `afdff3a` (the stage).

### 15.17 Phase 4 — the `space` stage (2026-11-24)

`scene/space.ts` answers *What if the Moon disappeared?* and any orbital story.
One planet, one companion moon, one hard sun, stars behind.

- **Worlds are generated, not painted.** A 2048-wide equirect canvas per body:
  seeded 3D fbm for continents and dark plains, then craters stamped as a bowl,
  a raised rim and a skirt of ejecta (2 600 on the planet, 700 on the moon). The
  same pass writes an 8-bit relief map, normalized across the whole 8-bit range
  rather than the deepest crater, so the bump map has usable contrast
  (`bumpScale` 3 on the planet, 2.2 on the moon). Palette lives in
  `SURFACE_LOOKS`; both bodies share the generator.
- **The light tells the story.** One `DirectionalLight` (`#fff4e4`, 2.2) sits at
  azimuth 70° → 96° and elevation 16°, so the terminator moves across the
  visible limb during the film and the craters light one rim at a time. There is
  no fill from the camera: the dark side stays dark, with only a faint
  hemisphere bounce.
- **Composition.** Planet radius 8 at the origin, moon radius 2.9 on a tilted
  ring at 15.5; camera FOV 36 orbiting at 82 → 72 → 66 units, azimuth −15° → 13°,
  elevation 3° → 8° → 6°. The aim point is pushed down (`−0.118 × distance`) so
  the planet holds the upper two thirds and the lower third is empty sky for the
  captions. Both bodies spin (`t × 0.035`), the moon drifts on its ring.
- **Stars.** Three `Points` layers (14 000 / 3 000 / 380, size 3 / 4.4 / 7)
  distributed with a band bias, tinted warm-to-cool; the sky sphere turns slowly
  so the field moves without a visible seam.
- **Catalogued as `space`.** `--demo space` is the Moon premise on the shared
  narration/score/bed/cue spine; `space_cosmic_wind` is not in the library, so the
  bed is synthesized (1 synth bed, gate PASS).
- **Lead review (2026-11-24).** The 12.5 s frame is the strongest: crisp
  terminator craters, a real phase on the companion, faint maria on the dark
  side. Accepted. **Known weakness:** the fully lit face is soft and reads
  slightly cloudy at 1.2 s — the highlands have no crisp small-crater texture
  beyond the bump map. It is not a blocker; a future pass can add a high-frequency
  albedo layer.
- **Gate:** 14/14 in its build worktree — 14.02 s, 1080x1920 @ 30 fps, h264,
  AAC 48 kHz stereo, −14.3 LUFS, −1.3 dBTP, 2.82 MB, 4 voice lines in window,
  80.4 s clip render.

- 15 s and 30 s silent clips (3 workers, 1080×1920) render in **89 s** and
  **147 s**.

**Commit:** `61dafee` (worktree), merged in `197a718`, wired `f5bad47`.

### 15.18 Phase 5 — the `city` stage (2026-11-24)

`scene/city.ts` answers *A city that never sleeps* and other night-city stories.

- **Depth is built in layers.** Four rows of towers at `z −325 … −595`, 16
  columns at 32-unit pitch; each facade colour is lerped toward a city-haze
  `#4b5b74` by row (0.05 … 0.35), so distance reads as haze rather than a flat
  cut-out. Heights 45–100 plus a central Gaussian lift, stepped crowns and
  occasional aerials.
- **Windows are one instanced mesh.** Seeded per building; 38 % stay dark. A
  minority switch state as a pure function of `t` (phase and speed per window),
  so the skyline is alive without randomness between frames.
- **Streets and traffic.** Five east–west lanes (`z −280 … −640`) and a north–
  south grid at 32-unit pitch, an elevated approach at `y 34` for legibility,
  and long-exposure traffic streaks (a gradient texture on thin planes) moving
  on the grid.
- **The caption band is a near building.** A 1000×400 wall at `z −130` whose top
  edge sits at `y 40`, just below the lowest lit windows: no window and no
  headlight can enter the lower third. Texture is a single vertical gradient
  (one repeat vertically) with wrapped radial tints and faint stone courses; the
  first two attempts showed repeat seams — tile edges at 2.2× vertical and
  unwrapped tints at 4× horizontal — both fixed by wrapping the tints and using
  `repeat.set(4, 1)`.
- **Camera.** `y 100 + 3·sin(πp)`, `z 170 → 125`, `x −8 → +4`, aim `x −12 → 16`,
  so it is an aerial push and pan, not a zoom.
- **Catalogued as `city`.** `--demo city` is the never-sleeps premise; the horn
  cue synthesises when the library lacks `city_horn` (1/1 SFX synth on the gate).
- **Gate:** 14/14 in its build worktree (33.6 s clip, 5.66 MB), then re-gated in
  the main tree after the band revision: 14.02 s, −14.1 LUFS, −1.5 dBTP, 6.12 MB,
  2/2 cues, 1/1 bed, 4 voice lines in window, 62.9 s clip.
- 15 s and 30 s silent clips (3 workers, 1080×1920) render in **72 s** and
  **135 s**.

**Commit:** `467e54f` (worktree), merged in `197a718`, wired `f5bad47`; band
revision and re-gate in this tree.

### 15.19 Phase 6 — the `interior` stage (2026-11-24)

`scene/interior.ts` answers *What happens inside a volcano?* and other enclosed
chambers.

- **One chamber, fixed by numbers.** Ceiling 318, camera at `(30, 150, 215)`
  moving to `(−14, 132, 186)`, aim `(0, 2, −140)`; FOV 48. The lava lake is a
  66-radius shore at `z −140`, sitting in the middle third (44–59 % of frame
  height) with the near floor carrying the caption band.
- **The lake is cracked lava, not a glow.** A 512² Voronoi field (7×7 cells) with
  glowing edges: the second-nearest cell distance minus the nearest gives the
  crack, a heat field per cell varies the seam brightness, and a seamless lookup
  wraps the warped sample into `[0, n)` (`((w % n) + n) % n`). The unwrapped
  version produced a hard seam at u=0. The shore is an irregular 96-point ring
  with a glowing rim; the lava texture scrolls slowly through `update`.
- **Light.** Two orange point lights at the lake (`#ff7a2a` 2.4, `#ff9a50` 1.05,
  decay 0 inside a 300-unit cave), a cool hemisphere and a cold rim from the
  roof. The key light flickers by ±0.16. Light shafts are translucent cones from
  the ceiling; embers and dust are `Points` layers.
- **Rock.** A basalt shell plus ridge and stalactite wedges; the near floor is a
  basalt texture with wide cooling cracks drawn across it (26 polylines, pale
  veins), so the bottom third reads as rock rather than a brown wash.
- **Art passes.** Four: the first lake was a flat orange oval (replaced by
  Voronoi seams), the second had a tile seam (wrapped lookup), the third had a
  featureless floor (cracked floor texture) and an empty upper wall (darker
  emissive rock on the stalactites and ridges).
- **Gate:** 14/14 — 14.02 s, 1080x1920 @ 30 fps, h264, AAC 48 kHz stereo,
  −14.2 LUFS, −1.4 dBTP, 3.70 MB, 2/2 cues, 1/1 bed, 4 voice lines, 128 s clip.
- **Known weaknesses:** the near floor is still smooth in the mid-distance and
  the upper wall is sparse outside the two shafts.
- 15 s and 30 s silent clips (3 workers, 1080×1920) render in **139 s** and
  **336 s**.

**Commit:** `197a718` (stage files), wired `f5bad47`.

### 15.20 Multi-stage films — a hard cut, never a blend (2026-11-24)

A 30 s method B film may need two environments. The rule is the same as for one
stage: the plan names what it draws, and anything unnamed is refused.

- **The shape.** `spec.animation.stages` is the ordered sequence,
  `[{ stage, from, to }]` in seconds. A one-stage film is the same shape with
  one entry, so the renderer has a single path. `animation.stage` stays as the
  opening id (the short label); `animation.why` explains the choice.
- **Who chooses.** A scene may carry `stage`; scenes that do not keep the
  previous one, and the film opens on the direction's own `stage`. `assemble()`
  walks the scene spans, merges neighbours that share a stage, and writes the
  spans — no gaps, no overlaps, the first at 0 s, the last at the last scene.
- **Who checks.** `stageProblem()` validates *every* span against the closed
  catalog, and `sceneDataFor()` runs it before a frame is counted: an unknown
  or missing stage refuses the whole plan, never half a film. A data film is
  still decided by `spec.data.kind` and carries no spans.
- **Who draws.** The bundle builds each stage once; `w.renderAt(t)` picks the
  span that owns `t`, updates that scene with its own local clock
  (`t - span.from`) and renders it. The switch is a hard cut: no cross-fade, no
  shared camera, and each stage keeps its own approved art. Captions, voice,
  music, beds and SFX stay global, so the audio spine is untouched.
- **Review.** `PlanStep` prints the sequence with labels and seconds
  (`Sky → City · Sky 0–6s · City 6–12s`) plus the opening stage's summary and
  the `why`, so a second environment is approved before it is rendered.
- **Fixture.** `--demo multistage` is the same story cut from `sky` to `city`
  at 6 s, with a whoosh on the cut.
- **Gate:** 14/14 — 14.02 s, 1080x1920 @ 30 fps, h264, AAC 48 kHz stereo,
  −14.2 LUFS, −1.4 dBTP, 4.79 MB, 2/2 cues, 1/1 bed, 4 voice lines, 104.5 s
  clip (both stages built at load). Frames from the encoded film at 5.90 s and
  6.10 s show the sky and the city with the caption running across the cut.

**Commit:** `d1c331a`.

### 15.21 Phase 7 — the coverage run and the card (2026-11-24)

The bar from §15.13 was eight premises. Each one had to be planned by the real
director (`--method animation`), name the right stage with a sane `why`, and
then pass the full 14-check gate on the film it actually ships — not on the
stage demo.

**The eight plans.** Every one now names the stage the bar requires:

| Premise | Stage | Why the plan gives | Run |
|---|---|---|---|
| What if the sun never set? | `sky` | "the story is about an endless day and the sun that never sets" | `what-if-the-sun-never-set-15a05c` |
| What if the Moon disappeared? | `space` | "The premise is about the Moon vanishing, best shown from orbit." | `what-if-the-moon-disappeared-82155d` |
| How tall can a mountain grow? | `landscape` | "Mountain growth from valley to space shown as aerial landscape." | `how-tall-can-a-mountain-grow-ac9ba8` |
| What if a city never slept? | `city` | "the story is about a city that never sleeps, shown from a skyline perspective" | `what-if-a-city-never-slept-d06b2a` |
| What happens inside a volcano? | `interior` | "the story takes place inside a volcanic chamber with lava lake, rock walls, and intense heat and pressure" | `what-happens-inside-a-volcano-f1b028` |
| How deep is the ocean? | `depth` | chosen by `spec.data.kind` | `demo-depth-animation` |
| A number compared at scale | `bars` | chosen by `spec.data.kind` | `demo-depth-bars-animation` |
| What if the tide stopped coming in? | `sea` | "the story is about the tide stopping and the coastline cracking open" | `what-if-the-tide-stopped-coming-in-79c730` |

**What the first run found.** Two of the first six plans picked `space`: the
sun-never-sets premise ("Orbital view shows eternal daylight across the globe")
and the tallest-mountain premise ("Orbital view captures the mountain's growth
from peak to star"). The catalog said "planet or orbit" and the director read a
global claim as an orbital view. The fix is in the prompt, not the renderer: the
animation-only stage block now says the stage is **where the story happens, not
how big its claim is**, with one rule per story stage (`b50eca7`). Both premises
plan correctly on a clean rerun, and the factory, Lemo and Cinematic prompts are
untouched (a test asserts the block belongs to method B only).

**The gates.** `method:check --run <id>` re-times the plan from the measured
voice before it draws, so the gate judges the film the product would render: a
plan written from estimated word counts is re-timed to the real Kitten2 lines
and the captions move with them. The six story films passed 14/14 on the first
run; the two scripted data films needed the caption fix described below and then
passed 14/14 on the re-gate.

| Stage | Duration | LUFS / dBTP | Size | Cues / beds | Stills |
|---|---|---|---|---|---|
| `sky` | 15.02 s | −14.1 / −1.7 | 4.01 MB | 7/7 · 5/5 | sun held, caption band clean |
| `space` | 15.34 s | −14.1 / −1.2 | 3.06 MB | 3/3 · 5/5 | terminator craters, phased companion |
| `landscape` | 15.10 s | −14.3 / −1.4 | 3.30 MB | 7/7 · 1/1 | snowy peak through cloud, treeline |
| `city` | 15.15 s | −14.2 / −1.3 | 6.50 MB | 5/5 · 5/5 | skyline, lit windows, street streaks |
| `interior` | 15.25 s | −14.2 / −1.3 | 4.01 MB | 7/7 · 7/7 | lava lake in the middle third, floor band |
| `sea` | 15.02 s | −14.2 / −2.2 | 1.28 MB | 4/4 · 3/3 | boat and sun, band clean |
| `depth` | 30.02 s | −14.0 / −1.1 | 12.43 MB | 8/8 · 2/2 | eight stops, counter on plan |
| `bars` | 27.01 s | −14.1 / −1.3 | 3.24 MB | 6/6 · 2/2 | staircase 40 m → 11 km, exact plates |

Duration, picture, codec, audio stream, loudness, true peak, size, cue
resolution, bed playback, music mood and every voice window passed on every
story film. The sea film needed three mastering rounds because the AAC encode
overshot twice; the final master landed at −2.2 dBTP, still inside the ceiling.

**Voice note.** VoxCPM2 cannot load on this machine (it asks for 6.0 GB with
2.1–3.9 GB free), so the coverage films use Kitten2/Bruno — the engine the plans
already chose. The depth and bars spec scripts were switched to Kitten2 for
their gates; the scripts still default to VoxCPM2, and both now take
`--engine kitten2 --voice Bruno`. This is a machine limit, not a product change.

**What the data-film gates caught.** The depth and bars films are scripted specs:
their stops and caption windows are fixed at write time (4.0 s and 3.9 s),
and the voice is synthesised from the caption text. Kitten2 measured one depth
line at 4.54 s in a 4.00 s window, so the line ran into the next stop's line; the
bars film had four such overruns. The caption text was shortened (the cited
numbers did not change; the chart and the depth counter still print the exact
`spec.data` values), and the re-gate measures the shortened lines. This is the
class of defect a plan-time estimate hides and the measured-voice gate exists to
expose.

**What the bars stills caught.** The numeric gate cannot see a chart that is
drawn wrong. The bars stage had two art bugs: the height was applied to the
mesh's position but not its scale (every grown bar was the same one-unit height),
and a linear height made 40 m and 332 m a sliver beside 10,935 m. The stage now
scales the mesh by its height, uses a square-root height scale stated on screen
(`square-root scale`), hides bars before their cue, and sits the chart above the
caption band. Every plate still prints the exact cited value from `spec.data`.


**Runtime** (silent clip, 1080×1920, 30 fps, 3 workers, measured while other
renders ran, so mildly contended):

| Stage | 15 s | 30 s |
|---|---|---|
| `sky` | 167 s | 327 s |
| `landscape` | 181 s | 358 s |
| `space` | 89 s | 147 s |
| `city` | 72 s | 135 s |
| `interior` | 139 s | 336 s |

**The card.** `METHOD_INFO.animation.available` was flipped to `true` at the
coverage run, held again three hours later when the picture review of the eight
films rejected `sky`, `city` and `bars`, and turned back on 2026-11-24 after the
three stages were rebuilt and the new stills were signed off (§15.22). It was
held again the same day when review found the narration too terse and the
picture static within a scene (§15.23). The stage
rules from §15.14 still hold: the plan names the stage, the review banner shows
it, and a missing or unknown stage refuses before a frame is drawn.

**Verification at the flip.** Full suite, re-run after the bars fix: 1228
tests, 1226 pass, 1 skipped, and the one known pre-existing failure in
`registry.test.ts:84` (world-catalog count 40 vs 43). `npx tsc --noEmit` and
eslint on the touched files are clean, and `npm run ui:build` succeeds (36.0 s).

**Known weak readings.** The lit face of the Moon is soft and reads slightly
cloudy; the city stage's slow drift is subtle over 15 s (the stills differ, but
the motion is gentle).

### 15.22 Phase 8 — the three stages that failed review (2026-11-24)

Every gate passed, and the user rejected three of the eight pictures on sight:

- `sky`: "only five trees and a huge field doesn't look natural at all".
- `city`: "buildings doesn't look natural… some kind of a plateau before these buildings".
- `bars`: "really really bad… borders around text… the little animation is all the images really bad".

A numeric gate cannot see a bad picture. The card went back to
`available: false` with a note (`60e6895`), and the three stages were rebuilt one
at a time, each reviewed as stills before a clip was paid for. No threshold moved:
`probePasses` and the frozen motion gate are untouched, and the same 14 checks
decide the re-gate.

**`sky`.** The meadow was one ground plane holding five trees and a path, with an
almost-opaque apron over the foreground. Now it has a copse at both frame edges
(some trees cropped by the edge, undergrowth at their feet), six scattered field
trees, a hedgerow with occasional taller trees on the far edge, a worn path
ribbon with soft edges, and 60+ near verge clumps in two grass tones. The near
ground repeats at about 6 world units per tile so the detail resolves at this
grazing angle, the caption apron is a gradient at α ≤ 0.6 so the path and grass
survive beneath the words, and the crowns are two-tone: the upper crowns catch the
low sun at 1.16× the tree's own colour, with a separate bark tone on the trunks.

**`city`.** The foreground was a lit facade grid plus one elevated road slab. The
slab sat between the camera and the buildings — that is the "plateau" the user
saw. The camera now stands 64 units above a tar roof deck (far edge `z −12`):
gravel, mended patches and two roof lamps, a parapet with a moonlit cap, a water
tank, two stair bulkheads with dim doors, a railing, vents and an antenna. The
next block of buildings starts at `z −60` instead of `z −138`, so the strip of
street between the parapet and the nearest block is a lit band with cross
streets, traffic streaks, street lamps and lit shopfronts rather than bare
ground. Flat roofs carry plant boxes, water tanks and vents, which stops the
near rows reading as cardboard boxes. The four tower rows keep their haze bands,
setbacks, window rhythm and blinking beacons, and a camera-space gradient scrim
(alpha 0.62 → 0, not a slab) keeps every caption legible over the city. The
elevated road and the vertical facade planes are gone.

**`bars`.** The stage was a 3D bar chart with number plates, borders and a scan
beam. It is now a flat editorial chart: one row per cited value — small label at
the left, bar in the middle, the exact value printed at the bar's end — with no
plates, borders, strokes, 3D extrusions or scan beam, one shared square-root
scale stated on screen in plain text, and the citation at the foot of the frame.
There is no axis rule either: a thin vertical line at the bar start read as a
stray border around the labels at phone size.
A row arrives on its cue, its value appears when the bar lands, and rows that
have not started show no track or label. Every number still prints exactly from
`spec.data`.

**The re-gates.** All three films pass the same 14 checks with the same
thresholds:

| Stage | Duration | LUFS / dBTP | Size | Cues / beds | What the stills show |
|---|---|---|---|---|---|
| `bars` | 27.01 s | −14.1 / −1.3 | 2.09 MB | 6/6 · 2/2 | six rows, exact values, source line, no plates, no axis rule |
| `sky` | 15.02 s | −14.1 / −1.7 | 5.06 MB | 7/7 · 5/5 | copse at both edges, path, verge grass, hedgerow |
| `city` | 15.15 s | −14.2 / −1.3 | 7.17 MB | 5/5 · 5/5 | rooftop deck and parapet, lit street, furnished near roofs |

The card stayed `available: false` until the user signed the stills off — a gate
pass is not a picture review. The sign-off came on 2026-11-24, after two further
corrections: the city camera moved closer to the roof edge (the wide deck still
read as a plinth), the near block came to `z −60` and the flat roofs were
furnished, and the bars chart lost its axis rule (it read as a stray border
around the labels). `METHOD_INFO.animation.available` is `true` again, and the
tests assert both the availability and the absence of a note.

### 15.23 The card is held again - two defects found on review (2026-11-24)

The same day the card went back on, the user watched the `interior`
(`output/what-happens-inside-a-volcano-f1b028`) and `landscape`
(`output/how-tall-can-a-mountain-grow-ac9ba8`) films and rejected both, and
rejected the narration of every film made so far. Two separate structural
defects, not taste:

1. **The picture does not change.** All six story stages build one camera and
   play one continuous shot. The only motion is the camera dolly plus ambient
   drift - lava scroll, embers, a breathing bloom. There is no cut and no event
   inside a stage, so after the opening the film is a moving screensaver.
2. **The narration is a telegram.** At 15 s the pipeline asks for 5 spoken
   beats, which leaves 1.6 s per line and a written budget of 3 to 5 words.
   Every line becomes a four-word declaration ("Heat burns skin.") - no
   contraction, no cause, no specific, repeated openers. The arithmetic makes
   human-sounding lines impossible.

`METHOD_INFO.animation.available` is `false` again, with a note saying both are
being reworked. The two tests assert the hold and the note; the rest of the
catalogue is untouched. The rework - one narrated thought, one camera shot and
one visible event per ~6 seconds, a voice bible plus a deterministic
telegram-style linter, and three shots per stage for all six story stages - is
planned in `C:\Users\Narwal\.opencode\plan\animation-voice-and-motion.md`
(supersedes §13 of `animation-stage-library.md`). The card flips only after the
reworked stage stills and six re-planned coverage films are signed off.

## 16. New work: editor smart re-render + sound (2026-11-21)

Added after v4.0 shipped, driven by user feedback:

### 16.1 Editor smart re-render for method B — built and measured (2026-11-22)

User goal: move the Burj Khalifa right / Everest left without regenerating the whole 30 s film. The factory re-renders only changed chunks; method B used to render everything every time (~144 s).

- **`pose` field per data stop:** `{ side?: "left"|"centre"|"right", scale?: number (0.5–2), overflow?: boolean }` on `DataItemSchema`. Optional — absent means the old look, byte-identical.
- **Inspector "Composition" group:** one row per stop + a "Preview stop" button. The route now accepts **both** previewable methods (animation and cinematic) and returns a 540×960 PNG plus a servable `/media/...` URL; the panel shows the picture, not just a filename. A method with no preview (factory, lemo) keeps its readable 400.
- **Segmented re-render:** segments align to data stops. A manifest caches one hash per segment (stop item + pose + its window + captions in it). A pose edit misses only the edited stop's segment; everything else is copied and spliced with `-c copy`. The old code keyed the whole cache on the spec hash, so any edit re-rendered all seven segments; that is fixed. A change of fps, size, duration, code version or segment count still invalidates everything.

**Measured** (`npx tsx scripts/animation-segmented-check.ts`, 30 s depth film, 7 segments, 1080×1920, this machine):

| Step | Result |
|---|---|
| Cold render | **2 m 36 s** wall · 153.7 s drawing · 7/7 segments |
| One pose edit (Burj right → left, scale 1.35 → 1.0) | **18.7 s** wall · 18.4 s drawing · **6/7 reused** |
| Changed segments | 1/7 (11.00–15.00 s) |
| Frames outside the window | **780 compared · 0 different** (decoded PNG, full 1080×1920) |
| Frames inside the window | 120 compared · 120 different |

The target (< 60 s per composition edit) is met at 18.7 s. The audio stream is not touched because this stage writes silent picture; the mix is muxed later from the soundtrack cache keyed by the audio hash.

### 16.2 Sound (Phase S) — built and measured (2026-11-22)

User feedback: ocean waves + rumble deep is not a film soundtrack.

- **Score spec** (`src/generator/score-spec.ts`): `scoreFromSpec` builds sections from the film's own cues — timed story beats, else caption starts, else scene cuts — so every change lands on a beat. The arc runs `wonder → twilight → pressure → wreck → hadal → resolve`, thinning about 6 dB with depth and releasing at the close. `audio.scored: true` opts a film in; absent, the old single music pick and scene-cut whooshes are byte-for-byte unchanged.
- **A real transition per cue:** each section change maps its cue (`whoosh`, `riser`, `impact`, `sub-drop`) to a library sound and, with no library hit, its own synthesized fallback (`whoosh_dissolve`, `rise_short`, `impact_soft_bodies`, `rumble_deep`). Before this, a transition with no file fell back to a whoosh, so a riser could sound like a whoosh.
- **Stems** (`src/generator/render/stems.ts`): the same resolved spec is rendered once per layer through `WhatIfAudio`'s `layer` prop. Each stem keeps the full mix's gains and ducking, is brought to its design loudness (`audio-stems.ts`), and is verified within 3 LU. The stems are a measurement artifact; the master is still the one full mix.
- A section change no longer restarts the track that is already playing: while the mood has another usable track, the resolver takes it.

**Measured** (`npx tsx scripts/cinematic-check.ts --run demo-depth-cinematic-v5`, 30 s, 1080×1920):

| Check | Result |
|---|---|
| Score sections | 8, covering 0–30 s with no gap |
| Designed transitions | **7**, all **7** on a cue: whoosh@3.0 riser@7.0 impact@11.0 sub-drop@15.0 whoosh@19.0 riser@23.0 impact@27.0 |
| Stems | music **−23.1**/−23 · ambience **−27.5**/−26 · sfx **−20.2**/−20 · voice **−15.2**/−16 LUFS · all four present and within 3 LU |
| Final master | **−14.0 LUFS**, **−1.0 dBTP** |
| Picture / stills | 8/8 stills PASS; 1080×1920 H.264, 30.02 s, audio stream present |

The gate is measurement-only; no one has listened to the new mix yet, so the listening sign-off is still open. The four stems are in `output/demo-depth-cinematic-v5/stems/`.
