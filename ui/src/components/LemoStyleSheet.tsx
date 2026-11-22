/**
 * The lemo style sheet: the 96 usable styles, shelved by medium, with one
 * compact detail panel (a right-hand column on wide screens, a sticky strip on
 * narrow ones). The shelves are the hero: comparing styles is the job.
 *
 * Only the selected style is previewed, and only when the catalogue says its
 * picture exists. A style without a rendered still gets a deliberate,
 * medium-tinted placeholder tile — never a broken-image glyph or a 404.
 *
 * Two homes:
 *   - the "Styles" screen (?tab=styles), where tiles preview only;
 *   - the format step's forced-style picker, where tiles select a slug.
 *
 * Display-safe fields only: the catalogue's slug, English name, category and
 * medium. The library's posters, demo films and style notes are never here.
 */
/* This is the browser sheet, not a Remotion composition: native <img>/<video>
   are correct here. */
/* eslint-disable @remotion/warn-native-media-tag */
import { useEffect, useMemo, useState } from "react";
import { Check, Play, Search } from "lucide-react";
import { getLemoStyles, type LemoStyleData, type LemoStyleRow } from "../api";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { Input } from "./ui/input";
import { ErrorBanner, LoadingState } from "./shared";
import { cn } from "../lib/utils";

/** The still and loop URLs a tile may use. Missing means: never request it. */
function previewOf(style: LemoStyleRow) {
  return { still: style.hasStill ? style.stillUrl : null, loop: style.hasLoop ? style.loopUrl : null };
}

/**
 * One flat colour per medium, so a placeholder still reads as "this is a
 * chart style" before its picture is built. Static class names only.
 */
const MEDIUM_TINT: Record<string, string> = {
  "type-only": "bg-violet-500/15",
  chart: "bg-sky-500/15",
  diagram: "bg-emerald-500/15",
  document: "bg-amber-500/15",
  "film-stock": "bg-rose-500/15",
  painting: "bg-orange-500/15",
  "3d-object": "bg-cyan-500/15",
  print: "bg-fuchsia-500/15",
  sketch: "bg-lime-500/15",
  "light-abstract": "bg-indigo-500/15",
};
function tintOf(medium: string): string {
  return MEDIUM_TINT[medium] ?? "bg-slate-500/15";
}

/**
 * Wide screens get the side panel; narrow ones get the sticky strip. Only one
 * detail is mounted, so the open style has exactly one <video> and one loop
 * request — never a hidden duplicate.
 */
function useWideDetail(): boolean {
  const [wide, setWide] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setWide(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return wide;
}

/**
 * A style's picture, or a deliberate placeholder. No <img>/<video> is ever
 * mounted for an asset the catalogue reports missing.
 */
function StyleArt({ style, label, mini }: { style: LemoStyleRow; label?: boolean; mini?: boolean }) {
  const { still } = previewOf(style);
  if (still) {
    return (
      <img
        src={still}
        alt=""
        loading="lazy"
        decoding="async"
        className="h-full w-full object-cover"
      />
    );
  }
  if (mini) {
    return (
      <span
        className={cn(
          "grid h-full w-full place-items-center p-1 text-center text-[9px] font-semibold uppercase leading-tight tracking-wider text-muted-foreground",
          tintOf(style.medium),
        )}
      >
        No preview
      </span>
    );
  }
  return (
    <span
      className={cn(
        "flex h-full w-full flex-col items-center justify-center gap-1.5 p-2 text-center",
        tintOf(style.medium),
      )}
    >
      <span className="line-clamp-3 text-[11px] font-semibold leading-tight text-foreground/85">
        {style.name}
      </span>
      {label ? (
        <span className="text-[9px] uppercase leading-tight tracking-wider text-muted-foreground">
          Preview not built yet
        </span>
      ) : null}
    </span>
  );
}

function StyleTile({
  style,
  selected,
  open,
  onOpen,
}: {
  style: LemoStyleRow;
  selected: boolean;
  open: boolean;
  onOpen: () => void;
}) {
  const { loop } = previewOf(style);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-pressed={selected}
      aria-label={`${style.name} (${style.slug})${selected ? ", selected" : ""}`}
      className={cn(
        "group flex flex-col overflow-hidden rounded-2xl bg-input/50 text-left transition-all hover:bg-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        (selected || open) && "ring-2 ring-primary",
      )}
    >
      <span className="relative block aspect-[9/16] w-full overflow-hidden bg-black/40">
        <StyleArt style={style} label />
        {loop ? (
          <span className="absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded-full bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">
            <Play className="h-2.5 w-2.5 fill-current" /> 2s
          </span>
        ) : null}
        {selected ? (
          <span className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-primary text-primary-foreground">
            <Check className="h-3.5 w-3.5" />
          </span>
        ) : null}
      </span>
      <span className="min-w-0 px-2 py-2">
        <span className="block truncate text-[13px] font-semibold leading-tight">{style.name}</span>
        <span className="mt-0.5 block truncate font-mono text-[11px] text-muted-foreground">{style.slug}</span>
      </span>
    </button>
  );
}

/** The selected style, kept compact so the shelves stay the main event. */
function StyleDetail({
  style,
  onUse,
  compact,
}: {
  style: LemoStyleRow | null;
  onUse?: (slug: string) => void;
  compact?: boolean;
}) {
  if (!style) {
    return (
      <p className="rounded-2xl bg-card p-4 text-sm text-muted-foreground">
        Pick a tile to see its preview here.
      </p>
    );
  }
  const { still, loop } = previewOf(style);
  const status = loop
    ? "This style's 2 s clip plays here."
    : still
      ? "2 s loop not built yet; showing the rendered still."
      : "Preview not built yet. You can still choose this style.";
  return (
    <div className={cn("rounded-2xl bg-card p-3 shadow-lg shadow-black/10", compact && "p-2.5")}>
      <div className="flex gap-3">
        <span
          className={cn(
            "relative block w-[58px] shrink-0 overflow-hidden rounded-lg bg-black/40",
            compact ? "h-[92px]" : "h-[112px]",
          )}
        >
          {loop ? (
            // One video, only for the open style. key forces a fresh element
            // so switching tiles never plays the previous clip.
            <video
              key={style.slug}
              src={loop}
              poster={still ?? undefined}
              autoPlay
              loop
              muted
              playsInline
              preload="metadata"
              className="h-full w-full object-cover"
            />
          ) : (
            <StyleArt style={style} mini />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-bold leading-tight">{style.name}</div>
          <div className="mt-0.5 truncate font-mono text-xs text-muted-foreground">{style.slug}</div>
          <div className="mt-1.5 flex flex-wrap gap-1">
            <Badge variant="muted">{style.medium}</Badge>
            {loop ? <Badge variant="success">2 s loop</Badge> : <Badge variant="muted">Still only</Badge>}
          </div>
          {!compact ? <p className="mt-2 text-xs leading-snug text-muted-foreground">{status}</p> : null}
        </div>
      </div>
      {onUse ? (
        <Button
          variant="amber"
          size="sm"
          className={cn("w-full", compact ? "mt-2" : "mt-3")}
          onClick={() => onUse(style.slug)}
        >
          <Check className="h-4 w-4" /> Use this style
        </Button>
      ) : null}
      {compact ? (
        <p className="mt-1.5 line-clamp-1 text-[11px] leading-snug text-muted-foreground">{status}</p>
      ) : null}
    </div>
  );
}

export function LemoStyleSheet({
  selected,
  onSelect,
}: {
  /** The chosen slug, when the sheet is a picker. */
  selected?: string;
  /** When set, "Use this style" fills the picker. */
  onSelect?: (slug: string) => void;
}) {
  const [sheet, setSheet] = useState<LemoStyleData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [medium, setMedium] = useState("all");
  const [open, setOpen] = useState<string | null>(null);
  const wide = useWideDetail();

  useEffect(() => {
    let alive = true;
    getLemoStyles()
      .then((s) => {
        if (!alive) return;
        setSheet(s);
        setOpen((cur) => cur ?? s.styles[0]?.slug ?? null);
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, []);

  const groups = useMemo(() => {
    if (!sheet) return [];
    const q = query.trim().toLowerCase();
    return sheet.groups
      .filter((g) => medium === "all" || g.medium === medium)
      .map((g) => ({
        ...g,
        styles: q
          ? g.styles.filter(
              (s) =>
                s.name.toLowerCase().includes(q) ||
                s.slug.includes(q) ||
                s.category.toLowerCase().includes(q),
            )
          : g.styles,
      }))
      .filter((g) => g.styles.length > 0);
  }, [sheet, query, medium]);

  if (error) return <ErrorBanner error={error} />;
  if (!sheet) return <LoadingState title="Loading the styles..." />;

  const openStyle = sheet.styles.find((s) => s.slug === open) ?? null;
  const visible = groups.reduce((n, g) => n + g.styles.length, 0);
  const openIsFiltered = openStyle ? !groups.some((g) => g.styles.some((s) => s.slug === openStyle.slug)) : false;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search 96 styles by name, id or category"
            aria-label="Search styles"
            className="h-11 pl-9"
          />
        </div>
        <div role="radiogroup" aria-label="Medium" className="flex flex-wrap gap-1.5">
          <button
            type="button"
            role="radio"
            aria-checked={medium === "all"}
            onClick={() => setMedium("all")}
            className={cn(
              "h-9 rounded-full px-3 text-sm font-semibold transition-colors",
              medium === "all" ? "bg-primary text-primary-foreground" : "bg-input/80 hover:bg-secondary",
            )}
          >
            All {sheet.counts.styles}
          </button>
          {sheet.groups.map((g) => (
            <button
              key={g.medium}
              type="button"
              role="radio"
              aria-checked={medium === g.medium}
              onClick={() => setMedium(g.medium)}
              className={cn(
                "h-9 rounded-full px-3 text-sm font-semibold transition-colors",
                medium === g.medium ? "bg-primary text-primary-foreground" : "bg-input/80 hover:bg-secondary",
              )}
            >
              {g.label} {g.count}
            </button>
          ))}
        </div>
      </div>

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_260px] lg:items-start lg:gap-6">
        <div className="min-w-0">
          {/* Narrow screens: a small sticky strip, so the shelves still lead. */}
          {!wide ? (
            <div className="sticky top-2 z-20 mb-3">
              <StyleDetail style={openStyle} onUse={onSelect} compact />
            </div>
          ) : null}

          {visible === 0 ? (
            <p className="rounded-2xl bg-card p-8 text-center text-muted-foreground">
              No style matches &ldquo;{query}&rdquo;.
            </p>
          ) : null}
          {openIsFiltered && openStyle ? (
            <p className="mb-3 rounded-xl bg-input/50 px-3 py-2 text-xs text-muted-foreground">
              The preview is a style outside this filter ({openStyle.name}); pick a visible tile to change it.
            </p>
          ) : null}

          <div className="space-y-7">
            {groups.map((g) => (
              <section key={g.medium} aria-label={g.label}>
                <div className="mb-2 flex items-baseline gap-2">
                  <h2 className="text-lg font-bold">{g.label}</h2>
                  <span className="text-sm text-muted-foreground">
                    {g.styles.length} style{g.styles.length === 1 ? "" : "s"}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 lg:grid-cols-5 2xl:grid-cols-6">
                  {g.styles.map((s) => (
                    <StyleTile
                      key={s.slug}
                      style={s}
                      selected={selected === s.slug}
                      open={open === s.slug}
                      onOpen={() => setOpen(s.slug)}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>

        {/* Wide screens: the compact detail sits beside the shelves. */}
        {wide ? (
          <aside aria-label="Selected style">
            <div className="sticky top-4">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Selected style
              </div>
              <StyleDetail style={openStyle} onUse={onSelect} />
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  );
}

/** The forced-style picker: a thumbnail, the choice, and the full sheet in a dialog. */
export function LemoStylePicker({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (slug: string) => void;
  disabled?: boolean;
}) {
  const [sheet, setSheet] = useState<LemoStyleData | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    getLemoStyles()
      .then((s) => alive && setSheet(s))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const current = sheet?.styles.find((s) => s.slug === value) ?? null;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-input/40 p-3">
      <div className="h-20 w-[45px] shrink-0 overflow-hidden rounded-lg bg-black/40">
        {current?.hasStill ? (
          <img src={current.stillUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <span
            className={cn(
              "grid h-full place-items-center p-1 text-center text-[9px] font-semibold uppercase leading-tight tracking-wider text-muted-foreground",
              current ? tintOf(current.medium) : "bg-slate-500/15",
            )}
          >
            {current ? "No preview" : ""}
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        {current ? (
          <>
            <div className="text-sm font-semibold">{current.name}</div>
            <div className="font-mono text-xs text-muted-foreground">{current.slug}</div>
          </>
        ) : (
          <div className="text-sm text-muted-foreground">
            {value ? `Style "${value}" is not in the catalogue.` : "No style chosen yet."}
          </div>
        )}
        <div className="mt-1 text-xs text-muted-foreground">One style for every scene.</div>
      </div>
      <Button variant="soft" size="sm" disabled={disabled} onClick={() => setOpen(true)}>
        {value ? "Change style" : "Choose a style"}
      </Button>

      <LemoStylesDialog
        open={open}
        onOpenChange={setOpen}
        selected={value}
        onSelect={(slug) => {
          onChange(slug);
          setOpen(false);
        }}
      />
    </div>
  );
}

/** The picker's dialog, kept separate so the sheet only mounts when opened. */
export function LemoStylesDialog({
  open,
  onOpenChange,
  selected,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selected?: string;
  onSelect?: (slug: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>Choose a style</DialogTitle>
          <DialogDescription>
            The 96 usable styles, shelved by medium. Open a tile to see it; pick one to use it for every scene.
          </DialogDescription>
        </DialogHeader>
        {open ? <LemoStyleSheet selected={selected} onSelect={onSelect} /> : null}
      </DialogContent>
    </Dialog>
  );
}
