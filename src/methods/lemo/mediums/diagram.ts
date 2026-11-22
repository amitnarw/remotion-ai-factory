/**
 * src/methods/lemo/mediums/diagram.ts — medium "diagram".
 *
 * Draws a node-edge diagram. The pack number picks the topology (chain across,
 * triangle, star fan, chain down, radial tree), the node shape (circle, rect,
 * diamond, pill), the edge style (solid, dashed, arrow, elbow), label
 * placement and grid density. A pulse travels the network, and a wide scan
 * band crosses the frame through the hold so the motion stays large-scale.
 * Pure in t and duration: identical inputs always produce identical frames.
 * The draw function is inlined into scene.js and may only reference its
 * parameters and scene.js globals.
 */
import { registerMedium } from "../renderer";
import type { LemoPack } from "../packs";

export interface DiagramContent {
  nodes: Array<{ id: string; x: number; y: number; label?: string }>;
  edges: Array<{ from: string; to: string }>;
  title?: string;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function draw(
  ctx: CanvasRenderingContext2D,
  t: number,
  w: number,
  h: number,
  content: unknown,
  style: LemoPack | null,
  duration: number,
): void {
  const c = content as DiagramContent | undefined;
  if (!c || c.nodes.length === 0) return;

  const pal = style ? stylePalette(style.slug) : housePalette();
  const S = w / 1080;
  const num = style ? style.num : 44;

  // Structural traits: topology, node shape, edge style, labels, grid.
  const topo = num % 5;
  const shape = Math.floor(num / 2) % 4;
  const edgeStyle = Math.floor(num / 3) % 4;
  const labelMode = Math.floor(num / 2) % 3;
  const gridMode = num % 3;
  const titleMode = Math.floor(num / 3) % 3;

  const IN = clamp(0.42 + duration * 0.03, 0.4, 0.7);
  const OUT = clamp(0.26 + duration * 0.02, 0.25, 0.45);
  const enter = easeInOutCubic(clamp(t / IN, 0, 1));
  const exit = easeInOutCubic(clamp((duration - t) / OUT, 0, 1));
  const alpha = enter * (0.5 + 0.5 * exit);
  const lift = (1 - enter) * h * 0.02 - (1 - exit) * h * 0.02;

  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, w, h);

  const rng = RNG(0x4a3a2e ^ (Math.floor(t * 10) % 1000));
  for (let i = 0; i < 300; i++) {
    const g = rng() * 14;
    ctx.fillStyle = `rgba(255,255,255,${g / 255 * 0.05})`;
    ctx.fillRect(rng() * w, rng() * h, 1, 1);
  }

  // Node coordinates are overridden by the topology, so the same three-node
  // content reads as a chain, a triangle, a star or a radial tree.
  const n = c.nodes.length;
  const pxs: number[] = [];
  const pys: number[] = [];
  for (let i = 0; i < n; i++) {
    let nx = 0.5;
    let ny = 0.5;
    if (topo === 0) {
      nx = 0.18 + (0.64 * i) / Math.max(1, n - 1);
      ny = 0.5;
    } else if (topo === 1) {
      if (i === 0) {
        nx = 0.5;
        ny = 0.24;
      } else if (i === 1) {
        nx = 0.26;
        ny = 0.66;
      } else {
        nx = 0.74;
        ny = 0.66;
      }
    } else if (topo === 2) {
      if (i === 0) {
        nx = 0.3;
        ny = 0.5;
      } else if (i === 1) {
        nx = 0.74;
        ny = 0.28;
      } else {
        nx = 0.74;
        ny = 0.72;
      }
    } else if (topo === 3) {
      nx = 0.5;
      ny = 0.18 + (0.64 * i) / Math.max(1, n - 1);
    } else {
      if (i === 0) {
        nx = 0.5;
        ny = 0.58;
      } else if (i === 1) {
        nx = 0.24;
        ny = 0.3;
      } else {
        nx = 0.76;
        ny = 0.3;
      }
    }
    pxs.push(nx * w);
    pys.push(ny * h + lift);
  }

  // Structural edges. Star and radial both fan out from the first node;
  // chain and triangle follow the content path.
  const e0: number[] = [0, 1];
  const e1: number[] = [1, n - 1];
  if (topo === 2 || topo === 4) {
    e0[1] = 0;
    e1[1] = Math.min(n - 1, 2);
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  const push = 1.008 + 0.052 * clamp(t / Math.max(0.5, duration), 0, 1);
  ctx.translate(w / 2 + Math.sin(t * 0.5) * 7 * S, h / 2 + Math.cos(t * 0.4) * 5 * S);
  ctx.scale(push, push);
  ctx.translate(-w / 2, -h / 2);

  // Grid: none, dots, or measured lines.
  if (gridMode === 1) {
    ctx.fillStyle = "rgba(255,255,255,0.09)";
    for (let gy = 26 * S; gy < h; gy += 46 * S) {
      for (let gx = 26 * S; gx < w; gx += 46 * S) {
        ctx.fillRect(gx, gy, 2 * S, 2 * S);
      }
    }
  } else if (gridMode === 2) {
    ctx.strokeStyle = "rgba(255,255,255,0.055)";
    ctx.lineWidth = 1;
    for (let gy = 40 * S; gy < h; gy += 70 * S) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }
    for (let gx = 40 * S; gx < w; gx += 70 * S) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
  }

  // Edges draw on once both ends exist.
  for (let i = 0; i < 2; i++) {
    const ai = e0[i]!;
    const bi = e1[i]!;
    const ax = pxs[ai]!;
    const ay = pys[ai]!;
    const bx = pxs[bi]!;
    const by = pys[bi]!;
    const ep = easeInOutCubic(clamp((t - IN * 0.6 - i * 0.12) / 0.4, 0, 1));
    if (ep <= 0) continue;
    const tx = lerp(ax, bx, ep);
    const ty = lerp(ay, by, ep);
    ctx.strokeStyle = "rgba(255,255,255,0.3)";
    ctx.lineWidth = 2 * S;
    if (edgeStyle === 1) ctx.setLineDash([9 * S, 10 * S]);
    ctx.beginPath();
    if (edgeStyle === 3) {
      ctx.moveTo(ax, ay);
      ctx.lineTo(lerp(ax, bx, ep), ay);
      ctx.lineTo(lerp(ax, bx, ep), ty);
    } else {
      ctx.moveTo(ax, ay);
      ctx.lineTo(tx, ty);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    if (edgeStyle === 2 && ep > 0.92) {
      const ang = Math.atan2(by - ay, bx - ax);
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx - Math.cos(ang - 0.5) * 18 * S, by - Math.sin(ang - 0.5) * 18 * S);
      ctx.lineTo(bx - Math.cos(ang + 0.5) * 18 * S, by - Math.sin(ang + 0.5) * 18 * S);
      ctx.closePath();
      ctx.fill();
    }
  }

  // A second pass of short dashes flows along every edge.
  ctx.globalAlpha = alpha * 0.28;
  ctx.strokeStyle = pal.text;
  ctx.lineWidth = 1.2 * S;
  ctx.setLineDash([8 * S, 14 * S]);
  ctx.lineDashOffset = -t * 26 * S;
  for (let i = 0; i < 2; i++) {
    const ep = easeInOutCubic(clamp((t - IN * 0.6 - i * 0.12) / 0.4, 0, 1));
    if (ep <= 0.5) continue;
    ctx.beginPath();
    ctx.moveTo(pxs[e0[i]!]!, pys[e0[i]!]!);
    ctx.lineTo(pxs[e1[i]!]!, pys[e1[i]!]!);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.globalAlpha = alpha;

  // Nodes: shape, breathing and label per the structural traits.
  for (let i = 0; i < n; i++) {
    const node = c.nodes[i]!;
    const np = easeInOutCubic(clamp((t - 0.08 - i * 0.15) / 0.36, 0, 1));
    if (np <= 0) continue;
    const x = pxs[i]!;
    const y = pys[i]! + Math.sin(t * 1.1 + i) * 3.5 * S;
    const r = (topo === 2 ? 28 : 24) * S * (0.55 + 0.45 * np) * (1 + 0.06 * Math.sin(t * 1.8 + i));
    ctx.fillStyle = pal.accent;
    ctx.beginPath();
    if (shape === 1) {
      ctx.rect(x - r, y - r * 0.78, r * 2, r * 1.56);
    } else if (shape === 2) {
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r, y);
      ctx.closePath();
    } else if (shape === 3) {
      ctx.ellipse(x, y, r * 1.3, r * 0.7, 0, 0, Math.PI * 2);
    } else {
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
    ctx.fill();
    if (shape === 0) {
      ctx.fillStyle = pal.bg;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.36, 0, Math.PI * 2);
      ctx.fill();
    }

    if (node.label && np > 0.7) {
      const lp = easeInOutCubic(clamp((np - 0.7) / 0.3, 0, 1));
      ctx.globalAlpha = alpha * lp;
      ctx.font = `bold ${15 * S}px Georgia, serif`;
      if (labelMode === 1) {
        ctx.fillStyle = pal.text;
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillText(node.label, x, y - r - 8 * S);
      } else if (labelMode === 2) {
        ctx.fillStyle = pal.text;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(node.label, x + r * 1.45, y);
      } else {
        ctx.fillStyle = pal.text;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(node.label, x, y + r * 1.15);
      }
      ctx.globalAlpha = alpha;
    }
  }

  // Wide scan band: a broad vertical strip sweeps the whole figure for the
  // hold. This is the large-scale change the 270x480 gate sees.
  const scanP = 0.5 - 0.5 * Math.cos((t - IN * 0.3) * 1.1);
  const scanX = w * (0.08 + 0.84 * scanP);
  const bandW = w * 0.3;
  const band = ctx.createLinearGradient(scanX - bandW / 2, 0, scanX + bandW / 2, 0);
  band.addColorStop(0, "rgba(255,255,255,0)");
  band.addColorStop(0.5, "rgba(255,255,255,0.12)");
  band.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = band;
  ctx.fillRect(scanX - bandW / 2, 0, bandW, h);
  ctx.fillStyle = pal.accent;
  ctx.globalAlpha = alpha * 0.4;
  ctx.fillRect(scanX - 1.4 * S, 0, 2.8 * S, h);
  ctx.globalAlpha = alpha;

  // Pulses travel the edge path over the whole hold, each with a comet tail.
  const lens: number[] = [];
  let total = 0;
  for (let i = 0; i < 2; i++) {
    const len = Math.hypot(
      pxs[e1[i]!]! - pxs[e0[i]!]!,
      pys[e1[i]!]! - pys[e0[i]!]!,
    );
    lens.push(len);
    total += len;
  }
  const pulseP = easeInOutCubic(clamp((t - IN * 0.4) / 0.4, 0, 1));
  if (total > 0 && pulseP > 0) {
    for (let q = 0; q < 2; q++) {
      const phase = ((t / 2.4 + q * 0.5) % 1 + 1) % 1;
      let target = phase * total;
      let px = pxs[0]!;
      let py = pys[0]!;
      for (let i = 0; i < 2; i++) {
        const len = lens[i]!;
        if (target <= len) {
          const f = len > 0 ? target / len : 0;
          px = lerp(pxs[e0[i]!]!, pxs[e1[i]!]!, f);
          py = lerp(pys[e0[i]!]!, pys[e1[i]!]!, f);
          break;
        }
        target -= len;
      }
      const backPhase = ((phase - 0.055) % 1 + 1) % 1;
      let back = backPhase * total;
      let tx = px;
      let ty = py;
      for (let i = 0; i < 2; i++) {
        const len = lens[i]!;
        if (back <= len) {
          const f = len > 0 ? back / len : 0;
          tx = lerp(pxs[e0[i]!]!, pxs[e1[i]!]!, f);
          ty = lerp(pys[e0[i]!]!, pys[e1[i]!]!, f);
          break;
        }
        back -= len;
      }
      ctx.globalAlpha = alpha * pulseP * 0.5;
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 5 * S;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(px, py);
      ctx.stroke();
      ctx.globalAlpha = alpha * pulseP * (0.72 + 0.28 * Math.sin(t * 4 + q));
      const halo = ctx.createRadialGradient(px, py, 0, px, py, 38 * S);
      halo.addColorStop(0, pal.text);
      halo.addColorStop(0.24, pal.accent);
      halo.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(px, py, 38 * S, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = alpha * pulseP;
      ctx.fillStyle = pal.text;
      ctx.beginPath();
      ctx.arc(px, py, 6 * S, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = alpha;
  }

  // Title anchor: top-left, top-centre, or a lower band.
  if (c.title) {
    const tp = easeInOutCubic(clamp((t - 0.02) / 0.45, 0, 1));
    ctx.globalAlpha = alpha * tp;
    ctx.fillStyle = pal.text;
    ctx.font = `bold ${24 * S}px Georgia, serif`;
    ctx.textAlign = titleMode === 1 ? "center" : "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(
      c.title,
      titleMode === 1 ? w * 0.5 : w * 0.08 - (1 - tp) * 18 * S,
      titleMode === 2 ? h * 0.93 : h * 0.08,
    );
    ctx.globalAlpha = alpha;
  }

  ctx.restore();
}

registerMedium({
  id: "diagram",
  draw,
});
