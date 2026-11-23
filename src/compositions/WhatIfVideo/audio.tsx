/**
 * WhatIfVideo/audio.tsx — plays the mix the resolver prepared (audio-resolve.ts):
 * one-shot sound effects, scene-cut whooshes, ambience beds and background music,
 * and the narration / dialogue lines.
 *
 * Music and beds duck under speech. Their level drops by DUCK_DEPTH (-8 dB)
 * while a voice line is playing, easing in before it and out after it.
 * Every cue is at the level its gain gives it, so no sound is set by ear.
 */
import * as React from "react";
import { Audio, Sequence, interpolate, staticFile } from "remotion";
import { secToFrame } from "../../generator/timing";
import { ShotSpec } from "../../generator/spec.schema";

export type AudioLayer = "music" | "ambience" | "sfx" | "voice";

interface CompositionAudioProps {
  spec: ShotSpec;
  fps: number;
  /** Render only this stem (stems.ts). Absent: the full mix, as always. */
  layer?: AudioLayer;
}

const DUCK_DEPTH = 0.6; // 1 - 0.6 = 0.4 of the level, about -8 dB under speech
const DUCK_ATTACK = 0.2; // seconds before a line the music starts to dip
const DUCK_RELEASE = 0.4; // seconds after a line the music returns
const VOICE_DEFAULT_GAIN = 0.9;

/** Duck factor (1 = full level, 1 - DUCK_DEPTH = fully ducked) at a time in seconds. */
function duckFactor(voices: Array<{ at: number; dur?: number }>): (sec: number) => number {
  const spans = voices.map((v) => {
    const end = v.at + (v.dur ?? 2);
    return { start: v.at, end };
  });
  return (sec: number) => {
    let env = 0;
    for (const s of spans) {
      let e = 0;
      if (sec >= s.start - DUCK_ATTACK && sec < s.start) e = (sec - (s.start - DUCK_ATTACK)) / DUCK_ATTACK;
      else if (sec >= s.start && sec <= s.end) e = 1;
      else if (sec > s.end && sec <= s.end + DUCK_RELEASE) e = 1 - (sec - s.end) / DUCK_RELEASE;
      env = Math.max(env, e);
    }
    return 1 - DUCK_DEPTH * env;
  };
}

/** An ambience bed with its fades (seconds; sound.ts AmbientBed). */
type Bed = NonNullable<NonNullable<ShotSpec["audio"]>["ambient"]>[number] & { fadeIn?: number; fadeOut?: number };

/**
 * A bed's fade at a time (1 = full level). Beds fade only where they cross
 * over (a time-lapse's light change, sound.ts lapseAmbience), so the ramps
 * are equal-power (a quarter sine): two beds crossing over the same window
 * keep the loudness steady, where straight lines would dip 3 dB in the
 * middle. Music keeps its straight fades: it fades to and from silence.
 */
export function bedFade(bed: { from: number; fadeIn?: number; fadeOut?: number }, end: number, sec: number): number {
  const ramp = (x: number) => (x >= 1 ? 1 : x <= 0 ? 0 : Math.sin((x * Math.PI) / 2));
  let g = 1;
  if (bed.fadeIn && bed.fadeIn > 0) g *= ramp((sec - bed.from) / bed.fadeIn);
  if (bed.fadeOut && bed.fadeOut > 0) g *= ramp((end - sec) / bed.fadeOut);
  return g;
}

/** Local file, or the synthesized fallback in public/sfx. */
function sfxSrc(cue: { tag: string; file?: string }): string {
  return cue.file ? staticFile(cue.file) : staticFile(`sfx/${cue.tag}.wav`);
}

function warmUp(volume: number | ((f: number) => number)): (f: number) => number {
  return (f: number) => {
    if (f < 1) return 0;
    return typeof volume === "function" ? volume(f) : volume;
  };
}

/**
 * Remotion turns a per-frame volume function into one nested ffmpeg `if()` per
 * distinct value, and ffmpeg refuses expressions nested more than 100 deep. Its
 * own rounding guarantees 98 levels only while a layer stays at or below 1.0,
 * but a library bed's resolved level can sit above 1 (a file's loudness gain ×
 * the `vol` trim). Such a bed's fade + duck curve produced 100+ distinct values
 * and the audio render died in ffmpeg (`Missing ')' or too many args`).
 *
 * Quantizing on a 96-step grid across the layer's own maximum keeps every curve
 * at 97 values or fewer, whatever its level. The largest step is a 96th of the
 * layer (under 0.2 dB on a bed near 0.35), and the ends stay exact: 0 at
 * silence, `max` at full level.
 */
export function steppedVolume(max: number, volume: (f: number) => number): (f: number) => number {
  if (!(max > 0)) return volume;
  const unit = max / 96;
  return (f) => {
    const step = Math.round(volume(f) / unit);
    if (step <= 0) return 0;
    if (step >= 96) return max;
    return step * unit;
  };
}

export const CompositionAudio: React.FC<CompositionAudioProps> = ({ spec, fps, layer }) => {
  const events = spec.events ?? [];
  const audio = spec.audio ?? {};
  const soundEffects = audio.soundEffects ?? true;
  const ambient: Bed[] = audio.ambient ?? [];
  const voiceFiles = audio.voiceFiles ?? [];
  const music = audio.music ?? [];
  const transitions = soundEffects ? audio.transitions ?? [] : [];
  const duration = Math.max(...spec.scenes.map((s) => s.to));
  const duck = duckFactor(voiceFiles);
  // A stem render plays one layer; the full mix plays all of them.
  const on = (l: AudioLayer) => layer === undefined || layer === l;

  return (
    <>
      {on("sfx") && soundEffects ? events.flatMap((ev, ei) =>
        (ev.sfx ?? []).map((cue, i) => {
          const at = secToFrame((cue.at ?? ev.t) as number, fps);
          const to = cue.to ? secToFrame(cue.to as number, fps) : undefined;
          const seqDuration = to ? Math.max(2, to - at) : undefined;
          const gain = cue.gain ?? 1;
          return (
            <Sequence key={`${ev.name}-${ei}-${i}`} from={Math.max(0, at)} durationInFrames={seqDuration}>
              <Audio
                src={sfxSrc(cue)}
                volume={steppedVolume(gain, warmUp((f: number) => {
                  if (!seqDuration) return gain;
                  if (cue.volume === "ramp-up") return interpolate(f, [0, seqDuration], [0.05, 1]) * gain;
                  if (cue.volume === "ramp-down") return interpolate(f, [0, seqDuration], [1, 0.02]) * gain;
                  return gain;
                }))}
              />
            </Sequence>
          );
        }),
      ) : null}

      {on("sfx") ? transitions.map((tr, i) => (
        <Sequence key={`cut-${i}`} from={Math.max(0, secToFrame(tr.t, fps))}>
          <Audio src={tr.file ? staticFile(tr.file) : staticFile("sfx/whoosh_dissolve.wav")} volume={tr.gain ?? 1} />
        </Sequence>
      )) : null}

      {on("ambience") ? ambient.map((bed, i) => {
        const fromFrame = secToFrame(bed.from, fps);
        const toFrame = bed.to ? secToFrame(bed.to, fps) : undefined;
        // A library bed is already at its target loudness (gain), so `vol` is a
        // relative trim around the 0.35 default. A synthesized bed keeps `vol` as-is.
        const level = bed.file
          ? (bed.gain ?? 1) * Math.min(2, Math.max(0.25, (bed.vol ?? 0.35) / 0.35))
          : bed.vol ?? 0.35;
        const src = bed.file ? staticFile(bed.file) : staticFile(`sfx/${bed.tag}.wav`);
        // A bed without fades plays exactly as it always has.
        const fades = !!(bed.fadeIn || bed.fadeOut);
        const end = bed.to ?? duration;
        // Beds loop from the start of the file, so they never run out before
        // the scene ends (synthesized beds are 30 s, videos can be longer). A
        // bullet time's slowed bed (loop false) is rendered to the cue's end.
        return (
          <Sequence
            key={`ambient-${i}`}
            from={Math.max(0, fromFrame)}
            durationInFrames={toFrame ? Math.max(2, toFrame - fromFrame) : undefined}
          >
            <Audio
              src={src}
              loop={bed.loop !== false}
              loopVolumeCurveBehavior="extend"
              volume={steppedVolume(level, (f: number) => {
                const sec = (fromFrame + f) / fps;
                return fades ? level * bedFade(bed, end, sec) * duck(sec) : level * duck(sec);
              })}
            />
          </Sequence>
        );
      }) : null}

      {on("music") ? music.map((m, i) => {
        if (!m.file) return null;
        const fromFrame = secToFrame(m.from, fps);
        const end = m.to ?? duration;
        const toFrame = secToFrame(end, fps);
        const fadeIn = m.fadeIn ?? 1;
        const fadeOut = m.fadeOut ?? 1.5;
        const level = m.gain ?? 1;
        return (
          <Sequence key={`music-${i}`} from={Math.max(0, fromFrame)} durationInFrames={Math.max(2, toFrame - fromFrame)}>
            <Audio
              src={staticFile(m.file)}
              loop={m.loop ?? true}
              loopVolumeCurveBehavior="extend"
              volume={steppedVolume(level, (f: number) => {
                const sec = (fromFrame + f) / fps;
                const fade = Math.min(
                  fadeIn > 0 ? Math.min(1, (sec - m.from) / fadeIn) : 1,
                  fadeOut > 0 ? Math.min(1, (end - sec) / fadeOut) : 1,
                );
                return level * Math.max(0, fade) * duck(sec);
              })}
            />
          </Sequence>
        );
      }) : null}

      {on("voice") ? voiceFiles.map((vf, i) => {
        const at = secToFrame(vf.at ?? 0, fps);
        const gain = vf.gain ?? VOICE_DEFAULT_GAIN;
        return (
          <Sequence key={`voice-${i}`} from={Math.max(0, at)}>
            <Audio src={staticFile(vf.file)} volume={steppedVolume(gain, warmUp(gain))} />
          </Sequence>
        );
      }) : null}
    </>
  );
};
