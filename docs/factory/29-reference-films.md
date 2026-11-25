# 29. Reference films: four hand-built code animations, measured (2026-11-25)

Four repos on the same account, shared by the user, read at source level (not
just their READMEs). This file records what they are, how they are made, how
they compare with our four methods, and what is worth borrowing - so the crawl
and the comparison never have to be repeated.

Checked 2026-11-25 via the GitHub API and `raw.githubusercontent.com`. All four
are active (pushed 2026-11-24/25) and may change after that date.

| Repo | Film | Length | Frames | Shots | Files | Picture | Sound |
|---|---|---|---|---|---|---|---|
| [don-film](https://github.com/amitnarw/don-film) | *DON!*, a One Piece fan film | 106 s | 2,544 @ 24 fps | 44 | ~160 | Python | zero-dependency Node |
| [go-satori](https://github.com/amitnarw/go-satori) | *Go, Satori*, a Dragon Ball fan film | 117 s | 2,800 @ 24 fps | 41 | ~235 | Python | zero-dependency Node |
| [noroi-iwai](https://github.com/amitnarw/noroi-iwai) | *Noroi Iwai*, a Jujutsu Kaisen fan film | 114 s | 2,736 @ 24 fps | 37 | ~207 | Python | zero-dependency Node |
| [the-last-page](https://github.com/amitnarw/the-last-page) | *The Last Page*, a Fable 5.5 launch short | 65 s | 1,560 @ 24 fps | 9 | ~74 | pure Python | pure Python |

`dist/` is empty in don, go and noroi, so these are judgements of the
implementation, not of a finished, watched film. the-last-page ships a web
export (a single letterboxed HTML page with one play button).

## 1. What all four share

- **No image files, no samples, no text-to-speech, no fonts on screen.** Every
  pixel is code (numpy, opencv, scipy, pycairo, numba, Pillow); every sample is
  written DSP; on-screen text is drawn, not typeset.
- **One shot = one module.** `shots/s1.py`, `shots/d1.py`, `shots/balc_sky.py`.
  Each module carries its own authored description of what happens frame by
  frame, its plate and its ink layer. There is no generic "scene" that gets
  re-pointed at a new topic.
- **A painted plate plus an ink pass.** Backgrounds are fbm/ramp gouache with
  brush strokes and screentone; characters are 3D-constructed once
  (`head3.py`, `hands.py`, `fig_sdf.py` in don) and redrawn as ink at any angle,
  with smears and cloth. Plates are cached; frames are piped raw into ffmpeg.
- **One tempo grid for everything.** don: 6/8 at 96, eighth = 5 frames, beat =
  15, bar = 30. go-satori: 144 BPM, beat = 10 frames, 70 bars. noroi: 160 BPM,
  beat = 9 frames. Cuts, vocal entries, shouts, hits and SFX all land on that
  grid, and the picture emits events for the sound department.
- **Landscape, 24 fps, minutes.** 1920x1080 (the-last-page 2048x1152). Not a
  short-form vertical pipeline.

## 2. don-film, in detail (the reference for the other two)

**Picture.** 44 shot modules. A plate layer (painted sky, sea, wood, cloth) and
a `Cel` ink layer; faces and hands built once in 3D and inked per frame.
`tools/render.py` writes `--crf 6`, `yuv444p` frames straight into ffmpeg.

**Sound** (`audio/`, zero-dependency Node):
- `voice_engine.mjs` - a time-domain vocal tract: lungs, folds, 44 tubes with
  yielding walls, nose, lips, coupled folds and air, hiss and bursts generated
  where the jet is fast. This is a **singer**, not a narrator.
- `score.json` - the composition: title, tempo grid, sections, per-bar chords,
  **32 sung lines / 255 notes**, 11 crowd shouts, a nine-voice swell, FX.
  Each note carries its mora (`wa`, `ra`, `u`...), pitch and duration.
- `audio/sfx.mjs` imports the shots' `EVENTS` and snaps cues to frames - the
  sound knows what the picture is doing.
- `audio/mix.mjs` - a loudness **plan**, not a single target: a LUFS target per
  section (A at -26 rising to F at -13), voice-over-band LU per section,
  per-shot band riding, a look-ahead true-peak limiter that resets at a cut to
  silence, a 9-pass solve to hit the target, and a printed report (integrated,
  LRA, short-term, peak, limiter reduction, section LUFS).

**Timing.** Everything is derived from 6/8 at 96. A cut is a bar line, a vocal
entry is a beat, a shout is an eighth.

## 3. go-satori and noroi-iwai

Same method, different films: 144 BPM / 70 bars / 41 shots, and 160 BPM / 37
shots. Their score and shot modules differ; the architecture is identical to
don's (plates + cel ink + composed score + synthesised voice + event-driven
SFX). Treat don as the description and these as proof that the method repeats.

## 4. the-last-page (the strongest of the four)

65 s, 2048x1152, 24 fps, **9 shots**, 1,560 frames. Unlike the other three, its
audio is **also pure Python** (`audio/score.py`): a real motif
(1 5 4 2 | 3 7 6 5), D minor -> D major -> F major, felt piano, strings placed
in seat positions, brass, choir, harp, timpani, rooms, then a mastering pass.

What makes it the most useful reference:

- `PROMPT.md` (15 KB): the exact brief messages, in order, verbatim. The build
  is reproducible as a conversation.
- `docs/CONTRACT.md`: the per-shot module interface and **ownership** - clearly
  built by a crew of agents, each owning a shot against one contract.
- 1:1 pixel audits of the plate before animation, and cached plates.
- A web-page export (black letterboxed frame, one quiet play button, nothing
  else).
- An honest timing note: **7 minutes on an 18-core M5 Pro** for the 65 s film
  once plates are cached.

## 5. How our four methods differ

| Method | What it is | Format | Shape | Can it take a new topic? |
|---|---|---|---|---|
| factory (A) | the original Remotion stage kits: motion graphics, type, data scenes | 9:16, 30 fps | template + generated spec | yes, prompt |
| animation (B) | hand-coded 3D dioramas; 6 stages; event rigs | 9:16, 30 fps | 4-6 shots, gate rows | yes, prompt |
| lemo (C) | 99 style packs over 12 2D media (chart, document, painting, film stock...) | any | style pack + spec | yes, prompt |
| cinematic (D) | 2D canvas kit: tapered ink lines, cel shading, gouache plates, 1920x1080 art space; 2 stages | 9:16/16:9 | stage + direction | yes, prompt (2 looks) |

These four are **generators**: a new topic is a prompt and a render. The four
reference repos are **authored films**: a new film is new shot modules, a new
score and new choreography. That is the product difference, and it is the
reason "better" has to be answered per axis.

## 6. Scorecard (2026-11-25)

| Axis | Them (don / go / noroi / the-last-page) | Us (the four methods) | Winner |
|---|---|---|---|
| Scope and story | 65-118 s character films with arcs | 15 s single-idea short (30 s possible) | them, by ambition |
| Picture craft | bespoke cel art, characters inked at any angle, cached plates | procedural dioramas / canvas kits, no characters | them |
| Music **as heard** | synthesised instruments and voices | produced library beds + our score layer | **us** |
| Music **as authorship / sync** | composed per film on a tempo grid | library by mood, cuts on words | them |
| Voice, narration | a vocal tract, not a narrator | Kitten2/Bruno TTS, natural speech | **us** |
| Voice, singing | synthesised singing with mora timing | none | them |
| SFX | emitted by picture events, frame-accurate | library cues chosen from the spec | them |
| Mix | per-section LUFS plan, true-peak limiter solve | one target (-14 LUFS, <= -1 dBTP) + ducking | them |
| Cut sync | bars, beats, frames | spoken words | them |
| Repeatable QA | human review of strips and stills | automated gate rows on the finished clip | **us** |
| Short-form fit | 16:9, 24 fps, minutes | 9:16, 30 fps, hook-first | **us** |
| Cost to a new film | days-weeks of shot and score authoring | minutes to hours unattended | **us** |

Two corrections to the first reading, kept here on purpose:

1. **Our music sounds better; theirs is more authored.** Ours is a produced
   library (`acquired.catalog.json` + `audio-library.ts`) with a score layer
   (sections, gain arcs, risers, impacts, ducking, measured stems); theirs is
   synthesised from scratch (felt piano, physically modelled strings/brass,
   choir, vocal tract). Production vs authorship - different things.
2. **"Better" flips with the question.** At "a hand-authored 2-minute anime
   film", all four beat all four of ours. At "a new 30-second film on a topic I
   choose", none of them can compete without new modules.

## 7. Time, measured vs estimated

Our render times are from the gate logs on this machine (1080x1920, 30 fps,
three workers):

| Run | Frames | Render |
|---|---|---|
| landscape R2 | 454 | 287 s |
| sky R3 | 450 | 293 s |
| interior R2 | 584 | 352 s |
| city R3 | 450 | 398 s |
| sea R3 | 450 | 472 s |

So animation (B) runs **0.63-1.05 s per frame**. A 30 s film is 900 frames:
**10-16 min** of render, plus **2-3 min** of voice/audio/mux - call it 13-20 min
unattended. The other methods are estimated, not measured: factory 2-5 min,
cinematic 6-12 min, lemo 4-10 min for 30 s.

Their side: the-last-page states **7 min for 65 s on an 18-core M5 Pro after
plates are cached** (an output pixel rate of ~57 Mpx/s against our ~62 Mpx/s).
don, go and noroi publish no timing; on that hardware and with 2,544-2,800
cached-plate frames, plan **5-9 min per film** (estimate). The frame budgets are
close - the difference is 18 cores and numpy against three workers and WebGL,
not architecture.

Authoring is the real gap: ours is zero (a prompt), theirs is days-weeks per
film (37-44 shot modules, an 84-bar song, sung lyrics).

## 8. What we borrow, in priority order

1. **Compose the bed on a beat grid per film** instead of choosing a mood
   library, and let cuts land on bars as well as words. This is the single
   biggest audible difference, and it does not require their stack: our score
   layer already has sections and gain arcs; it needs a tempo and a grid.
2. **Let stage events emit timed cues** (`EVENTS` -> `sfx`), so a cue is snapped
   to the hero event instead of hand-picked from the library. Our event rigs
   already know when the fountain bursts, the sign flashes, the crest breaks.
3. **A per-section loudness plan** (intro quiet, hook up, resolve down) instead
   of one flat -14 LUFS target, with the same true-peak ceiling.
4. **Grow cinematic (D) with bespoke shot modules** the way `shots/d1.py` does:
   a contract per shot, 1:1 audits, cached plates. That is the cheapest route
   to their picture quality, and it does not disturb animation (B).
5. **Keep a prompt/decision log** like `PROMPT.md`, so a film can be rebuilt
   from the conversation that made it.

## 9. What we deliberately do not adopt

- **The Python/conda/pycairo toolchain.** One render stack (Remotion/three) is
  the reason a new topic is a prompt; a second stack doubles maintenance and
  breaks the method-isolation rule.
- **Bespoke art per film.** It is exactly what makes their films un-repeatable.
- **16:9 at 24 fps as the default.** We ship 9:16 at 30 fps; the landscape
  formats exist for the cinematic method only.
- **Copying code.** don, go and noroi are unofficial, non-commercial fan works
  (One Piece, Dragon Ball, Jujutsu Kaisen belong to their authors) with no
  licence file to rely on; the-last-page is a launch film for Fable 5.5, per its
  own `PROMPT.md`. Ideas only, as with 02-prior-art.
- **"No samples / no TTS" as a rule.** It is their constraint, not a quality
  bar; our library is why our music sounds produced.

## 10. Where our method stands today (facts, not estimates)

- **animation (B):** 31 TypeScript modules, ~440 KB; 6 stages; 4-6 shots per
  film; six framings per stage; per-shot events; bloom/vignette/grain finish.
- **Length:** parameterised (`beatCountFor = round(target/6)`), default 15 s;
  the volcano film is 20 s. A 30 s film is hook + 5 lines = 6 shots, which is
  exactly the rig count; past ~36 s a stage starts reusing a framing and the
  `shots distinct` row gets thinner.
- **Voice:** Kitten2/Bruno only (VoxCPM2 must fail, never fall back).
- **Music/SFX:** mood library + score layer; SFX library with synth fallback;
  master -14 LUFS, <= -1 dBTP.
- **Gate:** stills per shot, `shots`/`cuts`/`hero motion`/`event amplitude`/
  `world present`, voice windows, audio rows - measured on the finished clip.
- **Suite:** 1226 pass / 1 fail (`registry.test.ts:84`) / 1 skipped on a clean
  tree.
- **What we cannot do:** sing, animate characters, or compose a 90-bar score.

## 11. Re-checking cheaply (so the crawl is not repeated)

GitHub API: `/repos/<owner>/<repo>`, `/repos/<owner>/<repo>/git/trees/HEAD?recursive=1`.
Raw files that carry the method:

| Repo | Read |
|---|---|
| don-film | `README.md`, `audio/score.json`, `audio/mix.mjs`, `audio/sfx.mjs`, `audio/voice_engine.mjs`, `shots/d1.py`, `tools/render.py` |
| go-satori | `README.md`, `audio/voice_engine.mjs`, `film.py` |
| noroi-iwai | `README.md`, `film.py`, `jj/comp.py` |
| the-last-page | `PROMPT.md`, `docs/CONTRACT.md`, `audio/score.py`, `tools/master.py` |

What would change the verdict: (a) a tempo-grid bed on our side narrows the
music-authorhip gap; (b) cinematic growing shot modules narrows the picture
gap; (c) none of the four has an automated gate, so as long as their pass/fail
is a human looking at strips, our repeatable QA stays an advantage; (d) if one
of them ever exposes "new topic -> new film" generation, the product
comparison changes.
