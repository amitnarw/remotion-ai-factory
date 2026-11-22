/**
 * src/methods/lemo/data-content.ts — the data spine for method C.
 *
 * A lemo film's words come from the spec's captions and beats; its numbers must
 * come from the same `spec.data` the other methods read. Before this module,
 * the chart/diagram/document mediums drew hard-coded demo numbers (10, 18, 14,
 * 26, 32 / "Source → Process → Sink"), so a depth pilot could show invented
 * figures under a caption about a real one. That is exactly the honesty rule
 * the spec sets: no number appears on screen unless it is in spec.data.
 *
 * This module is pure: it turns a DataBlock into the medium-specific content
 * objects the renderers already consume. It owns no drawing, no three.js, no
 * browser, and imports nothing from another method. When a spec has no data
 * block the router keeps using its demo content, so the 96-style sheet, the
 * loops and every existing gate render byte-for-byte as before.
 */
import type { ShotSpec } from "../../generator/spec.schema";

type DataBlock = NonNullable<ShotSpec["data"]>;
type DataItem = DataBlock["items"][number];

/** Format a cited number the way the captions print it: 10,935 m. */
export function formatDatum(item: DataItem, unit?: string): string {
  const u = unit ?? "";
  return `${item.value.toLocaleString("en-US")}${u ? ` ${u}` : ""}`;
}

/** Compact label for a point/node: the figure first, then the short name. */
function labelFor(item: DataItem, unit?: string): string {
  const n = formatDatum(item, unit);
  return item.label ? `${n} · ${item.label}` : n;
}

/**
 * Content for one data-bearing medium, derived only from the spec's data.
 * Returns null when the medium does not carry data, so the router can fall
 * back to its demo content for the other seven mediums.
 */
export function dataContentFor(
  medium: string,
  block: DataBlock | undefined,
  beat?: { say?: string; see?: string },
  title?: string,
): unknown | null {
  if (!block || !block.items.length) return null;
  const unit = block.unit;
  const heading = block.title ?? title ?? beat?.say ?? "Data";

  if (medium === "chart") {
    return {
      type: block.kind === "bars" ? "bar" : "line",
      title: heading,
      // One point per cited item, in the spec's own order. The renderer plots
      // `value` and prints `label`, so both the bar height and its caption
      // trace back to spec.data.items[i].value.
      points: block.items.map((item, i) => ({
        x: i,
        y: 0,
        value: item.value,
        label: labelFor(item, unit),
      })),
    };
  }

  if (medium === "diagram") {
    // A chain of the cited items. Each node label carries its real number;
    // the topology traits in the renderer decide the actual layout.
    const nodes = block.items.map((item, i) => ({
      id: `d${i}`,
      x: 0.12 + (0.76 * i) / Math.max(1, block.items.length - 1),
      y: 0.5,
      label: labelFor(item, unit),
    }));
    const edges = nodes.slice(1).map((node, i) => ({ from: nodes[i]!.id, to: node.id }));
    return { title: heading, nodes, edges };
  }

  if (medium === "document") {
    // One panel per cited item (the renderer lays out 1/2/3/4 panels by pack).
    // Body carries the number and the note; note is the citation the spec gave.
    const items = block.items.slice(0, 4).map((item) => ({
      title: item.label,
      body: `${formatDatum(item, unit)}${item.note ? ` — ${item.note}` : ""}`,
      x: 0.1,
      y: 0.3,
      w: 0.35,
      h: 0.25,
    }));
    return { title: heading, items };
  }

  return null;
}

/** The cited source line, for a closing card. Never a pack field. */
export function sourceOf(block: DataBlock | undefined): string | undefined {
  return block?.source;
}
