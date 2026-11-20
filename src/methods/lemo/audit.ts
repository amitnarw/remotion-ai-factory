/**
 * src/methods/lemo/audit.ts — validate the ingested lemo packs.
 *
 * Phase 4: every pack must have a slug, num, name, category, medium,
 * positive frameSec/dur, and the 3 image-generator styles must be
 * marked unsupported with a reason.
 */
import { LEMO_PACKS, LEMO_UNSUPPORTED, LEMO_USABLE, findPack, validatePacks } from "./packs";

export { LEMO_PACKS, LEMO_UNSUPPORTED, LEMO_USABLE, findPack, validatePacks };

export interface AuditReport {
  ok: boolean;
  total: number;
  usable: number;
  unsupported: number;
  unsupportedSlugs: string[];
  problems: string[];
}

/** Run the full pack audit and return a report. */
export function auditPacks(): AuditReport {
  const { ok, problems } = validatePacks();
  return {
    ok,
    total: LEMO_PACKS.length,
    usable: LEMO_USABLE.length,
    unsupported: LEMO_UNSUPPORTED.length,
    unsupportedSlugs: LEMO_UNSUPPORTED.map((p) => p.slug),
    problems,
  };
}
