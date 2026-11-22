# Sound Sources — Phase S (cinematic audio)

**Goal:** Cinematic-quality sound for all four methods. Recorded music + SFX with licences
and credits — honest ceiling: strong documentary-cinematic, not Hollywood.

## Music sources (CC0 / CC-BY, commercial use allowed)

| Source | Licence | Credit needed | Notes |
|---|---|---|---|
| [FreePD](https://freepd.com) | CC0 | No | Public domain, no attribution |
| [Pixabay](https://pixabay.com/music/) | Pixabay Licence | No | Commercial use allowed |
| [Mixkit](https://mixkit.co/free-music/) | Mixkit Licence | No | Commercial use allowed |
| [Scott Buckley](https://scottbuckley.com.au/) | CC-BY 4.0 | Yes | "Music by Scott Buckley" |
| [Kevin MacLeod / incompetech](https://incompetech.com) | CC-BY 4.0 | Yes | "Music: Kevin MacLeod (incompetech.com)" |
| [Uppbeat](https://uppbeat.io) | Uppbeat Free | Yes | Creator credit in description |

Moods to curate (~15–20 tracks):
- `wonder` — bright, open, ascending (surface, opening)
- `twilight` — cooler, restrained (twilight zone)
- `pressure` — darker, heavier (deep ocean)
- `wreck` — sparse, metallic creaks (Titanic wreck)
- `hadal` — near-silence, sub-bass (Challenger Deep)
- `resolve` — gentle release (close card)

## SFX sources

| Source | Licence | Credit needed |
|---|---|---|
| [Freesound](https://freesound.org) | CC0 / CC-BY varies | Check per file |
| [Pixabay Sound Effects](https://pixabay.com/sound-effects/) | Pixabay Licence | No |
| [Mixkit SFX](https://mixkit.co/free-sound-effects/) | Mixkit Licence | No |

SFX to curate (~40):
- whoosh, riser, impact, sub-drop (transitions on stop changes)
- ocean_waves (surface bed)
- rumble_deep (pressure rumble)
- wood_creak (ship hull, wreck)
- impact_soft_bodies (pressure hits)
- splash, bubbles (marine life)
- bell (transition marker)

## Per-file metadata (stored in `src/generator/sound-catalog.ts`)

For each file:
- `path` — file in `public/audio/`
- `kind` — music \| ambience \| sfx \| voice
- `mood` — for music/ambience
- `tags` — for SFX matching
- `licence` — CC0 / CC-BY / Pixabay / Mixkit
- `credit` — attribution text for the publish pack
- `source` — URL where downloaded
- `measuredLufs` — measured after download (for gain staging)

## Integration with the existing audio spine

The existing `audio-resolve.ts` already:
- Picks library files deterministically per cue name
- Sets gains from measured loudness (TARGET_LUFS per kind)
- Chooses background music from story mood
- Adds whooshes at scene cuts
- Measures voice lines

Phase S adds on top, and is now wired (2026-11-22):
- **Score spec** (`src/generator/score-spec.ts`): `scoreFromSpec` places sections on the film's own cues (timed story beats → caption starts → scene cuts), with a `wonder → twilight → pressure → wreck → hadal → resolve` arc and a designed transition per cue. `audio.scored: true` opts in; absent, the old pick is unchanged.
- **Transitions:** `whoosh` → `whoosh_dissolve`, `riser` → `rise_short`, `impact` → `impact_soft_bodies`, `sub-drop` → `rumble_deep`. A library match wins; otherwise the sound's own synthesized file plays (never a silent or wrong cue).
- **Stems** (`src/generator/render/stems.ts`): music / ambience / SFX / voice are each rendered from the same resolved spec through `WhatIfAudio` + `CompositionAudio`'s `layer` prop, so gains and ducking are identical to the mix. Each is brought to its target (music −23, ambience −26, SFX −20, voice −16 LUFS) and `verifyStems` requires all four within 3 LU. They are diagnostic: the master is still the one full mix.
- **Bed:** the score's bed joins only when the film has no bed with that tag; a curated surface/deep pair is not doubled.

## Measured (30 s depth film, 1080×1920, `demo-depth-cinematic-v5`)

| Check | Result |
|---|---|
| Sections / transitions | 8 sections, 7 transitions, all 7 on a cue |
| Stems | music −23.1/−23 · ambience −27.5/−26 · sfx −20.2/−20 · voice −15.2/−16 LUFS |
| Final master | −14.0 LUFS, −1.0 dBTP |
| SFX / beds / music | 8/8 cues resolved (3 library, 5 synth) · 2/2 beds playable · 8/8 music sections have a file |
| Picture | 8/8 stills PASS, 1080×1920 H.264, 30.02 s |

The score's music sits low in the lossless mix (raw music stem −35.8 LUFS, raised by the master) because the library picks are quiet and `gainFor` caps its boost; that is a library-mastering limit, unchanged from before this phase. A listening sign-off on the mix is still the user's to give.

`DIVE_SCORE` / `diveSfxEvents` remain hand-written 30 s alternatives; nothing imports them. The generated score (`scoreFromSpec`) is what the film uses, so a different cut gets its own score instead of the dive's fixed one.

## Publish pack credits

Each video's publish pack (`docs/factory/20-publish.md`) generates a credits section:
```
Music:
  "Deep Wonder" — Scott Buckley (CC-BY 4.0)
  "Twilight Zone" — Kevin MacLeod (CC-BY 4.0)
SFX:
  Ocean Waves — Pixabay (Pixabay Licence)
  Deep Rumble — Freesound (CC0)
```

## What's NOT used

- The cinematic folder's Python audio synth (`template/audio/audiolib.py`) — synthesized instruments
  sound like an animated short, not a film. Its architecture (score + beds + cues on beats) informs
  Phase S, but the final mix uses recorded assets.
- Real film scores (Hans Zimmer etc.) — copyright. Stock-cinematic only.
