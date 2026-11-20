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

Phase S adds on top:
- **Score spec** (`src/generator/score-spec.ts`): sections with mood/gain/transition, auto-placed on beats
- **Stems** (`src/generator/audio-stems.ts`): separate music/ambience/SFX/voice files, measurable independently
- **Dive-specific bed**: continuous `ocean_bed` that evolves surface → pressure → wreck → hadal
- **Dive SFX**: bubbles at surface, creaks at 100–1000 m, impacts below 1000 m, rumble at 3800 m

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
