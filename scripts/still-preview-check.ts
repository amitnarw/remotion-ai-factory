/**
 * scripts/still-preview-check.ts — prove the editor's still endpoint for both
 * previewable methods, over real HTTP, without booting the whole dashboard.
 *
 * It builds two throwaway film runs (method B and method D, both with the same
 * depth spec), mounts only the film routes on a bare Express app, and POSTs
 * `/api/film/:id/still` exactly the way the Inspector does.
 *
 * Checks per method:
 *   - 200 with a PNG path, a /media URL and a "mid-hold" note;
 *   - the PNG is 540x960 (0.5 scale) and the URL serves image/png;
 *   - a method with no preview (factory) is refused with a readable 400.
 *
 * Usage: npx tsx scripts/still-preview-check.ts [--run build/still-preview]
 */
import express from "express";
import type { AddressInfo } from "node:net";
import { mkdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { registerFilmRoutes } from "../server/film";
import type { ShotSpec } from "../src/generator/spec.schema";
import { depthDemo } from "./method-demo";

const arg = (name: string, fallback: string): string => {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
};

interface PngSize {
  width: number;
  height: number;
}

/** Width/height from a PNG's IHDR (bytes 16..24), without an image library. */
function pngSize(buf: Buffer): PngSize | null {
  const signature = "89504e470d0a1a0a";
  if (buf.subarray(0, 8).toString("hex") !== signature) return null;
  if (buf.subarray(12, 16).toString("ascii") !== "IHDR") return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/** A film run the routes can open: four stage files + the prepared spec. */
function writeRun(id: string, spec: ShotSpec, root: string): void {
  const dir = join(root, id);
  mkdirSync(dir, { recursive: true });
  const empty = JSON.stringify({}, null, 2);
  for (const stage of ["story", "direction", "sound", "plan"]) {
    writeFileSync(join(dir, `${stage}.json`), empty);
  }
  writeFileSync(join(dir, "spec.json"), JSON.stringify(spec, null, 2));
}

function cleanRun(id: string): void {
  rmSync(join("output", id), { recursive: true, force: true });
}

/** A depth spec with the given method, matching the real demo. */
function depthFor(method: string): ShotSpec {
  const spec = depthDemo();
  return {
    ...spec,
    id: `still-gate-${method}`,
    settings: { ...spec.settings, method, quality: "final" },
  } as ShotSpec;
}

async function main(): Promise<void> {
  const reportDir = arg("--run", join("build", "still-preview"));
  rmSync(reportDir, { recursive: true, force: true });
  mkdirSync(reportDir, { recursive: true });

  const runs = [
    { method: "animation" as const, id: "still-gate-animation" },
    { method: "cinematic" as const, id: "still-gate-cinematic" },
  ];
  const refused = { method: "factory" as const, id: "still-gate-factory" };

  for (const r of [...runs, refused]) writeRun(r.id, depthFor(r.method), "output");

  const app = express();
  app.use(express.json());
  registerFilmRoutes(app);
  // The dashboard's media route, so the returned URL is proven servable.
  app.use("/media", express.static(join(process.cwd(), "output"), { index: false }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((ok) => server.once("listening", () => ok()));
  const port = (server.address() as AddressInfo).port;
  const base = `http://127.0.0.1:${port}`;

  const rows: Array<[string, string, boolean]> = [];
  const results: Record<string, unknown> = {};
  try {
    for (const r of runs) {
      const res = await fetch(`${base}/api/film/${r.id}/still`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ item: 2 }),
      });
      const body = (await res.json()) as {
        file?: string;
        url?: string;
        note?: string;
        width?: number;
        height?: number;
        error?: string;
      };
      const size = body.file ? pngSize(readFileSync(body.file)) : null;
      const media = body.url ? await fetch(`${base}${body.url}`) : null;
      const mediaBuf = media && media.ok ? Buffer.from(await media.arrayBuffer()) : null;
      const ok =
        res.status === 200 &&
        !!body.file &&
        !!body.url &&
        /mid-hold/.test(body.note ?? "") &&
        size?.width === body.width &&
        body.width === 540 &&
        body.height === 960 &&
        media?.status === 200 &&
        media.headers.get("content-type") === "image/png" &&
        !!mediaBuf &&
        pngSize(mediaBuf)?.width === 540;
      rows.push([
        `${r.method} still`,
        `${res.status} · ${body.note ?? body.error ?? "no note"} · ${size ? `${size.width}x${size.height}` : "no PNG"} · ${body.url ?? "no url"}`,
        ok,
      ]);
      results[r.method] = { status: res.status, body, png: size, mediaStatus: media?.status };
      if (body.file) {
        // Keep the two previews as reviewable evidence.
        writeFileSync(join(reportDir, `${r.method}.png`), readFileSync(body.file));
      }
    }

    const bad = await fetch(`${base}/api/film/${refused.id}/still`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ item: 2 }),
    });
    const badBody = (await bad.json()) as { error?: string };
    rows.push([
      "factory refused",
      `${bad.status} · ${badBody.error ?? "no error"}`,
      bad.status === 400 && /only renders animation and cinematic/.test(badBody.error ?? ""),
    ]);
    results.factory = { status: bad.status, body: badBody };
  } finally {
    await new Promise<void>((ok) => server.close(() => ok()));
    for (const r of [...runs, refused]) cleanRun(r.id);
  }

  console.log("");
  for (const [name, value, ok] of rows) console.log(`[still] ${ok ? "PASS" : "FAIL"} ${name}: ${value}`);
  const pass = rows.every(([, , ok]) => ok);
  writeFileSync(join(reportDir, "report.json"), JSON.stringify({ at: new Date().toISOString(), pass, rows, results }, null, 2));
  console.log(`[still] report -> ${join(reportDir, "report.json")}`);
  if (!pass) process.exitCode = 1;
}

main().catch((e) => {
  console.error(`[still] ${e instanceof Error ? e.stack ?? e.message : String(e)}`);
  process.exitCode = 1;
});
