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
