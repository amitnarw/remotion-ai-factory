/* eslint-disable -- stage file; globals (B, DUR, SHOTLIST, shot, seg, n1, mat, xf, TAU, lerp, clamp, cels, rib, P, rough, seam, path, css, offsetPts, RNG, ink, catmull, jit, on2, hash, E, cam, plateDraw, kf, makePlate, paintSky, cumulus, paintRegion, hazeBand, fbm, tree, mixv, paperOver, stopsAt, blades) are injected by the concatenated kit */
// ================= STAGE: "bars" — method D's painted bar chart =================
// A hand-painted chart inside the vertical-safe box. At 9:16 the cover-crop
// shows only art x 656..1260 of the 1920-wide art space, so the whole chart
// lives in x 700..1220 — if it spanned the art width, five of six bars would
// be off-frame. Values come from window.BAR_VALUES (built from spec.data.items
// by build.ts); no height or number is a literal in this file. Every pixel is
// a function of t only. Shot times come from scene/bars-shots.ts.
const V = window.BAR_VALUES || [];
const BAR = {
  ink: '#2a1610', axis: '#4a3a2e', grid: 'rgba(74,58,46,0.22)',
  fill: ['#c0652f', '#2f7d86', '#b88b32', '#557a3f', '#7c5a92', '#a95056'],
  paperTop: '#f3ebd8', paperBot: '#d9c9a8',
};
const LIGHT = { lx: -0.55, ly: -0.82 };
const MAX = V.reduce((m, v) => Math.max(m, (v && v.value) || 0), 0) || 1;

// The safe box in art space (frame.ts SAFE_BOX: x 660-1260, y 120-960).
const AREA_L = 700, AREA_R = 1220;
const TOP = 260, BASE = 600; // bars sit above the caption band at art y ~647
const CHART_H = BASE - TOP;

/** A painted paper plate, cached once per shot by the kit. */
function paperPlate() {
  return makePlate(0, 0, W, H, 1, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, BAR.paperTop); gr.addColorStop(1, BAR.paperBot);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // Paper tooth: seeded dabs, so the ground is never a flat vector slab.
    const r = RNG(4721);
    for (let i = 0; i < 900; i++) {
      const x = r() * W, y = r() * H, s = 1 + r() * 2.4;
      g.fillStyle = r() > 0.5 ? 'rgba(255,250,232,0.22)' : 'rgba(90,70,48,0.09)';
      g.fillRect(x, y, s, s);
    }
    const glow = g.createRadialGradient(960, 330, 40, 960, 420, 900);
    glow.addColorStop(0, 'rgba(255,248,225,0.32)');
    glow.addColorStop(1, 'rgba(255,248,225,0)');
    g.fillStyle = glow; g.fillRect(0, 0, W, H);
    // Quiet ruled grid and the baseline, all inside the chart area.
    g.strokeStyle = BAR.grid; g.lineWidth = 1.2;
    for (let i = 1; i < 6; i++) { const y = BASE - (i / 6) * CHART_H; g.beginPath(); g.moveTo(AREA_L, y); g.lineTo(AREA_R, y); g.stroke(); }
    g.strokeStyle = css(BAR.axis); g.lineWidth = 2.6;
    g.beginPath(); g.moveTo(AREA_L, BASE); g.lineTo(AREA_R, BASE); g.stroke();
  });
}

/** One roughened, cel-painted bar. Its height is the spec value over MAX. */
function paintedBar(g, x, w, h, col, seed) {
  if (h <= 1) return;
  const pts = rough([[x, BASE], [x + w, BASE], [x + w, BASE - h], [x, BASE - h]], 2.1, seed, 7);
  cels(g, pts, {
    base: col, sh: css(mixv(col, BAR.ink, 0.26)), sw: 5,
    rim: css(mixv(col, '#fff4dc', 0.5)), rw: 2.5, rimA: 0.7,
    L: LIGHT, line: BAR.ink, lw: 1.9, seed: 90 + seed,
  });
}

/** Draw all bars; `upto` is how many are fully grown (fractions allowed). */
function drawChart(g, upto, title, t) {
  const n = V.length || 1;
  const slot = (AREA_R - AREA_L) / n;
  for (let i = 0; i < V.length; i++) {
    const grow = clamp(upto - i, 0, 1);
    if (grow <= 0 || !V[i]) continue;
    const bh = (V[i].value / MAX) * CHART_H * E.out3(grow);
    const cx = AREA_L + slot * (i + 0.5);
    paintedBar(g, cx - Math.min(30, slot * 0.3), Math.min(60, slot * 0.6), bh, BAR.fill[i % BAR.fill.length], 21 + i);
    if (grow > 0.55) {
      const a = E.out3(clamp((grow - 0.55) / 0.45, 0, 1));
      g.globalAlpha = a; g.textAlign = 'center'; g.textBaseline = 'bottom';
      // Only the cited figure goes above a bar. The words live in the shared
      // captions; printing long labels here collided at this crop scale.
      g.fillStyle = BAR.ink; g.font = 'bold 21px Georgia, serif';
      g.fillText((V[i].value || 0).toLocaleString('en-US'), cx, BASE - bh - 10);
      g.globalAlpha = 1;
    }
  }
  if (title) {
    g.fillStyle = BAR.ink; g.font = 'bold 30px Georgia, serif';
    g.textAlign = 'left'; g.textBaseline = 'top';
    g.fillText(String(title).slice(0, 30), AREA_L, 150);
  }
  // A travelling light band inside the chart: large-area motion, pure in t.
  const sx = AREA_L + (AREA_R - AREA_L) * E.io2(seg(t, 0.2, Math.max(0.8, DUR - 0.4)));
  const band = g.createLinearGradient(sx - 60, 0, sx + 60, 0);
  band.addColorStop(0, 'rgba(255,248,225,0)');
  band.addColorStop(0.5, 'rgba(255,248,225,0.3)');
  band.addColorStop(1, 'rgba(255,248,225,0)');
  g.fillStyle = band; g.fillRect(sx - 60, TOP - 20, 120, CHART_H + 40);
}

/** Number of bars grown by local time: one more each shot, staggered inside. */
function grownFor(index, local, window) {
  return (index + 1) * E.out3(seg(local, 0.1, Math.max(0.5, window * 0.65)));
}

const surface = SHOTLIST.find(s => s.name === 'surface');
if (surface) {
  shot('surface', surface.from, surface.to, paperPlate, (g, local, t) => {
    const a = E.out2(seg(t, 0.2, 1.3));
    g.globalAlpha = a; g.fillStyle = BAR.ink;
    g.font = 'bold 44px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(B.title || 'Data').slice(0, 26), 960, 400);
    g.globalAlpha = 1;
  });
}

V.forEach((_v, i) => {
  const name = `bar-${i + 1}`;
  const m = SHOTLIST.find(s => s.name === name);
  if (!m) return;
  const window = m.to - m.from;
  // prep() returns the cached paper plate as this shot's state (see 99_main.js).
  shot(name, m.from, m.to, paperPlate, (g, local, t, st) => {
    plateDraw(g, st);
    drawChart(g, grownFor(i, local, window), B.title, t);
  });
});

const closeShot = SHOTLIST.find(s => s.name === 'column');
if (closeShot) {
  const window = closeShot.to - closeShot.from;
  shot('column', closeShot.from, closeShot.to, paperPlate, (g, local, t, st) => {
    plateDraw(g, st);
    // The close is the summary: every cited bar is up within half a second,
    // so the number in the caption is already on the chart when it is spoken.
    const all = V.length * E.out3(seg(local, 0.05, Math.min(0.5, window * 0.4)));
    drawChart(g, all, B.title, t);
  });
}
