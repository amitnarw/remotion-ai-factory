/**
 * bars-plan.ts — the pure timeline for method B's `bars` data film.
 *
 * Mirrors depth-plan.ts in shape but is a separate implementation: method B
 * owns both recipes. A bars film's numbers need not be ordered or descending
 * (the spec only requires them positive), so each bar keeps the spec's order.
 * The plan decides when a bar rises and when the counter above it lands on its
 * cited value; the 3D stage reads the same plan, so the picture and the number
 * can never drift apart.
 */
export interface BarsItem {
  label: string;
  value: number;
  unit?: string;
  note?: string;
  art?: string;
}

export interface BarsBlock {
  kind: string;
  title?: string;
  unit?: string;
  source?: string;
  items: BarsItem[];
}

export interface BarStop {
  item: BarsItem;
  /** Seconds the bar is fully grown. */
  at: number;
  /** The bar's window: it starts rising at `from`, holds to `to`. */
  from: number;
  to: number;
  /** Height in world units (0..1), scaled from the largest cited value. */
  height: number;
  /** Formatted cited value, e.g. "10,935 m". */
  display: string;
}

export interface BarsPlan {
  stops: BarStop[];
  hookEnd: number;
  closeAt: number;
  duration: number;
  max: number;
}

const HOOK = 3;
const CLOSE = 3;
/** Where in its window a bar finishes growing. */
const ARRIVE = 0.55;

function format(item: BarsItem, unit?: string): string {
  const u = unit ?? "";
  return `${item.value.toLocaleString("en-US")}${u ? ` ${u}` : ""}`;
}

/** Build the bar timeline from a spec data block and the film's duration. */
export function barsPlan(block: BarsBlock, duration: number): BarsPlan {
  const items = block.items;
  const hookEnd = Math.min(HOOK, duration * 0.12);
  const closeAt = Math.max(hookEnd + 1, duration - CLOSE);
  const per = (closeAt - hookEnd) / Math.max(1, items.length);
  const max = items.reduce((m, it) => Math.max(m, it.value), 0) || 1;
  const stops = items.map((item, i) => {
    const from = hookEnd + i * per;
    return {
      item,
      from,
      to: from + per,
      at: from + per * ARRIVE,
      height: item.value / max,
      display: format(item, block.unit),
    };
  });
  return { stops, hookEnd, closeAt, duration, max };
}

/** 0..1 growth of bar i at time t: no negative, no overshoot. */
export function barGrowth(t: number, stop: BarStop): number {
  if (t <= stop.from) return 0;
  if (t >= stop.at) return 1;
  return (t - stop.from) / Math.max(1e-6, stop.at - stop.from);
}

/** True once the close card should be up. */
export function isClose(t: number, plan: BarsPlan): boolean {
  return t >= plan.closeAt;
}
