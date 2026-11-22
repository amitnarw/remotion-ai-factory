/**
 * The storyboard's write path: validate a PUT body, apply it to a saved spec,
 * check the result with the real spec schema and the router, and only then
 * replace the file atomically.
 *
 * Why this is separate from the route: the route is a thin HTTP wrapper, and
 * this file is what the tests drive. Every rejected body returns before the
 * first write, so a bad request leaves output/<run>/spec.json byte-identical.
 * The accepted file is the same output/<run>/spec.json the normal renderer
 * reads — there is no second render path.
 */
import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import {
  ShotSpecSchema,
  type LemoPlanOverride,
  type ShotSpec,
} from "../../generator/spec.schema";
import { routeBeats } from "./router";

export type LemoPlanPutResult =
  | { ok: true; spec: ShotSpec }
  | { ok: false; status: number; error: string };

const MAX_OVERRIDES = 32;

/**
 * Body shape only. Beat/style existence is checked later by routeBeats, which
 * owns the catalogue rules (and names only the slug in its errors).
 */
function parseOverrides(
  value: unknown,
): { ok: true; overrides: LemoPlanOverride[] } | { ok: false; error: string } {
  if (!Array.isArray(value)) {
    return { ok: false, error: "send { overrides: [] }" };
  }
  if (value.length > MAX_OVERRIDES) {
    return { ok: false, error: `at most ${MAX_OVERRIDES} scene overrides` };
  }
  const overrides: LemoPlanOverride[] = [];
  for (const [i, raw] of value.entries()) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { ok: false, error: `override ${i + 1} is not an object` };
    }
    const row = raw as Record<string, unknown>;
    if (typeof row.beatId !== "string") {
      return { ok: false, error: `override ${i + 1} has no text beatId` };
    }
    const beatId = row.beatId.trim();
    if (!beatId) {
      return { ok: false, error: `override ${i + 1} has no beatId` };
    }
    if (row.medium !== undefined && typeof row.medium !== "string") {
      return { ok: false, error: `override for beat "${beatId}" has a non-text medium` };
    }
    if (row.style !== undefined && typeof row.style !== "string") {
      return { ok: false, error: `override for beat "${beatId}" has a non-text style` };
    }
    const medium = typeof row.medium === "string" ? row.medium.trim() : "";
    const style = typeof row.style === "string" ? row.style.trim() : "";
    overrides.push({
      beatId,
      ...(medium ? { medium } : {}),
      ...(style ? { style } : {}),
    });
  }
  return { ok: true, overrides };
}

/**
 * Apply `{ overrides: [...] }` to the spec at `file`. Nothing is written until
 * the body, the schema, and the router all accept the next spec.
 */
export function putLemoPlan(file: string, body: unknown): LemoPlanPutResult {
  const payload =
    body && typeof body === "object" && !Array.isArray(body)
      ? (body as { overrides?: unknown })
      : {};
  const parsed = parseOverrides(payload.overrides);
  if (!parsed.ok) return { ok: false, status: 400, error: parsed.error };

  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return { ok: false, status: 404, error: "no saved plan at that id" };
  }
  let existing: ShotSpec;
  try {
    existing = JSON.parse(text) as ShotSpec;
  } catch {
    return { ok: false, status: 500, error: "the saved plan is not readable" };
  }
  if (existing.settings?.method !== "lemo") {
    return { ok: false, status: 400, error: "that plan does not use the lemo method" };
  }

  const settings = { ...(existing.settings ?? {}) };
  if (parsed.overrides.length > 0) settings.lemoPlan = parsed.overrides;
  else delete settings.lemoPlan;
  const candidate = { ...existing, settings } as ShotSpec;

  // Re-parse through the same schema the renderer trusts. Unknown keys in the
  // original file are kept (we write the candidate, not the parsed copy).
  const checked = ShotSpecSchema.safeParse(candidate);
  if (!checked.success) {
    const issue = checked.error.issues[0];
    const where = issue?.path.length ? ` (${issue.path.join(".")})` : "";
    return {
      ok: false,
      status: 400,
      error: `lemo: the edited plan would be invalid${where}: ${issue?.message ?? "schema error"}`,
    };
  }
  // And the router decides whether every chosen beat/style is real and usable.
  try {
    routeBeats(checked.data);
  } catch (e) {
    return {
      ok: false,
      status: 400,
      error: e instanceof Error ? e.message : String(e),
    };
  }

  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  try {
    writeFileSync(tmp, JSON.stringify(candidate, null, 2));
    renameSync(tmp, file);
  } catch {
    try {
      rmSync(tmp, { force: true });
    } catch {
      /* ignore cleanup failure */
    }
    return { ok: false, status: 500, error: "could not save the plan" };
  }
  return { ok: true, spec: candidate };
}
