/**
 * src/methods/lemo/catalog.ts — the browsable face of the lemo library.
 *
 * The 96 usable packs, grouped by their ten mediums, with display-safe fields
 * only. Nothing here adds pack data: every field is derived from LEMO_PACKS.
 *
 * LEGAL: only `slug`, English `name`, `category`, `medium` and `supported`
 * may leave this module (doc §12). poster.jpg, demo films, STYLE.md and
 * DEMO.md text are never read, stored or exposed here.
 *
 * Pure: no fs and no renderer import, so the UI can import it directly.
 */
import type { ShotSpec } from "../../generator/spec.schema";
import { LEMO_PACKS, type LemoPack } from "./packs";

/** The subset of a pack the browse sheet and the plan may show. */
export interface LemoStyleInfo {
  slug: string;
  name: string;
  category: string;
  medium: string;
  supported: boolean;
}

/** One medium's shelf in the browse sheet. */
export interface LemoMediumGroup {
  medium: string;
  /** English label for the shelf (ours, not the library's copy). */
  label: string;
  styles: LemoStyleInfo[];
}

export interface LemoCatalog {
  /** All usable styles, in shelf order then library number. */
  styles: LemoStyleInfo[];
  groups: LemoMediumGroup[];
  counts: {
    styles: number;
    mediums: number;
    byMedium: Record<string, number>;
  };
}

/**
 * The ten mediums in the order the sheet reads them: words first, then the
 * evidence-shaped mediums, then the pictorial ones. This is a display order;
 * the router's cue order is separate and unchanged.
 */
export const LEMO_MEDIUMS = [
  "type-only",
  "chart",
  "diagram",
  "document",
  "film-stock",
  "painting",
  "3d-object",
  "print",
  "sketch",
  "light-abstract",
] as const;

export type LemoMedium = (typeof LEMO_MEDIUMS)[number];

const MEDIUM_LABELS: Record<string, string> = {
  "type-only": "Type & Words",
  chart: "Charts & Data",
  diagram: "Diagrams",
  document: "Documents & Screens",
  "film-stock": "Film & Footage",
  painting: "Painting & Illustration",
  "3d-object": "3D & Objects",
  print: "Print & Ink",
  sketch: "Sketch & Board",
  "light-abstract": "Light & Lines",
};

/** English shelf label for a medium id (the id itself when unknown). */
export function mediumLabel(medium: string): string {
  return MEDIUM_LABELS[medium] ?? medium;
}

/** Display-safe shape of one pack. */
function infoOf(pack: LemoPack): LemoStyleInfo {
  return {
    slug: pack.slug,
    name: pack.name,
    category: pack.category,
    medium: pack.medium,
    supported: pack.supported,
  };
}

function buildCatalog(): LemoCatalog {
  const usable = LEMO_PACKS.filter((p) => p.supported);
  const rank = new Map(LEMO_MEDIUMS.map((m, i) => [m, i]));
  // A medium a pack names but LEMO_MEDIUMS does not list still gets a shelf
  // (at the end), so a new medium can never silently vanish from the sheet.
  const order = (m: string) => rank.get(m as LemoMedium) ?? LEMO_MEDIUMS.length;
  const sorted = [...usable].sort(
    (a, b) => order(a.medium) - order(b.medium) || a.num - b.num,
  );

  const groups: LemoMediumGroup[] = [];
  const byMedium: Record<string, number> = {};
  for (const pack of sorted) {
    let group = groups.find((g) => g.medium === pack.medium);
    if (!group) {
      group = { medium: pack.medium, label: mediumLabel(pack.medium), styles: [] };
      groups.push(group);
    }
    group.styles.push(infoOf(pack));
    byMedium[pack.medium] = (byMedium[pack.medium] ?? 0) + 1;
  }

  return {
    styles: sorted.map(infoOf),
    groups,
    counts: { styles: sorted.length, mediums: groups.length, byMedium },
  };
}

/** The catalogue, built once from LEMO_PACKS. */
export const LEMO_CATALOG: LemoCatalog = buildCatalog();

/** A usable style by slug, or undefined (unsupported packs are not browsable). */
export function findStyle(slug: string): LemoStyleInfo | undefined {
  return LEMO_CATALOG.styles.find((s) => s.slug === slug);
}

/** Usable styles of one medium, in library-number order. */
export function stylesForMedium(medium: string): LemoStyleInfo[] {
  return LEMO_CATALOG.groups.find((g) => g.medium === medium)?.styles ?? [];
}

/** True when the slug is a usable pack (the same test the router applies). */
export function isUsableStyle(slug: string): boolean {
  return findStyle(slug) !== undefined;
}

/** Ids are lower-case slugs: the only shape a filesystem path may contain. */
export const STYLE_ID_RE = /^[a-z0-9-]+$/;

export type StyleParam =
  | { ok: true; style: LemoStyleInfo }
  /** 400: not a possible id (dots, slashes, spaces). 404: well-formed but unknown. */
  | { ok: false; status: 400 | 404; error: string };

/**
 * Validate a `:slug` path segment before it is used for a lookup or a path.
 * The error names the id only — never a pack's display text.
 */
export interface ResolvedPlanOverride {
  beatId: string;
  medium: string;
  style: string;
  /** English display name, from the catalogue. */
  name: string;
}

/**
 * Validate and resolve `settings.lemoPlan` into the style each beat must use.
 *
 * Why here: both the router (which draws) and the plan (which shows) need the
 * same answer, and neither may own the other. Catalogue data is the only input,
 * so this can live beside the lookup it depends on.
 *
 * Rules, in order:
 *   - forced mode wins: the whole video is one style, so overrides are ignored;
 *   - a beatId must be one of the story's beats;
 *   - a style must be usable (never one of the image-generator packs);
 *   - a medium, when given with a style, must be that style's medium;
 *   - a medium alone picks that medium's first usable style.
 * Errors name the beat and the slug/medium only — never pack copy.
 */
export function resolvePlanOverrides(spec: ShotSpec): Map<string, ResolvedPlanOverride> {
  const out = new Map<string, ResolvedPlanOverride>();
  // "forced" means every beat uses settings.lemoStyle; per-beat choices lose.
  if (spec.settings?.lemoStyleMode === "forced") return out;

  const rows = spec.settings?.lemoPlan ?? [];
  if (rows.length === 0) return out;

  const beatIds = new Set((spec.story?.beats ?? []).map((b) => b.id));
  for (const row of rows) {
    const beatId = row.beatId;
    if (!beatIds.has(beatId)) {
      throw new Error(`lemo: lemoPlan names beat "${beatId}", which is not in this story`);
    }
    if (out.has(beatId)) {
      throw new Error(`lemo: lemoPlan lists beat "${beatId}" more than once`);
    }

    const style = row.style?.trim();
    const medium = row.medium?.trim();
    if (!style && !medium) {
      throw new Error(`lemo: lemoPlan for beat "${beatId}" names neither a medium nor a style`);
    }

    if (style) {
      const info = findStyle(style);
      if (!info) {
        throw new Error(`lemo: lemoPlan for beat "${beatId}" names unknown or unavailable style "${style}"`);
      }
      if (medium && medium !== info.medium) {
        throw new Error(
          `lemo: lemoPlan for beat "${beatId}": style "${style}" belongs to medium "${info.medium}", not "${medium}"`,
        );
      }
      out.set(beatId, { beatId, medium: info.medium, style: info.slug, name: info.name });
      continue;
    }

    const usable = stylesForMedium(medium!);
    if (usable.length === 0) {
      throw new Error(`lemo: lemoPlan for beat "${beatId}" names unknown medium "${medium}"`);
    }
    out.set(beatId, { beatId, medium: medium!, style: usable[0]!.slug, name: usable[0]!.name });
  }
  return out;
}

export function resolveStyleParam(raw: string): StyleParam {
  if (!STYLE_ID_RE.test(raw)) {
    return { ok: false, status: 400, error: `invalid style id "${raw.slice(0, 80)}"` };
  }
  const style = findStyle(raw);
  if (!style) {
    return { ok: false, status: 404, error: `unknown or unavailable style "${raw}"` };
  }
  return { ok: true, style };
}
