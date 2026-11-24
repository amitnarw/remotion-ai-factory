/**
 * Does every spoken line stay captioned while it plays?
 *
 * A script line is voiced as one file but written as several caption chunks
 * ("Your clothes would catch" / "fire before you land."), because the caption
 * style breaks long lines for readability. The check therefore has to walk the
 * chunks in order: the viewer must never watch a line of speech whose caption
 * has already gone. Requiring one chunk to span the whole line - what the three
 * gate scripts used to do - quietly failed any line long enough to be split.
 *
 * A gap larger than `GAP` seconds between chunks, a line that starts before its
 * first chunk, or a line that ends after its last chunk all still fail, so the
 * check is as tight as it was and no tighter on the thresholds.
 */
const GAP = 0.02;
const TOUCH = 0.01;

export interface VoiceFile {
  id: string;
  at: number;
  dur?: number;
}

export interface CaptionWindow {
  from: number;
  to: number;
}

export function checkVoiceWindows(
  voiceFiles: VoiceFile[],
  captions: CaptionWindow[] = [],
  seconds: number,
  fps: number,
): { ok: boolean; rows: string[] } {
  const chunks = [...captions].sort((a, b) => a.from - b.from);
  const rows: string[] = [];
  let ok = voiceFiles.length > 0;
  for (const vf of voiceFiles) {
    if (vf.id === "hook") continue;
    const end = vf.at + (vf.dur ?? 0);
    let cursor = vf.at;
    let first: CaptionWindow | undefined;
    let last: CaptionWindow | undefined;
    for (const c of chunks) {
      if (c.to <= cursor + TOUCH) continue;
      if (c.from > cursor + GAP) break;
      first ??= c;
      last = c;
      cursor = Math.max(cursor, c.to);
      if (cursor + TOUCH >= end) break;
    }
    const covered = cursor + TOUCH >= end && !!first;
    const inFilm = end <= seconds + 1 / fps;
    if (!covered || !inFilm) ok = false;
    const span = first && last ? `${first.from.toFixed(2)}..${last.to.toFixed(2)}` : "none";
    rows.push(`${vf.id} ${vf.at.toFixed(2)}+${(vf.dur ?? 0).toFixed(2)} cap ${span}${covered ? "" : " GAP"}`);
  }
  return { ok, rows };
}
