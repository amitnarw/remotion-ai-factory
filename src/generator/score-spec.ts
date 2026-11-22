/**
 * src/generator/score-spec.ts — Phase S: cinematic score specification.
 *
 * A score is a sequence of sections, each with a mood, a gain curve, and
 * optional transition cues. Sections are placed on the timeline by beats
 * (voice cues), so the music builds to the final stop and ducks under voice.
 *
 * Pure: no fs, no browser. All times are seconds.
 */
/* eslint-disable @remotion/non-pure-animation */
import { z } from "zod";
import { videoSeconds, type ShotSpec } from "./spec.schema";

/** One section of the score. */
export const ScoreSectionSchema = z.object({
  /** Seconds, inclusive start. */
  from: z.number().min(0),
  /** Seconds, exclusive end. */
  to: z.number().positive(),
  /** Mood key: matches a music track in the library. */
  mood: z.string(),
  /** Relative gain 0..1 for this section (1.0 = full, 0.3 = quiet). */
  gain: z.number().min(0).max(1).default(0.5),
  /** Duck under voice when true (default true). */
  duckUnderVoice: z.boolean().default(true),
  /** Transition into this section: none, riser, impact, whoosh, sub-drop. */
  transition: z.enum(["none", "riser", "impact", "whoosh", "sub-drop"]).default("none"),
  /** Seconds before this section's start to place the transition cue. */
  transitionAt: z.number().min(0).default(0),
});
export type ScoreSection = z.infer<typeof ScoreSectionSchema>;

/** The complete score spec. */
export const ScoreSchema = z.object({
  /** Sections in time order. Must cover [0, duration] without gaps. */
  sections: z.array(ScoreSectionSchema).min(1),
  /** Continuous ambience bed: mood key and base gain. */
  bed: z.object({
    mood: z.string(),
    /** Relative gain 0..1. */
    gain: z.number().min(0).max(1).default(0.4),
  }).optional(),
  /** Voice ducking depth 0..1 (0 = no ducking, 1 = full cut). */
  voiceDuck: z.number().min(0).max(1).default(0.5),
  /** SFX on/off (master switch, per the spec's soundEffects). */
  soundEffects: z.boolean().default(true),
});
export type ScoreSpec = z.infer<typeof ScoreSchema>;

/** The moods a score climbs through. Each maps to library tags in audio-resolve. */
export const SCORE_MOODS = ["wonder", "twilight", "pressure", "wreck", "hadal", "resolve"] as const;
export type ScoreMood = (typeof SCORE_MOODS)[number];

/** Transition cue per section change, in a fixed order (impact on a heavy low point). */
const TRANSITION_CYCLE = ["whoosh", "riser", "impact", "sub-drop"] as const;

/** What a score needs from a spec: its length, its cues, and whether it dives. */
export interface ScoreSource {
  /** Film length in seconds. */
  duration: number;
  /** Story/voice cue starts in seconds, ascending, > 0. */
  cues: number[];
  /** A depth film (the dive's bed and arc). */
  depth?: boolean;
}

/**
 * Build a cinematic score from a film's own structure.
 *
 * Sections begin at the film's real cues (timed story beats, else caption
 * starts, else scene cuts), so every transition lands on a beat rather than on
 * a guessed bar line. The mood and gain follow a fixed arc: open bright, cool
 * through the surface, darken with depth, release at the close. A film with no
 * usable cues becomes one section — honest, not invented.
 */
export function scoreFrom(source: ScoreSource): ScoreSpec {
  const duration = Math.max(0.5, source.duration);
  const sorted = [...new Set(source.cues.filter((t) => Number.isFinite(t) && t > 0.15 && t < duration - 0.15))].sort(
    (a, b) => a - b,
  );
  // At most one section every ~2 s: more music changes than that is noise.
  // Compare with the last cue kept, so a run of close cues cannot slip one in.
  const cuts: number[] = [];
  for (const t of sorted) {
    if (t < 2) continue;
    if (cuts.length && t - cuts[cuts.length - 1]! < 2) continue;
    cuts.push(t);
  }
  const bounds = [0, ...cuts, duration];
  const count = bounds.length - 1;

  const sections: ScoreSection[] = [];
  for (let i = 0; i < count; i++) {
    const from = bounds[i]!;
    const to = bounds[i + 1]!;
    const frac = count > 1 ? i / (count - 1) : 0;
    const mood = SCORE_MOODS[Math.min(SCORE_MOODS.length - 1, Math.round(frac * (SCORE_MOODS.length - 1)))];
    // Bright and present at the surface, thinning by about 6 dB with depth, a
    // soft release at the close. The library pick already sits at the music
    // target, so these are a musical arc, not a second attenuation.
    const gain = count === 1 ? 0.9 : i === count - 1 ? 0.5 : Number((0.95 - 0.5 * frac).toFixed(2));
    sections.push({
      from,
      to,
      mood,
      gain,
      duckUnderVoice: true,
      transition: i === 0 ? "none" : TRANSITION_CYCLE[(i - 1) % TRANSITION_CYCLE.length]!,
      transitionAt: 0,
    });
  }

  return {
    sections,
    bed: { mood: "ocean_waves", gain: source.depth ? 0.35 : 0.3 },
    voiceDuck: 0.5,
    soundEffects: true,
  };
}

/** The cue starts a spec offers: timed story beats, else caption starts, else scene cuts. */
export function scoreCues(spec: {
  story?: { beats?: Array<{ from?: number }> };
  captions?: Array<{ from: number }>;
  scenes?: Array<{ from: number }>;
}): number[] {
  const timed = (spec.story?.beats ?? []).map((b) => b.from).filter((t): t is number => typeof t === "number" && t > 0.15);
  const source = timed.length >= 2 ? timed : (spec.captions ?? []).map((c) => c.from).filter((t) => t > 0.15);
  const cuts = source.length >= 2 ? source : (spec.scenes ?? []).map((s) => s.from).filter((t) => t > 0.15);
  return [...new Set(cuts)].sort((a, b) => a - b);
}

/** The score for a real spec: its length, its cues, and whether it dives. */
export function scoreFromSpec(spec: ShotSpec): ScoreSpec {
  return scoreFrom({
    duration: videoSeconds(spec),
    cues: scoreCues(spec),
    depth: spec.data?.kind === "depth",
  });
}

/** One placed audio event: a cue at a specific time. */
export interface AudioEvent {
  /** Seconds, when the event starts. */
  at: number;
  /** Cue name: matches a sound in BUILT_IN_SOUND_QUERY. */
  cue: string;
  /** Relative gain 0..1. */
  gain: number;
  /** Optional label for the audit trail. */
  label?: string;
}

/** Build auto-placed transition events from a score spec and beat times.
 *
 * For each section with a transition != "none", place the transition cue
 * `transitionAt` seconds before the section starts. Only beats that are voice
 * cues get transitions (so the music breathes with the narration).
 */
export function transitionEvents(
  score: ScoreSpec,
  beats: Array<{ id: string; at: number; say?: string }>,
): AudioEvent[] {
  const events: AudioEvent[] = [];
  for (const s of score.sections) {
    if (s.transition === "none") continue;
    // Find the beat closest to the section start.
    const beat = beats.reduce(
      (best, b) => (Math.abs(b.at - s.from) < Math.abs(best.at - s.from) ? b : best),
      beats[0],
    );
    const at = Math.max(0, s.from - (s.transitionAt ?? 0));
    events.push({
      at,
      cue: s.transition,
      gain: s.transition === "impact" ? 0.8 : 0.5,
      label: `${s.transition} into "${s.mood}" at ${s.from.toFixed(1)}s (beat "${beat.say ?? beat.id}")`,
    });
  }
  return events;
}

/** The music cues a score asks for: one per section, at the section's own gain. */
export function scoreMusic(score: ScoreSpec): Array<{ mood: string; from: number; to: number; gain: number }> {
  return score.sections.map((s) => ({ mood: s.mood, from: s.from, to: s.to, gain: s.gain }));
}

/**
 * The score's transition one-shots, one at each section start (the section's
 * own cue). The beats handed to `transitionEvents` are the section starts
 * themselves, so a transition can never drift off its cue.
 */
export function scoreTransitionEvents(score: ScoreSpec): AudioEvent[] {
  const beats = score.sections.map((s, i) => ({ id: `section-${i}`, at: s.from, say: s.mood }));
  return transitionEvents(score, beats);
}

/** The dive's cinematic score: continuous depth-aware bed + building music.
 *
 * Surface (0–9 s): warm, bright, open
 * Twilight (9–13 s): cooler, more restrained
 * Pressure (13–17 s): darker, heavier
 * Wreck (17–21 s): creaks, metal, sparse
 * Hadal (21–28 s): near-silence, sub-bass, distant
 * Close (28–30 s): release, resolve
 */
export const DIVE_SCORE: ScoreSpec = {
  sections: [
    { from: 0, to: 9, mood: "wonder", gain: 0.5, duckUnderVoice: true, transition: "none", transitionAt: 0 },
    { from: 9, to: 13, mood: "twilight", gain: 0.45, duckUnderVoice: true, transition: "whoosh", transitionAt: 0.5 },
    { from: 13, to: 17, mood: "pressure", gain: 0.4, duckUnderVoice: true, transition: "riser", transitionAt: 0.8 },
    { from: 17, to: 21, mood: "wreck", gain: 0.35, duckUnderVoice: true, transition: "impact", transitionAt: 1.0 },
    { from: 21, to: 28, mood: "hadal", gain: 0.2, duckUnderVoice: true, transition: "sub-drop", transitionAt: 1.5 },
    { from: 28, to: 30, mood: "resolve", gain: 0.3, duckUnderVoice: true, transition: "riser", transitionAt: 0.5 },
  ],
  bed: { mood: "ocean_bed", gain: 0.35 },
  voiceDuck: 0.5,
  soundEffects: true,
};

/** Auto-place SFX on the dive's stops: bubbles at surface, creaks at depth. */
export function diveSfxEvents(
  beats: Array<{ id: string; at: number; say?: string; value?: number }>,
): AudioEvent[] {
  const events: AudioEvent[] = [];
  for (const b of beats) {
    const depth = b.value ?? 0;
    if (depth <= 100) {
      events.push({ at: b.at, cue: "ocean_waves", gain: 0.3, label: `surface bubbles at ${b.say ?? b.id}` });
    }
    if (depth > 100 && depth <= 1000) {
      events.push({ at: b.at, cue: "wood_creak", gain: 0.4, label: `hull creak at ${depth} m (${b.say ?? b.id})` });
    }
    if (depth > 1000) {
      events.push({ at: b.at, cue: "impact_soft_bodies", gain: 0.5, label: `pressure hit at ${depth} m (${b.say ?? b.id})` });
    }
    if (depth >= 3800) {
      events.push({ at: b.at, cue: "rumble_deep", gain: 0.6, label: `trench rumble at ${b.say ?? b.id}` });
    }
  }
  return events;
}
