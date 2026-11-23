/**
 * src/methods/lemo/router.ts — phase 6: the lemo per-beat style router.
 *
 * Decides, for each story beat, which medium renderer and which style pack
 * to use. Deterministic: same spec + same packs → same choices, every time.
 * Beat-aligned: every style change sits on a beat boundary, never inside a
 * beat's window.
 *
 * Rules (docs/factory/23-visual-methods.md §6.3):
 *   - K = clamp(1, ceil(durationSeconds / 3), 8) max distinct styles per video
 *   - Segment minimum 1.2 s (short beats merge into their neighbour)
 *   - Never select an unsupported style (needsImageGen → unsupported)
 *   - Every style change carries a written reason
 */
import { findPack, LEMO_PACKS, LemoPack } from "./packs";
import { resolvePlanOverrides } from "./catalog";
import { dataContentFor } from "./data-content";
import type { ShotSpec } from "../../generator/spec.schema";
import type { LemoSegment } from "./renderer";

/** One routing decision: medium + style for one beat. */
export interface RouteDecision {
  /** Beat id the decision belongs to. */
  beatId: string;
  /** Medium id (e.g. "type-only", "chart", "diagram", "document"). */
  medium: string;
  /** Style pack slug (treatment on top of the medium). */
  style: string;
  /** Human reason for this choice. */
  reason: string;
}

/** The router's output: segments plus a per-decision audit trail. */
export interface RoutePlan {
  segments: LemoSegment[];
  decisions: RouteDecision[];
  /** Distinct styles used (≤ K). */
  styleCount: number;
}

/** Max distinct styles in one lemo video, derived from length. */
export function maxStylesFor(durationSeconds: number): number {
  return Math.min(8, Math.max(1, Math.ceil(durationSeconds / 3)));
}

/** A beat with resolved from/to seconds. */
interface TimedBeat {
  id: string;
  from: number;
  to: number;
  say?: string;
  see?: string;
  pace?: "quick" | "normal" | "linger";
}

/** The mediums that draw numbers. They may only run from spec.data (see below). */
const DATA_MEDIUMS = new Set(["chart", "diagram", "document"]);

/**
 * Pick a medium for a beat based on its content hints.
 *
 * The data mediums are only reachable when the spec carries a data block: a
 * chart drawn without one would have to invent its figures, and no number may
 * appear on screen unless it is in spec.data. With no data the cue falls
 * through to the next medium that can draw real words and real pictures.
 */
function mediumForBeat(beat: TimedBeat, allowData: boolean): string {
  const text = `${beat.say ?? ""} ${beat.see ?? ""}`.toLowerCase();
  if (allowData) {
    if (/number|percent|growth|over time|trend|rise|fall/.test(text)) return "chart";
    if (/connect|link|source|process|sink|overview|system/.test(text)) return "diagram";
    if (/note|observation|evidence|record|document/.test(text)) return "document";
  }
  // Phase 4 mediums. These cues sit after the original four so existing
  // scripts route exactly as before; each new medium is only reachable once
  // the older cues have had their turn.
  if (/\bshot\b|footage|camera|\bfilm\b|\bnews\b|\blive\b|archive|documentary|\bscene\b/.test(text)) {
    return "film-stock";
  }
  if (/paint|portrait|canvas|brush|colour|color|gallery|artwork/.test(text)) return "painting";
  if (/object|model|block|structure|machine|device|room|isometric/.test(text)) return "3d-object";
  if (/poster|newspaper|headline|print|edition|stamp|map|leaflet/.test(text)) return "print";
  if (/draw|sketch|plan|board|explain|arrow|scribble|outline/.test(text)) return "sketch";
  if (/light|glow|signal|wave|electric|energy|neon|dark|circuit/.test(text)) {
    return "light-abstract";
  }
  return "type-only";
}

/** True when this spec carries the figures a data medium draws from. */
export function hasLemoData(spec: ShotSpec): boolean {
  return (spec.data?.items?.length ?? 0) > 0;
}

/**
 * A forced style or a per-beat override may ask for a data medium on a plan
 * with no figures. That cannot be drawn honestly, so it is refused here with a
 * message the UI can show: choose another style, or add the data block.
 *
 * Style gates and the style sheet render sample content on purpose; their spec
 * sets settings.lemoSampleContent, which is the only way past this check.
 */
function dataProblem(
  spec: ShotSpec,
  forced: LemoPack | null,
  overrides: Map<string, { beatId: string; medium: string; style: string }>,
): string | null {
  if (hasLemoData(spec) || spec.settings?.lemoSampleContent === true) return null;
  if (forced && DATA_MEDIUMS.has(forced.medium)) {
    return (
      `lemo: the forced style "${forced.slug}" draws a ${forced.medium} and needs figures, ` +
      `but this plan has no data block - choose a style for other content, use auto styles, or add the figures`
    );
  }
  for (const o of overrides.values()) {
    if (!DATA_MEDIUMS.has(o.medium)) continue;
    return (
      `lemo: the choice for beat "${o.beatId}" draws a ${o.medium} and needs figures, ` +
      `but this plan has no data block - choose a style for other content, or add the figures`
    );
  }
  return null;
}

/**
 * A forced style from settings (Phase 4): every beat uses this one pack's
 * medium and treatment. An unknown or unsupported slug fails loudly - an
 * explicit choice must never silently become a different style.
 *
 * The error names the slug only. Pack display names, poster text and style
 * notes are never exposed here (legal rule, doc §12).
 */
function forcedPack(spec: ShotSpec): LemoPack | null {
  if (spec.settings?.lemoStyleMode !== "forced") return null;
  const slug = (spec.settings.lemoStyle ?? "").trim();
  if (!slug) {
    throw new Error('lemo: settings.lemoStyleMode is "forced" but settings.lemoStyle is empty');
  }
  const pack = findPack(slug);
  if (!pack) {
    throw new Error(`lemo: unknown style "${slug}" - run npm run method:list to see the usable style ids`);
  }
  if (!pack.supported) {
    throw new Error(
      `lemo: style "${slug}" cannot render offline (${pack.unsupportedReason ?? "unsupported"})`,
    );
  }
  return pack;
}

/** Pick a style pack for a medium, deterministically. Prefers a style not
 *  yet used in this video (keeps variety up to K), but never exceeds K
 *  distinct styles total. */
function styleForMedium(
  medium: string,
  index: number,
  usedStyles: Set<string>,
  k: number,
): LemoPack | null {
  const usable = LEMO_PACKS.filter((p) => p.supported && p.medium === medium);
  if (usable.length === 0) return null;

  // If we've hit K distinct styles, only reuse styles already in use.
  const candidates = usedStyles.size >= k
    ? usable.filter((p) => usedStyles.has(p.slug))
    : usable;

  const pool = candidates.length > 0 ? candidates : usable;
  // Deterministic pick: cycle through the pool by index.
  return pool[index % pool.length] ?? null;
}

/** Merge adjacent segments shorter than the minimum into their neighbour. */
function enforceMinSegment(segments: LemoSegment[], minSec: number): LemoSegment[] {
  if (segments.length <= 1) return segments;
  const out: LemoSegment[] = [...segments];
  let i = 0;
  while (i < out.length) {
    const cur = out[i];
    if (cur.to - cur.from < minSec && out.length > 1) {
      if (i === 0) {
        // Merge into next.
        out[i + 1] = { ...out[i + 1], from: cur.from };
        out.splice(i, 1);
      } else {
        // Merge into previous.
        out[i - 1] = { ...out[i - 1], to: cur.to, content: cur.content };
        out.splice(i, 1);
        i--;
      }
    } else {
      i++;
    }
  }
  return out;
}

/** Route beats to media + styles. */
export function routeBeats(spec: ShotSpec): RoutePlan {
  const duration = spec.story?.beats?.reduce((m, b) => Math.max(m, b.to ?? 0), 0) ?? 0;
  const width = Math.round(spec.width ?? 1080);
  const height = Math.round(spec.height ?? 1920);
  const k = maxStylesFor(duration);
  const forced = forcedPack(spec);
  // Explicit choices from the storyboard. Empty in forced mode: forced wins.
  // Overrides are not capped by K — K limits automatic variety, not a person.
  const overrides = resolvePlanOverrides(spec);
  const allowData = hasLemoData(spec) || spec.settings?.lemoSampleContent === true;
  const problem = dataProblem(spec, forced, overrides);
  if (problem) throw new Error(problem);

  const beats: TimedBeat[] = (spec.story?.beats ?? [])
    .map((b) => ({
      id: b.id,
      from: Number(b.from ?? 0),
      to: Number(b.to ?? 0),
      say: b.say,
      see: b.see,
      pace: b.pace,
    }))
    .filter((b) => b.to > b.from)
    .sort((a, b) => a.from - b.from);

  const decisions: RouteDecision[] = [];
  const segments: LemoSegment[] = [];
  const usedStyles = new Set<string>();

  if (beats.length === 0) {
    // No beats: one segment for the whole video, house style (or the forced one).
    const pack = forced ?? styleForMedium("type-only", 0, usedStyles, k);
    if (!pack) throw new Error("lemo: no usable style packs available");
    usedStyles.add(pack.slug);
    decisions.push({
      beatId: "whole-video",
      medium: pack.medium,
      style: pack.slug,
      reason: forced
        ? `forced style "${pack.slug}" -> ${pack.medium} (whole video)`
        : "no story beats - single house segment",
    });
    const to = duration > 0 ? duration : 10;
    segments.push({
      from: 0,
      to,
      medium: pack.medium,
      style: pack.slug,
      content:
        dataContentFor(pack.medium, spec.data, undefined, spec.title) ??
        demoContentFor(pack.medium, width, height, 0, to, undefined, spec.title),
    });
    return { segments, decisions, styleCount: usedStyles.size };
  }

  let prevTo = 0;
  let styleIndex = 0;

  for (const beat of beats) {
    const from = beat.from > prevTo ? prevTo : beat.from;
    const to = beat.to;

    const override = overrides.get(beat.id);
    const medium = forced ? forced.medium : (override?.medium ?? mediumForBeat(beat, allowData));
    const pack = forced ?? (override ? findPack(override.style) : styleForMedium(medium, styleIndex, usedStyles, k));
    if (!pack) throw new Error(`lemo: no usable style for medium "${medium}"`);
    usedStyles.add(pack.slug);
    // Advance the auto picker even on an overridden beat, so one override
    // cannot shift the automatic choices of later beats.
    if (!forced) styleIndex++;

    const reason = forced
      ? `forced style "${pack.slug}" -> ${medium} (beat "${beat.say ?? beat.id}")`
      : override
        ? `chosen for beat "${beat.say ?? beat.id}" -> ${medium} + ${pack.slug}`
        : `beat "${beat.say ?? beat.id}" -> ${medium} + ${pack.slug} (pace ${beat.pace ?? "normal"})`;
    decisions.push({ beatId: beat.id, medium, style: pack.slug, reason });

    segments.push({
      from,
      to,
      medium,
      style: pack.slug,
      content:
        dataContentFor(medium, spec.data, beat, spec.title) ??
        demoContentFor(medium, width, height, from, to, beat, spec.title),
    });

    prevTo = to;
  }

  // Extend the last segment to the video end.
  if (segments.length > 0 && duration > 0) {
    segments[segments.length - 1].to = duration;
  }

  // Enforce segment minimum 1.2 s.
  const merged = enforceMinSegment(segments, 1.2);

  return { segments: merged, decisions, styleCount: usedStyles.size };
}

/** Break a sentence into short lines so a canvas renderer can set it without measuring. */
function linesOf(text: string, max = 26): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const word of words) {
    if (!cur) cur = word;
    else if (`${cur} ${word}`.length <= max) cur += ` ${word}`;
    else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 4);
}

/** Build medium-specific demo content for a segment. */
export function demoContentFor(
  medium: string,
  w: number,
  h: number,
  from: number,
  to: number,
  beat?: { say?: string; see?: string },
  title?: string,
): unknown {
  const m = medium || "type-only";
  const label = `segment ${from.toFixed(1)}-${to.toFixed(1)}s`;
  const say = (beat?.say ?? title ?? label).trim();
  const see = (beat?.see ?? "").trim();
  switch (m) {
    case "type-only": {
      const lines = linesOf(say, 24);
      return {
        blocks: [
          ...lines.map((text, i) => ({
            text,
            x: w * 0.1,
            y: h * 0.32 + i * 72,
            size: 56,
            align: "left",
          })),
          {
            text: see ? linesOf(see, 34)[0] : label,
            x: w * 0.1,
            y: h * 0.32 + lines.length * 72 + 48,
            size: 24,
            align: "left",
          },
        ],
      };
    }
    case "chart":
      return {
        type: "line",
        title: linesOf(say, 22)[0] ?? label,
        points: [
          { x: 0, y: 0, value: 10 },
          { x: 1, y: 0, value: 18 },
          { x: 2, y: 0, value: 14 },
          { x: 3, y: 0, value: 26 },
          { x: 4, y: 0, value: 32 },
        ],
      };
    case "diagram":
      return {
        title: linesOf(say, 22)[0] ?? label,
        nodes: [
          { id: "a", x: 0.2, y: 0.3, label: "Source" },
          { id: "b", x: 0.5, y: 0.3, label: "Process" },
          { id: "c", x: 0.8, y: 0.3, label: "Sink" },
        ],
        edges: [
          { from: "a", to: "b" },
          { from: "b", to: "c" },
        ],
      };
    case "document":
      return {
        title: linesOf(say, 22)[0] ?? label,
        items: [
          {
            title: "Observation",
            body: see || say,
            x: 0.1,
            y: 0.3,
            w: 0.35,
            h: 0.25,
          },
        ],
      };
    case "film-stock": {
      const sayLines = linesOf(say, 22);
      const seeLines = linesOf(see || label, 30);
      return {
        title: sayLines[0] ?? label,
        subtitle: sayLines[1] ?? seeLines[0],
        strap: (seeLines[0] ?? label).toUpperCase(),
        seed: Math.round(from * 100) + 17,
      };
    }
    case "painting": {
      const sayLines = linesOf(say, 26);
      return {
        title: sayLines[0] ?? label,
        line: sayLines[1] ?? (see ? linesOf(see, 46)[0] : undefined),
        seed: Math.round(from * 100) + 31,
      };
    }
    case "3d-object": {
      const sayLines = linesOf(say, 24);
      return {
        title: sayLines[0] ?? label,
        label: see ? linesOf(see, 34)[0] : label,
        blocks: [
          { x: -0.5, y: -0.45, z: 0.5, w: 0.5, h: 0.3, d: 0.5, tone: 0 },
          { x: 0, y: -0.25, z: 0, w: 0.5, h: 0.7, d: 0.5, tone: 1 },
          { x: 0.5, y: -0.05, z: -0.5, w: 0.5, h: 1.1, d: 0.5, tone: 2 },
        ],
        seed: Math.round(from * 100) + 43,
      };
    }
    case "print": {
      const sayLines = linesOf(say, 24);
      const fig = say.match(/(\d[\d,.]*)\s*(m|metres|meters|km)\b/i);
      const figure = fig ? `${fig[1]} ${/^km/i.test(fig[2] ?? "") ? "km" : "m"}` : undefined;
      return {
        title: sayLines[0] ?? label,
        line: sayLines[1] ?? (see ? linesOf(see, 44)[0] : undefined),
        figure,
        seed: Math.round(from * 100) + 59,
      };
    }
    case "sketch": {
      const sayLines = linesOf(say, 26);
      return {
        title: sayLines[0] ?? label,
        line: sayLines[1],
        note: see ? linesOf(see, 24)[0] : undefined,
        seed: Math.round(from * 100) + 67,
      };
    }
    case "light-abstract": {
      const sayLines = linesOf(say, 30);
      return {
        title: sayLines[0] ?? label,
        line: see ? linesOf(see, 42)[0] : sayLines[1],
        seed: Math.round(from * 100) + 71,
      };
    }
    default:
      return null;
  }
}
