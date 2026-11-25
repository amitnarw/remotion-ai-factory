# 28. Voice and the shot — write like a person, cut on the words

The factory can time a film, light a stage and master the audio. The narration
was still wrong: three-word declarations, one slogan per beat, the same opening
over and over. This page names the failure, the arithmetic that caused it, the
voice the writer is held to, the linter that refuses the old shape, and the fact
that shot cuts land on spoken-line starts, so a rewrite moves a cut.

## 1. The problem

Three scripts from the review. They are not bad grammar; they are bad *speech*.

```text
Drop.
Heat burns skin.
Gas chokes lungs.
Pressure crushes chest.
Stone swallows whole.
```

The night script used a flat subject: "The light stays." "Plants never sleep."
"Shadows never form." "Sweat never dries." "We forget night." The rising script:
"It keeps rising." "It breaches stratosphere." "Gravity fails." "Peak reaches
moon." "Then touches star."

What they share: **three or four words a line**, a slogan rather than a thought;
**a repeated shape**, three lines opening the same way or a run of equal-length
lines with no join; **absolutes and no cause**, *never*, *always*, *nothing*
standing in for a fact while the lines shuffle without changing the meaning; and
**no specific**, no number, place, object or comparison to picture.

The clean rewrite of the same premise puts a person in the room: "The air is hot
enough to melt lead before you reach the lava." "There is no oxygen down here, so
the gas got there first." "And the rock above you weighs more than the mountain it
sits under." Thirteen, twelve and thirteen words, a cause in each line.

## 2. Why it happened: the arithmetic

`beatCountFor()` gives a Short one beat per 3.5 s, floor five. `wordsPerBeat()`
spreads the speech time at KittenTTS 2's measured 2.3 words a second, minus 0.5 s
of lead-in per beat:

```text
speech = (target − 4.3) / beats − 0.5
mid    = speech × 2.3
words  = [0.8 × mid, 1.2 × mid]      (floored at 3 and 4)
15 s:  beats  = round(15 / 3.5) = 4, floored to 5
       speech = (15 − 4.3) / 5 − 0.5 = 1.64 s
       mid    = 1.64 × 2.3 = 3.8, words = [3, 5]
```

**Five beats of three to five words.** A correct budget for five seconds of audio
and a terrible brief for a story. The model fills each beat with the shortest
thing that fits: a declaration. A 30 s Short gets nine beats and [4, 7] words,
still a slogan budget; long 16:9 films reach 9–14 and read better by accident.
The rewrite loop only counted words, so it never saw the shape.

## 3. The voice bible

One narrator talking to one listener, like a friend in the room:

- **One person, one listener.** Never an announcer, never a list. A line that
  sounds like a poster is wrong.
- **A complete thought on every line.** Six to fourteen words, with a subject
  and a verb. "Drop." has neither.
- **Each line follows from the one before.** Cause then effect, claim then proof.
  If the lines could be reordered, the script has failed.
- **One concrete specific where it is true.** A number, a place, an object, a
  comparison. Never invent a figure that is not in the premise.
- **Contractions and plain words.** *You're*, *it's*, *there's*. No ceremony.
- **Vary length and opening.** No two consecutive lines start with the same word.
  A five-word line beside a thirteen-word line is music; five fives is a metronome.
- **No slogans, no parallel declarations.** Do not open three lines with one word
  and do not write a run of equal-length lines with no join.
- **No stock phrases.** *not just*, *imagine*, *in a world where*, *here's the
  thing*, *the truth is*, *little did*, *everything changed*, *game changer*,
  *delve*, *tapestry*, *testament to*, *unleash*, *elevate*, *embark*.

`channels/what-if.json` carries the same brief in one line: one person talking to
a friend, a complete thought on every line, cause before effect, a concrete
specific, contractions, varied openings, never a list of slogans.

## 4. The linter

`src/generator/pipeline/voice-lint.ts` is pure TypeScript: no I/O, no model, no
clock. `voiceFindings(lines, settings)` takes `{ id, text }` lines and optional
settings, returns findings, never throws, and returns `[]` for a clean script.
Defaults are `targetDuration` 30 s and `format` `"9:16"`. A finding carries the
line id as `beat` when it concerns one line, plus a short human-readable `detail`.

| Rule | Fires when | What it catches |
|---|---|---|
| `TELEGRAM` | At 12 s or longer, any line under 5 words, or a mean under 6. Below 12 s, any line under 3 words. | The slogan budget. |
| `PARALLEL_OPENERS` | 3+ lines share a first word (ignoring *the/a/an/and/but*), or 3+ consecutive lines have the same word count with no conjunction or comma. | The repeated shape. |
| `ABSOLUTE_REPEAT` | The same absolute from *never, always, nothing, nobody, everyone, everywhere, forever, none, all* appears in more than one line. | Absolutes for facts. |
| `AI_PHRASE` | A stock phrase appears, case-insensitive: *not just*, *isn't about*, *imagine*, *in a world where*, *the truth is*, *delve*, *tapestry*, and the rest above. | The model's own tell. |
| `UNIFORM_LENGTH` | At 5+ lines, the population standard deviation of word counts is under 1.2. | The metronome. |
| `DANGLING_PRONOUN` | 2+ consecutive lines start with *It/They/This/That/These/Those*. | *It keeps rising. It breaches.* |
| `NO_CAUSE` | At 4+ lines, fewer than half carry a causal connective (*because, so, which means, that means, until, unless, if, then, after, before, while, as a result*), a digit, or a comparison (*more than, less than, taller, deeper, heavier, faster, bigger, smaller, twice, half*). | A list where an argument should be. |

The three review scripts produce `TELEGRAM`; the lava script also trips
`PARALLEL_OPENERS`, `UNIFORM_LENGTH` and `NO_CAUSE`; the night script trips
`ABSOLUTE_REPEAT`; the rising script trips `DANGLING_PRONOUN`. The clean three
lines return `[]`. `voice-lint.test.ts` pins every rule and runs offline in under
a second:

```powershell
npx tsx --test src/generator/pipeline/voice-lint.test.ts
```

## 5. What happens when a script fails

The check runs between the writer and anything that times or draws the film. Five
of the seven rules are **fatal** on their own: the ones that name the defect the
review heard (`TELEGRAM`, `PARALLEL_OPENERS`, `ABSOLUTE_REPEAT`, `AI_PHRASE`,
`DANGLING_PRONOUN`). The other two (`UNIFORM_LENGTH`, `NO_CAUSE`) are
**advisory**: they can be true of good writing, so they are reported but never
fail a plan.

1. **Clean.** No fatal finding: the script goes on.
2. **One rewrite.** The fatal findings go back to the writer as notes — rule,
   line id, detail — and it rewrites only the flagged lines. One pass only.
3. **Still failing.** The plan fails. No render, no silent fallback to the bad
   script, no "ship it anyway". The findings are the error message.

One rewrite, not a loop. A model asked to grade its own rewrite will usually agree
with itself; two rounds cost time and hide the failure. The 12 s floor exists
because below it there is no room for six words on a line; even there, a two-word
line is refused.

Long-form films (over 3 minutes, written act by act) are **not** gated yet: the
check runs on the short-form writer. That is deliberate for now — the films under
review are Shorts — and recorded here so a long-form pass does not look checked
when it is not.

## 6. The cut lands on the word

Shot cuts start at the first frame of each spoken line, so the picture changes
when a thought begins. That also means **an editor rewrite moves the cut**: if a
line gets shorter or longer, its own start may hold but the next line's start
moves, and every cut timed from the old line times is wrong.

```text
write -> voice check -> editor -> timing -> shots -> render
```

A rewrite after the shot plan is built invalidates that plan. Rebuild the timings
and the cuts; do not nudge them by hand. The linter runs before the editor pass so
a line that must be rewritten is rewritten before anyone pays to time and frame it.

## 7. The six scripts approved at R1 (2026-11-24)

Fifteen seconds each: the hook, then three beats. Every beat opens by picking up
the one before it (*and*, *so*, *but*, *then*) so the script is one thought, not
four facts. Everyday words, no science nouns, nothing that would not be said out
loud. All six return no findings from `voiceFindings` at 15 s; the spoken word
counts are 27 to 36, which is 13 to 16 seconds at the measured voice speed.

| Stage | Hook | Beats |
|---|---|---|
| `interior` | What if you fell into a lake of fire? | Your clothes would catch fire before you land. / And the lava is thicker than honey. / So you float on top, then sink slowly. |
| `landscape` | How tall can a mountain get before it snaps? | Rock starts to crack at nine kilometres. / But Mars pulls weaker, so its mountain grows. / And that one is wider than France. |
| `city` | What if the lights never went out? | Shops stay open and people keep working. / And trucks keep coming at three in the morning. / So after a year, nobody can sleep. |
| `sea` | What if you woke up and the sea was gone? | The water pulls back six metres. / So the boats fall over and the fish flap on the mud. / And then the land itself starts to rise. |
| `sky` | What if the sun never went down? | Half the world stays bright forever. / And the other half stays cold and black. / So a giant storm never stops. |
| `space` | What if you looked up and the Moon was gone? | The sea would hardly move at all. / And the whole Earth would start to tilt. / Then the deserts would slowly spread. |

The review caught three things in order, and each change is the rule now: hooks
must be a plain question a person would ask (not personification like "the sun
forgot"); lines must be words you would say out loud (not "a third as high" or
"the ice shifts and the deserts spread"); and each beat must open on a
connection to the last, or the script reads as unrelated facts ("this is not how
a normal human being talks").

## 8. One camera per line, in every stage

The cut is only half the work: a cut to a different second of the same view is
still one picture. Every story stage therefore keeps the signed-off opening as
shot 0 and adds five more framings, one per later line, so a six-line film
never shows the same picture twice. A longer film reuses a framing from
further out; it never repeats the identical camera.

| Stage | Shot 0 (signed off, unchanged) | Shots 1-5 |
|---|---|---|
| `interior` | the wide dolly in, over the lake | low on the right bank; low from the left bank, across the melt; waterline on the left, the fountain centred; side-on from the left wall; close over the melt |
| `landscape` | the aerial push on the ridge | three-quarter from the west; high from the east; three-quarter from the east; far and high from the south; from the north-west shoulder |
| `city` | the aerial push down the grid | rooftop west, set back from the near block; steep from above; rooftop east, set back; far wide from the south; behind the west end |
| `sea` | the low push along the water | bow quarter; high three-quarter from behind; look back from beyond the boat; surface skim with the hull cropped; far wide |
| `sky` | the lateral drift and crane | low in the meadow; high on the hill; behind the near copse; high and wide from the left; low on the path |
| `space` | the orbit | half-orbit over the day-side sea; three-quarter from above; from the far side; out of the shadowed limb; far and high over the dust lane |

Each shot also changes something visible inside itself, so the picture is never
frozen between cuts: the volcano sprays, bursts and throws a surge ring; the
mountain's summit grows 104 units and stays grown, while rock and ice break
off its face all through the film and land with dust and a shake; the city lights come on and
traffic surges; the sea hands a swell and a gust along the water; the sky
draws a veil, a flock and the gust's racing shadows, and a storm front with
lightning crosses under every shot; the Earth turns under a limb flare while
meteors cross. A film with no cuts (one line, an archived spec)
gets none of these: the stage returns the single camera and the events stay off.

The switching is mechanical, in `src/methods/animation/cuts.ts`: a shot starts
at each spoken line's measured `at`, the opening line keeps shot 0, and a cut
needs at least 0.8 s of shot, a 0.45 s gap and a 0.6 s tail, six cuts at most.
The gate proves the result per shot: `cuts N/N hard` (each cut jumps at least
8/255 with 2.5x the drift inside a shot) and `shots K distinct` (every pair of
shots at least 10/255 apart). Three further rows read the finished clip rather
than the stills, because a still cannot show that anything happens: `hero
motion` (the peak block change inside each shot, so a shot is never a locked-off
plate), `event amplitude` (the largest of those peaks across the film) and
`world present` (detail in the outer ring
of the frame - a subject on black scores near zero).

The four rebuilds behind those rows, all measured on the finished clips: the city
lights a flashing sign on the near block and sweeps a searchlight across the
towers; the sea runs a foam crest and a short burst of white water across the
bay; the sky carries a storm bank with lightning through the whole film; the
Earth's orbit gains a 240-rock debris lane and a flare that swells and dims at the
sun's shoulder. In every case the event is a visible change inside the shot, not
a faster camera move.

### Captions arrive in chunks, and the gate has to know

A line is voiced as one file but captioned as two or three chunks, because the
caption style breaks long lines for readability. `voice windows` therefore
walks the chunks in order and asks whether a run of consecutive chunks covers
the spoken line with no gap: a 0.02 s gap, a line that starts before its first
chunk, or a line that outlasts its last chunk all fail. The check used to look
for a single chunk spanning the whole line, which passed short lines and failed
every line long enough to be split - the R1 scripts, all of them.

### R2 status (2026-11-24)

Both R2 stages were approved on their clips: the 20 s volcano film at
`output/what-if-you-fell-into-a-lake-of-fire-a75f8c/video.mp4` (interior) and
the 15.15 s mountain film at
`output/how-tall-can-a-mountain-grow-ac9ba8/video.mp4` (landscape). Four stills
and each clip were shown, and every gate row passed, including the three
film-level rows above. R2 is closed; the other four stages are reviewed at R3.

### R3 evidence (2026-11-25)

The four remaining stages were re-gated on the current tree after the R2 fixes,
and four stills per clip were inspected. The numbers below are the gate's own;
the verdict is the user's, so this section records evidence, not approval.

| Stage / run | Length | `shots` | `hero motion` | `event` | `world` | LUFS / dBTP |
|---|---|---|---|---|---|---|
| city `what-if-a-city-never-slept-d06b2a` | 15.02 s | 12.3 | 66.8/23.5/60.1/52.0 | 66.8 | 35.9/27.1/21.7/48.2 | -14.3 / -1.3 |
| sea `what-if-the-tide-stopped-coming-in-79c730` | 15.02 s | 28.5 | 59.3/52.6/43.9/34.8 | 59.3 | 52.5/47.7/29.1/71.1 | -14.1 / -1.4 |
| sky `what-if-the-sun-never-set-15a05c` | 15.02 s | 16.2 | 97.0/56.7/78.7/100.6 | 100.6 | 58.6/61.5/52.0/59.7 | -14.2 / -1.0 |
| space `what-if-the-moon-disappeared-82155d` | 15.02 s | 14.6 | 31.9/42.7/34.5/54.0 | 54.0 | 33.2/34.8/33.9/32.6 | -14.1 / -1.4 |

Every film also passed `stills`, `cuts` (3/3 hard in all four), `duration`,
`picture`, `codec`, `size`, `sfx cues`, `beds`, `music` and `voice windows`.

What changed between the rejection and these numbers:

- **city:** the blank beige panel was a sign nobody had lit. It is now a warm
  additive lightbox with a rim and a spill glow (`19df88e`), so the far shot
  reads a lit sign instead of a card.
- **sea:** white foam pills became foam lace with torn spray and near-water
  sparkle (`021b3b2`), after the crest glint was made hard-on (`d8d3038`) so the
  burst is measurable; the swell and gust rigs are in `d56fd05`, `1656a99`,
  `fdefb45`, `9567dee`.
- **sky:** a storm bank with rain curtains and five stepped strikes (`d2b5d9d`),
  a colder cast, a softened sun disc, and the copse shot pulled back so it no
  longer fills the frame with black cones.
- **space:** Earth repainted (`1c91aaa`) - ocean and land no longer share a
  value, a narrow shelf rings each coast, deserts sit in the horse latitudes,
  and the weather is painted into the ground map instead of a separate unlit
  shell (which read as grey smoke). The limb is a radial halo that hugs the
  silhouette, not a drawn hoop, and the sun sprite is smaller and hotter. The
  debris lane and limb flare are `db9489a`.


