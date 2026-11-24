/**
 * A deterministic check on the voice of a narration script.
 *
 * The writer is asked for a person talking to a friend. Left alone it drifts
 * into "telegram" narration: three-word declarations, a slogan per beat,
 * every line opened the same way. This file names those shapes so the
 * pipeline can catch them without asking a model.
 *
 * Pure: no I/O, no model calls, no clock. A clean script returns [].
 */

export type VoiceRule =
  | "TELEGRAM"
  | "PARALLEL_OPENERS"
  | "ABSOLUTE_REPEAT"
  | "AI_PHRASE"
  | "UNIFORM_LENGTH"
  | "DANGLING_PRONOUN"
  | "NO_CAUSE";

export interface VoiceLine {
  id: string;
  text: string;
}

export interface VoiceFinding {
  rule: VoiceRule;
  beat?: string;
  detail: string;
}

export interface VoiceSettings {
  targetDuration?: number;
  format?: "9:16" | "16:9" | "1:1";
}

const ABSOLUTES = new Set([
  "never",
  "always",
  "nothing",
  "nobody",
  "everyone",
  "everywhere",
  "forever",
  "none",
  "all",
]);

const AI_PHRASES = [
  "not just",
  "isn't about",
  "is not about",
  "imagine ",
  "picture this",
  "in a world where",
  "here's the thing",
  "the truth is",
  "little did",
  "everything changed",
  "nothing will ever be the same",
  "game changer",
  "delve",
  "tapestry",
  "testament to",
  "unleash",
  "elevate",
  "embark",
];

/** Openers too common to mean anything when they repeat. */
const FIRST_WORD_IGNORE = new Set(["the", "a", "an", "and", "but"]);

const PRONOUN_OPENERS = new Set(["it", "they", "this", "that", "these", "those"]);

/** FANBOYS and the common subordinators: a line with one of these is joined, not a slogan. */
const CONJUNCTIONS = new Set([
  "for",
  "and",
  "nor",
  "but",
  "or",
  "yet",
  "so",
  "because",
  "although",
  "though",
  "while",
  "if",
  "when",
  "since",
  "unless",
  "until",
]);

const CAUSAL_WORDS = ["because", "so", "until", "unless", "if", "then", "after", "before", "while"];
const CAUSAL_PHRASES = ["which means", "that means", "as a result"];
const COMPARISON_WORDS = [
  "taller",
  "deeper",
  "heavier",
  "faster",
  "bigger",
  "smaller",
  "twice",
  "half",
];

/** Split on whitespace; strip punctuation from the edges of a token. */
function words(text: string): string[] {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter(Boolean);
}

function wordCount(text: string): number {
  return words(text).length;
}

function firstWord(text: string): string {
  const ws = words(text);
  return (ws[0] ?? "").toLowerCase();
}

function hasConjunctive(text: string): boolean {
  if (text.includes(",")) return true;
  return words(text).some((w) => CONJUNCTIONS.has(w.toLowerCase()));
}

function hasCauseOrSpecific(text: string): boolean {
  const lower = text.toLowerCase();
  if (/\d/.test(lower)) return true;
  for (const phrase of CAUSAL_PHRASES) if (lower.includes(phrase)) return true;
  if (CAUSAL_WORDS.some((w) => new RegExp(`\\b${w}\\b`).test(lower))) return true;
  if (COMPARISON_WORDS.some((w) => new RegExp(`\\b${w}\\b`).test(lower))) return true;
  if (/\b(more|less)\s+than\b/.test(lower)) return true;
  return false;
}

function populationSd(values: number[]): number {
  if (values.length === 0) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

/** Lines that read like a person wrote them: [] when clean. Never throws. */
export function voiceFindings(lines: VoiceLine[], settings?: VoiceSettings): VoiceFinding[] {
  try {
    if (!Array.isArray(lines) || lines.length === 0) return [];

    const duration = settings?.targetDuration ?? 30;
    const counts = lines.map((l) => wordCount(l.text));
    const total = counts.reduce((a, b) => a + b, 0);
    const mean = lines.length > 0 ? total / lines.length : 0;
    const out: VoiceFinding[] = [];

    // --- TELEGRAM: lines too short to be a thought -------------------------
    if (duration >= 12) {
      lines.forEach((line, i) => {
        if (counts[i] < 5) {
          out.push({
            rule: "TELEGRAM",
            beat: line.id,
            detail: `"${line.text.trim()}" is ${counts[i]} word${counts[i] === 1 ? "" : "s"}; a ${duration} s film wants 5 or more per line.`,
          });
        }
      });
      if (mean < 6) {
        out.push({
          rule: "TELEGRAM",
          detail: `Lines average ${mean.toFixed(1)} words; a ${duration} s film wants 6 or more.`,
        });
      }
    } else if (counts.some((n) => n < 3)) {
      lines.forEach((line, i) => {
        if (counts[i] < 3) {
          out.push({
            rule: "TELEGRAM",
            beat: line.id,
            detail: `"${line.text.trim()}" is ${counts[i]} word${counts[i] === 1 ? "" : "s"}; even a short film wants a complete thought.`,
          });
        }
      });
    }

    // --- PARALLEL_OPENERS: the same shape over and over --------------------
    const byFirst = new Map<string, string[]>();
    lines.forEach((line) => {
      const w = firstWord(line.text);
      if (!w || FIRST_WORD_IGNORE.has(w)) return;
      const list = byFirst.get(w) ?? [];
      list.push(line.id);
      byFirst.set(w, list);
    });
    for (const [w, ids] of byFirst) {
      if (ids.length >= 3) {
        out.push({
          rule: "PARALLEL_OPENERS",
          detail: `${ids.length} lines open with "${w}" (${ids.join(", ")}).`,
        });
      }
    }

    let runStart = 0;
    for (let i = 1; i <= lines.length; i++) {
      const same = i < lines.length && counts[i] === counts[runStart];
      if (same) continue;
      const runLength = i - runStart;
      if (runLength >= 3) {
        const run = lines.slice(runStart, i);
        if (!run.some((l) => hasConjunctive(l.text))) {
          out.push({
            rule: "PARALLEL_OPENERS",
            detail: `${runLength} lines in a row are ${counts[runStart]} words with no conjunction or comma (${run.map((l) => l.id).join(", ")}).`,
          });
        }
      }
      runStart = i;
    }

    // --- ABSOLUTE_REPEAT: the same absolute in two lines -------------------
    const absoluteLines = new Map<string, string[]>();
    lines.forEach((line) => {
      const seen = new Set<string>();
      for (const w of words(line.text)) {
        const lower = w.toLowerCase();
        if (!ABSOLUTES.has(lower) || seen.has(lower)) continue;
        seen.add(lower);
        const ids = absoluteLines.get(lower) ?? [];
        ids.push(line.id);
        absoluteLines.set(lower, ids);
      }
    });
    for (const [w, ids] of absoluteLines) {
      if (ids.length > 1) {
        out.push({
          rule: "ABSOLUTE_REPEAT",
          detail: `"${w}" appears in ${ids.length} lines (${ids.join(", ")}).`,
        });
      }
    }

    // --- AI_PHRASE: the model's own tell -----------------------------------
    lines.forEach((line) => {
      const lower = line.text.toLowerCase();
      const hit = AI_PHRASES.find((p) => lower.includes(p));
      if (hit) {
        out.push({
          rule: "AI_PHRASE",
          beat: line.id,
          detail: `Uses the phrase "${hit.trim()}".`,
        });
      }
    });

    // --- UNIFORM_LENGTH: every line the same size --------------------------
    if (lines.length >= 5) {
      const sd = populationSd(counts);
      if (sd < 1.2) {
        out.push({
          rule: "UNIFORM_LENGTH",
          detail: `Word counts vary by only ${sd.toFixed(2)} (needs 1.20 or more).`,
        });
      }
    }

    // --- DANGLING_PRONOUN: "It. It. It." -----------------------------------
    let pronounRun: Array<{ id: string; word: string }> = [];
    const flushPronouns = () => {
      if (pronounRun.length >= 2) {
        out.push({
          rule: "DANGLING_PRONOUN",
          detail: `${pronounRun.length} lines in a row start with "${pronounRun[0].word}" (${pronounRun.map((r) => r.id).join(", ")}).`,
        });
      }
      pronounRun = [];
    };
    lines.forEach((line) => {
      const w = firstWord(line.text);
      if (PRONOUN_OPENERS.has(w)) pronounRun.push({ id: line.id, word: w });
      else flushPronouns();
    });
    flushPronouns();

    // --- NO_CAUSE: a list, not an argument --------------------------------
    if (lines.length >= 4) {
      const grounded = lines.filter((l) => hasCauseOrSpecific(l.text)).length;
      if (grounded * 2 < lines.length) {
        out.push({
          rule: "NO_CAUSE",
          detail: `Only ${grounded} of ${lines.length} lines carry a cause, a number or a concrete comparison.`,
        });
      }
    }

    return out;
  } catch {
    return [];
  }
}
