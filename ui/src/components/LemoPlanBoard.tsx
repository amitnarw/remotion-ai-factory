/**
 * The lemo storyboard: one row per beat, before anything renders.
 *
 * It reads the plan from the server (derived from the saved spec through the
 * same router the renderer uses), lets you change a beat's medium and style,
 * and writes the choices back as settings.lemoPlan in output/<run>/spec.json.
 * "Automatic" drops a beat's override and keeps the router's choice.
 *
 * The automatic route's K cap stays a cap on automatic variety: explicit
 * choices may exceed it, and the header says so when they do.
 */
import { useEffect, useMemo, useState } from "react";
import { Loader2, Palette, RotateCcw, Save, Wand2 } from "lucide-react";
import {
  getLemoPlan,
  saveLemoPlan,
  type LemoPlanOverride,
  type LemoPlanResponse,
  type LemoPlanScene,
  type LemoStyleOptionGroup,
} from "../api";
import type { ShotSpec } from "../../../src/generator/spec.schema";
import { motionFor } from "../../../src/methods/lemo/plan";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { ErrorBanner, LoadingState } from "./shared";
import { cn } from "../lib/utils";

interface RowChoice {
  medium: string;
  style: string;
  overridden: boolean;
}

function styleName(groups: LemoStyleOptionGroup[], slug: string): string {
  for (const g of groups) {
    const s = g.styles.find((x) => x.slug === slug);
    if (s) return s.name;
  }
  return slug;
}

function styleMedium(groups: LemoStyleOptionGroup[], slug: string): string | undefined {
  return groups.find((g) => g.styles.some((s) => s.slug === slug))?.medium;
}

export function LemoPlanBoard({
  specId,
  onSpec,
}: {
  specId: string | null;
  onSpec: (spec: ShotSpec) => void;
}) {
  const [data, setData] = useState<LemoPlanResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** Only beats the user changed; the rest read from the loaded plan. */
  const [edits, setEdits] = useState<Record<string, RowChoice>>({});

  useEffect(() => {
    if (!specId) return;
    let alive = true;
    setData(null);
    setError(null);
    getLemoPlan(specId)
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [specId]);

  const autoByBeat = useMemo(
    () => new Map((data?.autoPlan.scenes ?? []).map((s) => [s.beatId, s])),
    [data],
  );

  if (!specId) {
    return <p className="text-[15px] text-muted-foreground">This plan has no saved file yet.</p>;
  }
  if (error) return <ErrorBanner error={error} />;
  if (!data) return <LoadingState title="Reading the storyboard..." />;

  const { plan, styles: groups } = data;
  const rowOf = (scene: LemoPlanScene): RowChoice =>
    edits[scene.beatId] ?? { medium: scene.medium, style: scene.style, overridden: scene.overridden };
  const autoOf = (scene: LemoPlanScene): RowChoice => {
    const auto = autoByBeat.get(scene.beatId);
    return { medium: auto?.medium ?? scene.medium, style: auto?.style ?? scene.style, overridden: false };
  };
  const dirty = Object.keys(edits).length > 0;
  const shownStyles = new Set(plan.scenes.map((s) => rowOf(s).style));
  const aboveK = shownStyles.size > plan.autoK;

  const setRow = (scene: LemoPlanScene, next: RowChoice) => {
    setSaveError(null);
    setEdits((cur) => ({ ...cur, [scene.beatId]: next }));
  };

  const chooseMedium = (scene: LemoPlanScene, medium: string) => {
    const group = groups.find((g) => g.medium === medium);
    const style = group?.styles[0]?.slug ?? rowOf(scene).style;
    setRow(scene, { medium, style, overridden: true });
  };

  const chooseStyle = (scene: LemoPlanScene, style: string) => {
    const medium = styleMedium(groups, style) ?? rowOf(scene).medium;
    setRow(scene, { medium, style, overridden: true });
  };

  const reset = () => {
    setSaveError(null);
    setEdits({});
  };

  const save = async () => {
    if (!dirty) return;
    const overrides: LemoPlanOverride[] = plan.scenes
      .map((scene) => ({ scene, row: rowOf(scene) }))
      .filter(({ row }) => row.overridden)
      .map(({ scene, row }) => ({ beatId: scene.beatId, medium: row.medium, style: row.style }));
    setSaving(true);
    setSaveError(null);
    try {
      const res = await saveLemoPlan(specId, overrides);
      setData(res);
      setEdits({});
      onSpec(res.spec as ShotSpec);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="violet">
          <Palette className="mr-1 h-3.5 w-3.5" /> {plan.scenes.length} scene{plan.scenes.length === 1 ? "" : "s"}
        </Badge>
        <Badge variant="muted">
          {shownStyles.size} style{shownStyles.size === 1 ? "" : "s"} · automatic cap {plan.autoK}
        </Badge>
        {plan.forced ? <Badge variant="amber">Forced style</Badge> : null}
        {plan.overridesApplied > 0 && !dirty ? (
          <Badge variant="success">{plan.overridesApplied} chosen by you</Badge>
        ) : null}
      </div>

      <p className="text-sm text-muted-foreground">
        {plan.forced
          ? "This plan uses one forced style for every scene, so per-scene choices are off."
          : "Each row is one beat. Change its medium or style, then save. Nothing renders until you approve."}
      </p>

      {aboveK ? (
        <p className="rounded-xl bg-accent/15 px-3 py-2 text-sm text-accent">
          You chose {shownStyles.size} styles; automatic routing would use at most {plan.autoK}. That is allowed — K caps
          automatic variety, not your choices.
        </p>
      ) : null}

      <ol className="space-y-2">
        {plan.scenes.map((scene, i) => {
          const row = rowOf(scene);
          const auto = autoOf(scene);
          const group = groups.find((g) => g.medium === row.medium);
          const changed = row.overridden && (row.style !== auto.style || row.medium !== auto.medium);
          return (
            <li
              key={scene.beatId}
              className={cn(
                "rounded-2xl bg-input/40 p-3 sm:p-4",
                row.overridden && "ring-1 ring-primary/50",
              )}
            >
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-sm font-bold tabular-nums">
                  {scene.from.toFixed(1)}–{scene.to.toFixed(1)} s
                </span>
                <span className="text-xs uppercase tracking-wider text-muted-foreground">Scene {i + 1}</span>
                {changed ? <Badge variant="amber">Your choice</Badge> : null}
                {scene.folded ? <Badge variant="muted">Folded (under 1.2 s)</Badge> : null}
              </div>
              <p className="mt-1 text-[15px] font-semibold leading-snug">{scene.text}</p>

              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Medium
                  </span>
                  <Select
                    value={row.medium}
                    onValueChange={(m) => chooseMedium(scene, m)}
                    disabled={plan.forced}
                  >
                    <SelectTrigger aria-label={`Medium for scene ${i + 1}`} className="h-10">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {groups.map((g) => (
                        <SelectItem key={g.medium} value={g.medium}>
                          {g.label} ({g.styles.length})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Style
                  </span>
                  <Select
                    value={row.style}
                    onValueChange={(s) => chooseStyle(scene, s)}
                    disabled={plan.forced}
                  >
                    <SelectTrigger aria-label={`Style for scene ${i + 1}`} className="h-10">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(group?.styles ?? []).map((s) => (
                        <SelectItem key={s.slug} value={s.slug}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </label>
              </div>

              <div className="mt-2 grid gap-1 text-sm text-muted-foreground sm:grid-cols-2">
                <div>
                  <span className="font-semibold text-foreground/80">Motion: </span>
                  {motionFor(row.medium)}
                </div>
                <div>
                  <span className="font-semibold text-foreground/80">Why: </span>
                  {row.overridden ? `You chose ${styleName(groups, row.style)}.` : scene.reason}
                </div>
              </div>

              {!plan.forced && (row.overridden || changed) ? (
                <Button
                  variant="soft"
                  size="sm"
                  className="mt-2"
                  onClick={() => setRow(scene, auto)}
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Use automatic
                </Button>
              ) : null}
            </li>
          );
        })}
      </ol>

      {saveError ? <ErrorBanner error={saveError} /> : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="amber" onClick={save} disabled={!dirty || saving}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {saving ? "Saving..." : "Save scene choices"}
        </Button>
        <Button variant="secondary" onClick={reset} disabled={!dirty || saving}>
          <RotateCcw className="h-4 w-4" /> Undo changes
        </Button>
        {!dirty ? (
          <span className="text-sm text-muted-foreground">
            <Wand2 className="mr-1 inline h-4 w-4" /> The router's choices are in use.
          </span>
        ) : null}
      </div>
    </div>
  );
}
