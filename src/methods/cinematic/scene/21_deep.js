/* eslint-disable -- stage file; globals (B, DUR, SHOTLIST, shot, cam, ...) are injected by the concatenated kit */
// ================= STAGE: "deep" — method D's depth descent, v2 =================
//
// A painted descent through six real depths: 40 m, 332 m, 828 m, 3 800 m,
// 8 849 m, 10 935 m. One shot per stop plus a surface hook and a column close.
//
// v2 changes, all of them fixing measured defects in the v1 render:
//
//   1. Every plate is OVERS C ANNED by OV art units on every side, and every
//      camera move goes through deepCam(), which clamps the pan and the zoom so
//      the plate can never run out inside the frame. v1 panned a plate that was
//      exactly 1920x1080, which exposed bare canvas below art y ~920 — the pure
//      black band at the bottom of every deep frame.
//   2. The plates are PAINTED, not gradient-washed: paintRegion brush texture,
//      painted strata, turbidity haze, marine snow and (near the surface) a light
//      fan. v1 called none of the kit's paint helpers here.
//   3. Subjects sit ABOVE the caption band. The 9:16 cover-crop maps art y
//      straight to output y (y0 is always 0 because vh == H), so art y 647 is
//      output y 1150 — the top of the caption block. Every subject is centred
//      between art y 400 and 530; v1 centred them at 620-780, on the words.
//   4. The depth scale is one clean column in the left margin: right-aligned
//      tick labels left of the axis, a marker line and its label to the right,
//      one readout above. No duplicated header, no label collisions.
//   5. Silhouettes are cel-painted with ink outlines (cels/inkLoop/rough), so a
//      diver reads as a diver and the Titanic reads as a liner.
//
// Shot names match deep-shots.ts: surface, stop-1 … stop-6, column. Cues come
// from window.BEATS.cues. Every pixel is a function of t only.

const G = window.DEEP_GAUGE; // output-space gauge geometry (deep-gauge.ts)

/** How far every plate is painted past the frame, in art units. */
const OV = 170;

const shotAt = (name) => SHOTLIST.find((s) => s.name === name) || { from: 0, to: DUR };

const DEEP_CUE = B.cues || {};
const deepCueAt = (name, fraction) => (typeof DEEP_CUE[name] === "number" ? DEEP_CUE[name] : DUR * fraction);
const CUE_SPLASH = deepCueAt("splash", 0.1);

// ---------- palette: surface light down to hadal black ----------
const DEEP = {
  ink: "#0b1018",
  inkCool: "#0a0f16",
  // subjects
  subject: "#2c3542",
  subjectSh: "#1a222d",
  subjectLit: "#495465",
  rim: "#9fc4de",
  bone: "#e8e2d4",
  rust: "#7d5236",
  gold: "#d9b451",
  lamp: "#d7ecff",
  lampCore: "#ffffff",
  foam: "#e9f4fa",
  sun: "#fff6da",
  silt: "#2b3038",
};
const DEEP_LIGHT = { lx: -0.62, ly: -0.78 }; // light from above-left, everywhere

/** [r,g,b] (or any colour) -> "#rrggbb", so mixed colours can feed the brush math. */
function toHex(c) {
  const v = hx(c);
  return (
    "#" +
    v
      .map((n) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, "0"))
      .join("")
  );
}

/** Mix two colours and return hex (mixc returns "rgb(...)", which hx cannot parse). */
function mixHex(a, b, t) {
  return toHex(mixv(a, b, t));
}

/**
 * Water colour at a depth. Interpolated on a log scale between cited reference
 * depths so the column darkens the way real water does: fast at first, then a
 * long slow fall into black.
 *
 * Every value is a HEX string: the brush helpers (stopsAt / jit / mixv) parse
 * hex, so a CSS "rgb(...)" string coming out of here turns every dab black.
 */
const WATER_KEYS = [
  [0, { top: "#b6e0ee", mid: "#5fb0d8", low: "#2a6f9f" }],
  [15, { top: "#a3d6e9", mid: "#54a2cc", low: "#26638f" }],
  [40, { top: "#8dc5df", mid: "#4790c0", low: "#1d547e" }],
  [120, { top: "#6ba6cd", mid: "#34719f", low: "#143c5d" }],
  [332, { top: "#3d7aa8", mid: "#1f5480", low: "#0b2947" }],
  [828, { top: "#2a5c85", mid: "#153a5c", low: "#08192c" }],
  [1500, { top: "#1d4468", mid: "#0e2740", low: "#050f1b" }],
  [3800, { top: "#132f4a", mid: "#081a2c", low: "#030912" }],
  [6000, { top: "#0e2338", mid: "#06121f", low: "#02060d" }],
  [8849, { top: "#0b1b2b", mid: "#050e18", low: "#010409" }],
  [10935, { top: "#091624", mid: "#040b12", low: "#010307" }],
];

function waterAt(metres) {
  const d = Math.max(0, metres);
  if (d <= WATER_KEYS[0][0]) return WATER_KEYS[0][1];
  const last = WATER_KEYS[WATER_KEYS.length - 1];
  if (d >= last[0]) return last[1];
  for (let i = 1; i < WATER_KEYS.length; i++) {
    const [d1, c1] = WATER_KEYS[i];
    if (d <= d1) {
      const [d0, c0] = WATER_KEYS[i - 1];
      const u = (Math.log10(Math.max(1, d)) - Math.log10(Math.max(1, d0))) /
                (Math.log10(d1) - Math.log10(Math.max(1, d0)));
      const k = clamp(u);
      return {
        top: mixHex(c0.top, c1.top, k),
        mid: mixHex(c0.mid, c1.mid, k),
        low: mixHex(c0.low, c1.low, k),
      };
    }
  }
  return last[1];
}

/** True when a depth still receives usable daylight. */
const litAt = (metres) => Math.max(0, 1 - Math.log10(Math.max(1, metres)) / Math.log10(900));

/**
 * Zoom-only stage camera. The per-shot focus in deep-shots.ts already drives the
 * cover-crop in 99_main.js (setArt), so the subject is centred by the crop. v1
 * also panned in art space on top of that crop, which shifted every subject off
 * frame (the Burj was clipped off the left edge). This zooms about the art
 * centre and nothing else, and the OV over-scan keeps the edges covered.
 */
function deepCam(g, z) {
  const zz = clamp(z, 1, 1.05);
  g.translate(W / 2, H / 2);
  g.scale(zz, zz);
  g.translate(-W / 2, -H / 2);
}

// ---------- painted water column ----------

/**
 * One painted water plate, `depth` metres down. Over-scanned by OV so any camera
 * move stays inside paint. Vertical strata + turbidity + paper tooth give it the
 * hand-painted look the kit is for; a light fan appears only near the surface.
 */
function plateWater(depth, seed, o = {}) {
  const r = RNG(seed);
  const pal = waterAt(depth);
  const sun = litAt(depth);
  return makePlate(-OV, -OV, W + 2 * OV, H + 2 * OV, 1.1, (g) => {
    const x0 = -OV;
    const y0 = -OV;
    const w = W + 2 * OV;
    const h = H + 2 * OV;

    // base wash: bright at the top (light enters from above), black at the floor
    const gr = g.createLinearGradient(0, y0, 0, y0 + h);
    gr.addColorStop(0, pal.top);
    gr.addColorStop(0.42, pal.mid);
    gr.addColorStop(1, pal.low);
    g.fillStyle = gr;
    g.fillRect(x0, y0, w, h);

    // brush texture over the wash: long soft vertical strokes, painted rather
    // than filled. noBase keeps the depth gradient below intact (paintRegion
    // used to flood the plate with one flat colour).
    const rect = [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]];
    paintRegion(g, rect, pal.mid, r, {
      noBase: true,
      size: 70,
      dens: 0.3,
      stretch: 6,
      a: 0.055 + 0.03 * sun,
      var: 9,
      ang: Math.PI / 2,
      angVar: 0.04,
      colAt: (x, y, rr) =>
        jit(stopsAt([[y0, pal.top], [y0 + h * 0.45, pal.mid], [y0 + h, pal.low]], y), rr, 10),
    });

    // painted strata: thin horizontal bands marking layers of water. They are
    // the cue that the camera is moving down through a column, not across a card.
    const bands = o.bands ?? 7;
    for (let i = 0; i < bands; i++) {
      const y = y0 + ((i + hash(i, seed + 3) * 0.8) / bands) * h;
      const col = mixHex(pal.mid, pal.top, 0.35 + 0.3 * hash(i, seed + 4));
      hazeBand(g, x0 - 40, x0 + w + 40, y, 30 + 18 * hash(i, seed + 5), col, 0.05 + 0.05 * hash(i, seed + 6), r);
    }

    // turbidity: a soft silt layer low in the frame, heavier as it gets deeper
    const siltA = 0.05 + 0.16 * (1 - sun);
    hazeBand(g, x0, x0 + w, y0 + h * 0.82, 190, mixHex(pal.low, DEEP.silt, 0.5), siltA, r);

    // light: a fan from above, only while there is daylight left
    if (sun > 0.02 && o.shafts !== false) {
      const fan = rayFan(520, 22, seed + 11, DEEP.sun);
      g.save();
      g.globalCompositeOperation = "screen";
      g.globalAlpha = 0.5 * sun;
      g.drawImage(fan, 620 - 520, -260 - 520, 1040, 1040);
      g.restore();
    }

    // paper tooth last, so the texture sits on the paint and not on nothing
    paperOver(g, w, h, 0.3);
  });
}

/** Marine snow, seeded and deterministic; drifts up as the camera falls. */
function snow(g, t, seed, depth, n) {
  const bright = depth < 400 ? 0.9 : depth < 1500 ? 0.6 : depth < 4000 ? 0.42 : 0.3;
  motes(g, on2(t), n, seed, [-40, -40, W + 80, H + 80], DEEP.foam, bright * 0.65, 2.1 + bright);
}

// ---------- the depth scale (output-pixel space) ----------

/**
 * Draw the depth scale and its readout. Everything is placed from deep-gauge.ts:
 * tick labels are right-aligned to the LEFT of the axis, the marker line and its
 * label sit to the RIGHT, so no two labels can ever share a column.
 */
function drawScale(g, metres, o = {}) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.textBaseline = "middle";
  g.textAlign = "right";

  // readout: the one big number for this shot
  if (o.readout) {
    g.textAlign = "center";
    g.font = "700 " + G.readoutFont + 'px "Playfair Display", Georgia, serif';
    g.fillStyle = "#ffffff";
    g.fillText(o.readout, G.readoutX, G.readoutY);
  }

  // the spine: one continuous axis from the sea surface to the deepest tick.
  // Without it the six tick dashes read as loose marks floating in the margin.
  g.beginPath();
  g.moveTo(G.x, G.top);
  g.lineTo(G.x, G.bottom);
  g.strokeStyle = "rgba(93, 109, 132, 0.6)";
  g.lineWidth = 1.5;
  g.stroke();

  // a short cap closes the top of the rule, so it does not stop in mid-air
  // above the first tick (the surface shot's marker sits on it)
  g.beginPath();
  g.moveTo(G.x, G.top);
  g.lineTo(G.x + G.tickLen * 0.7, G.top);
  g.stroke();

  // ticks
  for (const tick of G.ticks) {
    const active = tick.metres === metres;
    // The marker line already labels the active tick, and its label sits just
    // right of the axis. Printing both put "40 m 40 m" on the same row (v1's
    // collision), so the active tick's own label is skipped.
    if (active && o.marker !== false) continue;
    g.textAlign = "right";
    g.fillStyle = tick.metres < 1000 ? "#8fa4bd" : "#5d6d84";
    g.font = "700 " + G.tickFont + 'px "Playfair Display", Georgia, serif';
    g.fillText(tick.label, G.labelX, tick.y);
    g.beginPath();
    g.moveTo(G.x, tick.y);
    g.lineTo(G.x + G.tickLen, tick.y);
    g.strokeStyle = tick.metres < 1000 ? "#8fa4bd" : "#5d6d84";
    g.lineWidth = 1.6;
    g.stroke();
  }

  // marker: line across the axis, dot on it, label to the right
  if (o.marker !== false) {
    const y = gaugeY(metres);
    // Above the first tick (the surface) the marker rides the top of the axis.
    // Its label drops below the line so it cannot touch the readout above.
    const surface = metres < G.ticks[0].metres;
    g.beginPath();
    g.moveTo(G.x - 6 * G.unit, y);
    g.lineTo(G.x + G.tickLen + 22 * G.unit, y);
    g.strokeStyle = DEEP.gold;
    g.lineWidth = 2.2;
    g.stroke();

    g.fillStyle = DEEP.gold;
    g.beginPath();
    g.arc(G.x, y, G.markerR, 0, TAU);
    g.fill();
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.arc(G.x, y, G.markerR * 0.45, 0, TAU);
    g.fill();

    g.textAlign = "left";
    g.fillStyle = DEEP.gold;
    g.font = "700 " + G.markerFont + 'px "Playfair Display", Georgia, serif';
    g.fillText(o.markerLabel ?? tickText(metres), G.markerTextX, surface ? y + G.markerFont * 0.78 : y);
  }

  // optional mean line (the close)
  if (o.meanMetres) {
    const my = gaugeY(o.meanMetres);
    g.beginPath();
    g.moveTo(G.x, my);
    g.lineTo(G.x + 250 * G.unit, my);
    g.setLineDash([9 * G.unit, 6 * G.unit]);
    g.strokeStyle = DEEP.gold;
    g.lineWidth = 2;
    g.stroke();
    g.setLineDash([]);
    g.textAlign = "left";
    g.fillStyle = DEEP.gold;
    g.font = "700 " + G.markerFont + 'px "Playfair Display", Georgia, serif';
    g.fillText("3 700 m mean", G.x + 30 * G.unit, my - 17 * G.unit);
  }

  g.textAlign = "left";
  g.globalAlpha = 1;
}

/** Metres -> output y on the axis, on the same log interpolation as the ticks. */
function gaugeY(metres) {
  const ticks = G.ticks;
  // Above the first tick (0 m at the surface) the marker rides the top of the
  // axis. Clamping it onto the 40 m tick put "0 m" and "40 m" on one row.
  if (metres < ticks[0].metres) return G.top;
  if (metres >= ticks[ticks.length - 1].metres) return ticks[ticks.length - 1].y;
  for (let i = 0; i < ticks.length - 1; i++) {
    const a = ticks[i];
    const b = ticks[i + 1];
    if (metres >= a.metres && metres <= b.metres) {
      const u = (Math.log10(metres) - Math.log10(a.metres)) / (Math.log10(b.metres) - Math.log10(a.metres));
      return a.y + u * (b.y - a.y);
    }
  }
  return ticks[ticks.length - 1].y;
}

/** "828 m" / "10 935 m", with a thin space in thousands as the spec does. */
function tickText(metres) {
  const n = Math.round(metres);
  return (n >= 1000 ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ") : String(n)) + " m";
}

// ---------- subjects ----------

/** A soft sunlit halo behind a subject so it separates from the water. */
function glow(g, x, y, r0, r1, col, a) {
  const grad = g.createRadialGradient(x, y, r0, x, y, r1);
  grad.addColorStop(0, css(col, a));
  grad.addColorStop(1, css(col, 0));
  g.fillStyle = grad;
  g.beginPath();
  g.arc(x, y, r1, 0, TAU);
  g.fill();
}

/** A diver in profile, finning down-left: helmet, tank, BC, arm, legs. */
function diverFigure(g, x, y, s, rot, t) {
  const m = mat(x, y, rot, s / 100);
  const T = (p) => xf(p, m);
  const L = DEEP_LIGHT;
  const flick = 0.03 * Math.sin(on2(t) * 1.7);

  // tank on the back (up-right of the torso)
  cels(
    g,
    T(rough([[-6, -46], [16, -50], [22, -6], [2, -2]], 1.1, 71, 5)),
    { base: "#3c4655", sh: "#242d39", sw: 1.4, L, line: DEEP.ink, lw: 2, seed: 71 },
  );
  // valve
  cels(g, T(rough([[-2, -50], [8, -52], [9, -44], [0, -43]], 0.6, 72, 4)), {
    base: "#8c949e", sh: "#5d656f", sw: 1, L, line: DEEP.ink, lw: 1.4, seed: 72,
  });

  // torso: chest forward (left), back rounded
  const torso = T(
    rough(
      [
        [-34, -26], [-14, -34], [14, -22], [18, 16],
        [-6, 26], [-30, 14], [-36, -4],
      ],
      1.6,
      73,
      6,
    ),
  );
  cels(g, torso, {
    base: DEEP.subject, sh: DEEP.subjectSh, sw: 2.2, L, line: DEEP.ink, lw: 2.4, seed: 73,
    rim: DEEP.rim, rw: 1.2, rimA: 0.48,
  });

  // BC straps
  seam(g, T([[-30, -18], [8, -6]]), 2.4, "#121822", 74, 0.75);
  seam(g, T([[-26, 2], [8, 12]]), 2.2, "#121822", 75, 0.6);

  // head + mask
  const head = T(catmull([[-44, -30], [-58, -22], [-56, -4], [-42, 2], [-32, -12]], true, 4));
  cels(g, head, { base: "#39434f", sh: "#202832", sw: 1.6, L, line: DEEP.ink, lw: 2, seed: 76 });
  // faceplate catching light
  g.fillStyle = css("#cfeafe", 0.55);
  g.beginPath();
  const plate = T([[-52, -20], [-44, -24], [-40, -12], [-48, -8]]);
  path(g, plate);
  g.fill();

  // arms: one forward, one tucked
  cels(g, T(capsule([-30, -16], [-64, -2], 15, 11, 3)), {
    base: DEEP.subjectSh, sh: DEEP.subject, sw: 1.2, L, line: DEEP.ink, lw: 1.8, rim: DEEP.rim, rw: 1, rimA: 0.3, seed: 77,
  });
  cels(g, T(capsule([-24, -8], [-48, 16], 13, 10, -2)), {
    base: DEEP.subjectSh, sh: DEEP.subject, sw: 1.2, L, line: DEEP.ink, lw: 1.8, rim: DEEP.rim, rw: 1, rimA: 0.3, seed: 78,
  });

  // legs, finning (slow kick, snapped on twos)
  const kick = 0.16 * Math.sin(on2(t) * 1.9 + flick);
  cels(g, T(capsule([-8, 22], [30, 44 + 10 * kick], 17, 12, 2)), {
    base: DEEP.subjectSh, sh: DEEP.subject, sw: 1.1, L, line: DEEP.ink, lw: 1.9, rim: DEEP.rim, rw: 1, rimA: 0.3, seed: 79,
  });
  cels(g, T(capsule([-14, 16], [22, 56 - 8 * kick], 15, 11, -2)), {
    base: DEEP.subject, sh: DEEP.subjectSh, sw: 1.1, L, line: DEEP.ink, lw: 1.9, rim: DEEP.rim, rw: 1, rimA: 0.3, seed: 80,
  });
  // fins
  const fin1 = T(rough([[28, 40 + 10 * kick], [58, 46 + 12 * kick], [56, 60 + 12 * kick], [26, 54 + 10 * kick]], 1.2, 81, 5));
  const fin2 = T(rough([[20, 52 - 8 * kick], [52, 62 - 10 * kick], [48, 76 - 10 * kick], [18, 66 - 8 * kick]], 1.2, 82, 5));
  cels(g, fin1, { base: "#222b37", sh: "#2f3945", sw: 1, L, line: DEEP.ink, lw: 1.6, seed: 81 });
  cels(g, fin2, { base: "#1d2531", sh: "#2a333f", sw: 1, L, line: DEEP.ink, lw: 1.6, seed: 82 });

  // exhaust bubbles, rising in the diver's wake
  for (let i = 0; i < 10; i++) {
    const h = hash(i, 91);
    const age = ((on2(t) * 2.2 + h * 3) % 3) / 3;
    const bx = -50 - age * 26 + (h - 0.5) * 22;
    const by = -34 - age * 120;
    const ba = (1 - age) * 0.8;
    const p = T([[bx, by]]);
    g.fillStyle = css(DEEP.foam, ba);
    g.beginPath();
    g.arc(p[0][0], p[0][1], (1.6 + h * 2.4) * (s / 100), 0, TAU);
    g.fill();
  }
}

/** A submersible lamp: hard light cone cutting into black water. */
function lampCone(g, x, y, angle, len, spread, a) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  const grad = g.createLinearGradient(0, 0, len, 0);
  grad.addColorStop(0, css(DEEP.lamp, a));
  grad.addColorStop(0.35, css(DEEP.lamp, a * 0.42));
  grad.addColorStop(1, css(DEEP.lamp, 0));
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(len, -Math.tan(spread) * len);
  g.lineTo(len, Math.tan(spread) * len);
  g.closePath();
  g.fill();
  g.restore();
}

/** The Burj Khalifa, head down: stepped setbacks, spire pointing at the floor. */
function towerFigure(g, x, y, s, rot, t) {
  const m = mat(x, y, rot, s / 100);
  const T = (p) => xf(p, m);
  const L = DEEP_LIGHT;
  const lit = 0.55 + 0.45 * Math.sin(on2(t) * 0.8);

  // A real tower is slender: the Burj is ~828 m tall and ~50 m wide, so even
  // drawn head-down it needs a height:width of roughly 8:1 at the shaft.
  // v1 drew a wide triangle, which read as a funnel, not a building. The shape
  // below is a wall/ledge profile: each setback holds its width, then steps in
  // at a ledge. A plain polyline through the widths reads as a smooth wedge.
  // Head-down: the base is at -190, the spire points to +138.
  const levels = [
    [-190, 36], [-148, 31], [-106, 26], [-64, 21], [-22, 16], [20, 11],
  ];
  const halfAt = (yy) => {
    let w = levels[0][1];
    for (const [sy, sw] of levels) if (yy >= sy) w = sw;
    return w;
  };
  const right = [];
  for (let i = 0; i < levels.length; i++) {
    const [y0, ww] = levels[i];
    const y1 = i + 1 < levels.length ? levels[i + 1][0] : 22;
    right.push([ww, y0], [ww, y1]);
    if (i + 1 < levels.length) right.push([levels[i + 1][1], y1]);
  }
  // de-duplicate the ledge corners; rough() displaces along vertex normals and
  // a zero-length edge produces a spike
  const uniq = (pts) => pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
  const spire = [[9, 44], [6, 72], [3.5, 98], [1.6, 120], [0, 138]];
  const left = [...uniq(right), ...spire].reverse().map(([ww, yy]) => [-ww, yy]);
  const sil = T(
    rough(uniq([...right, ...spire, ...left]), 0.5, 101, 5),
  );
  cels(g, sil, {
    base: "#2b3a4a", sh: "#1b2733", sw: 2.4, L, line: DEEP.ink, lw: 2.4, seed: 101,
    rim: DEEP.rim, rw: 1.4, rimA: 0.42,
  });

  // a shadow line on each setback ledge, so the steps read at 9:16 as well
  for (let i = 1; i < levels.length; i++) {
    const ww = levels[i - 1][1];
    seam(g, T([[-ww, levels[i][0]], [ww, levels[i][0]]]), 1.8, "#0e1620", 102 + i, 0.55);
  }
  // the three wings, as vertical seams down the shaft
  seam(g, T([[-11, -184], [-8, 26]]), 1.4, "#101a26", 108, 0.45);
  seam(g, T([[11, -184], [8, 26]]), 1.4, "#101a26", 109, 0.45);

  // window grid, dim and cool; widths follow the current setback
  for (let i = 0; i < 54; i++) {
    const h1 = hash(i, 111);
    const h2 = hash(i, 112);
    const yy = -186 + h1 * 196;
    const ww = (halfAt(yy) - 2.5) * (2 * h2 - 1);
    const a = (yy > -80 ? 0.55 : 0.3) * lit;
    g.fillStyle = css("#bcd8f4", a);
    g.fillRect(T([[ww, yy]])[0][0] - 1.4, T([[ww, yy]])[0][1] - 1.4, 2.8, 4.4);
  }

  // crown at the inverted base: one inked rim, not another wedge
  seam(g, T([[-36, -190], [36, -190]]), 2.2, "#0e1620", 113, 0.6);
}

/** The Titanic in profile: hull, four funnels, superstructure, listing slightly. */
function linerFigure(g, x, y, s, rot, t) {
  const m = mat(x, y, rot, s / 100);
  const T = (p) => xf(p, m);
  const L = DEEP_LIGHT;

  // hull: bow left, stern right, keel sagging
  const hull = T(
    rough(
      [
        [-210, -30], [-176, -36], [-50, -36], [126, -34],
        [194, -27], [204, 5], [172, 27], [34, 32],
        [-126, 30], [-198, 14],
      ],
      1.5,
      121,
      7,
    ),
  );
  cels(g, hull, {
    base: "#2a323c", sh: "#1a2029", sw: 4, L, line: DEEP.ink, lw: 2.4, seed: 121,
    rim: DEEP.rim, rw: 1.4, rimA: 0.22,
  });

  // boot topping / waterline
  seam(g, T([[-200, 11], [200, 10]]), 3, "#4a3a30", 122, 0.5);

  // superstructure: two decks of white-ish cabins
  cels(g, T(rough([[-146, -54], [140, -55], [143, -36], [-148, -36]], 1, 123, 6)), {
    base: "#48525f", sh: "#2d3540", sw: 2, L, line: DEEP.ink, lw: 1.8, seed: 123,
  });
  cels(g, T(rough([[-98, -66], [100, -67], [102, -53], [-100, -53]], 0.9, 124, 6)), {
    base: "#525d6b", sh: "#333c47", sw: 1.8, L, line: DEEP.ink, lw: 1.6, seed: 124,
  });

  // four funnels, raked back
  for (let i = 0; i < 4; i++) {
    const fx = -88 + i * 56;
    const f = T(rough([[fx - 12, -78], [fx + 11, -78], [fx + 16, -66], [fx - 17, -66]], 0.7, 130 + i, 4));
    cels(g, f, {
      base: i === 3 ? "#4a3a30" : "#3b434f",
      sh: "#232a33",
      sw: 1.6,
      L,
      line: DEEP.ink,
      lw: 1.6,
      seed: 130 + i,
    });
    // cap band
    seam(g, T([[fx - 13, -76], [fx + 12, -76]]), 2.2, "#6b7787", 140 + i, 0.5);
  }

  // portholes and deck rail
  for (let i = 0; i < 22; i++) {
    const px = -188 + i * 17;
    g.fillStyle = css("#7f95ab", 0.45);
    const p = T([[px, -20]]);
    g.beginPath();
    g.arc(p[0][0], p[0][1], 1.6 * (s / 100), 0, TAU);
    g.fill();
  }
  seam(g, T([[-200, -38], [196, -39]]), 1.6, "#151b23", 150, 0.55);

  // debris on the silt below
  for (let i = 0; i < 9; i++) {
    const h = hash(i, 151);
    const dx = -200 + h * 400;
    const dy = 50 + hash(i, 152) * 16;
    g.fillStyle = css("#22282f", 0.75);
    g.beginPath();
    g.ellipse(T([[dx, dy]])[0][0], T([[dx, dy]])[0][1], (7 + h * 14) * (s / 100), (2 + h * 4) * (s / 100), (h - 0.5) * 1.2, 0, TAU);
    g.fill();
  }
}

/**
 * Everest, inverted: the base is at the top of the frame and the summit points
 * down. The silhouette is one simple polygon (base edge, right flank, apex, left
 * flank), and the snow cap is generated by insetting the same flank function, so
 * the snow can never stick out past the rock.
 */
function peakFigure(g, x, y, s, rot, t) {
  const m = mat(x, y, rot, s / 100);
  const T = (p) => xf(p, m);
  const L = DEEP_LIGHT;

  const baseY = -150;
  const apexY = 196;
  // Ridge profile: broad base, a shoulder shelf, then a steep summit cone. The
  // uneven knots are what make it read as rock rather than a funnel.
  const FLANK = [
    [-150, 148],
    [-132, 146],
    [-120, 120],
    [-104, 124],
    [-88, 100],
    [-72, 88],
    [-58, 92],
    [-42, 70],
    [-26, 58],
    [-10, 40],
    [10, 34],
    [34, 26],
    [60, 18],
    [92, 12],
    [124, 7],
    [196, 0],
  ];
  const halfAt = (yy) => {
    if (yy <= FLANK[0][0]) return FLANK[0][1];
    if (yy >= FLANK[FLANK.length - 1][0]) return 0;
    for (let i = 1; i < FLANK.length; i++) {
      const [y1, w1] = FLANK[i];
      if (yy <= y1) {
        const [y0, w0] = FLANK[i - 1];
        return lerp(w0, w1, (yy - y0) / (y1 - y0));
      }
    }
    return 0;
  };

  // rock silhouette
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const u = i / 10;
    const px = lerp(-148, 148, u);
    pts.push(T([[px, baseY + (n1(i * 2.1, 181) - 0.5) * 9]])[0]);
  }
  for (let i = 1; i < FLANK.length; i++) {
    const [yy] = FLANK[i];
    pts.push(T([[halfAt(yy), yy]])[0]);
  }
  for (let i = FLANK.length - 2; i >= 1; i--) {
    const [yy] = FLANK[i];
    pts.push(T([[-halfAt(yy), yy]])[0]);
  }

  cels(g, pts, {
    base: "#2f3947", sh: "#1a222c", sw: 5, L, line: DEEP.ink, lw: 2.6, seed: 181,
    rim: DEEP.rim, rw: 1.6, rimA: 0.34,
  });

  // ridge lines: the flanks of a real mountain are faceted, not one smooth
  // wedge. These read as the West Ridge / Southeast Ridge converging on the
  // summit, and break up the flat silhouette.
  for (let i = 0; i < 4; i++) {
    const h = hash(i, 193);
    const side = i % 2 === 0 ? -1 : 1;
    const yTop = baseY + 10 + h * 30;
    const wTop = halfAt(yTop) * (0.3 + h * 0.35);
    // a ridge running from a point on the base down toward the summit
    const ctrl = [];
    for (let s = 0; s <= 6; s++) {
      const u = s / 6;
      const yy = lerp(yTop, apexY - 20, u);
      const xx = side * lerp(wTop, 10, Math.pow(u, 1.6));
      ctrl.push(...T([[xx, yy]]));
    }
    seam(g, ctrl, 2.4 * (1 - h * 0.4), "#1a222c", 194 + i, 0.55);
  }

  // a lit face on the light side, so the rock has form
  g.save();
  path(g, pts);
  g.clip();
  const litGrad = g.createLinearGradient(...T([[-148, baseY]])[0], ...T([[40, apexY]])[0]);
  litGrad.addColorStop(0, "rgba(150,180,205,0.16)");
  litGrad.addColorStop(0.6, "rgba(150,180,205,0.05)");
  litGrad.addColorStop(1, "rgba(150,180,205,0)");
  g.fillStyle = litGrad;
  g.fillRect(...T([[-200, baseY - 20]])[0], 400, 520);
  g.restore();

  // snow: painted inside a clip of the rock silhouette, above a ragged snowline.
  // Clipping means the snow can never stick out past the rock or leave a gap.
  const snowline = -6;
  g.save();
  path(g, pts);
  g.clip();
  g.beginPath();
  g.moveTo(...T([[-400, snowline]])[0]);
  for (let xx = -400; xx <= 400; xx += 40) {
    const wob = 14 * n1(xx / 90, 191) + 7 * n1(xx / 34, 192);
    g.lineTo(...T([[xx, snowline + wob]])[0]);
  }
  g.lineTo(...T([[400, snowline + 40]])[0]);
  g.lineTo(...T([[400, 400]])[0]);
  g.lineTo(...T([[-400, 400]])[0]);
  g.closePath();
  const snowGrad = g.createLinearGradient(...T([[0, snowline]])[0], ...T([[0, apexY]])[0]);
  snowGrad.addColorStop(0, "#9fb2c2");
  snowGrad.addColorStop(0.55, "#bccbd8");
  snowGrad.addColorStop(1, "#dbe6ef");
  g.fillStyle = snowGrad;
  g.fill();
  // shadow side of the snow, so the cap has form instead of one flat white wedge
  const snowShade = g.createLinearGradient(...T([[-20, snowline + 30]])[0], ...T([[120, apexY - 10]])[0]);
  snowShade.addColorStop(0, "rgba(22,36,52,0)");
  snowShade.addColorStop(1, "rgba(22,36,52,0.34)");
  g.fillStyle = snowShade;
  g.fillRect(...T([[-400, snowline - 10]])[0], 800, 520);
  g.restore();

  // exposed rock ribs through the snow, so the cap is not one flat shape
  for (let i = 0; i < 9; i++) {
    const h = hash(i, 188);
    const side = i % 2 === 0 ? -1 : 1;
    const yA = snowline + 18 + h * 88;
    const yB = yA + 34;
    if (yB >= apexY - 14) continue;
    g.save();
    path(g, pts);
    g.clip();
    seam(g, [
      ...T([[side * halfAt(yA) * 0.66, yA]]),
      ...T([[side * halfAt(yB) * 0.38, yB]]),
    ], 2.4, "#64788c", 189 + i, 0.5);
    g.restore();
  }
}

/** The trench: two walls converging on a silt floor, with a lander and its lamp. */
function trenchFigure(g, x, y, s, t) {
  const L = DEEP_LIGHT;
  // left wall
  const lw = [[-OV, -160], [430, -60], [566, 190], [524, H + OV], [-OV, H + OV]];
  cels(g, rough(lw, 4, 171, 10), {
    base: "#141b24", sh: "#0c1118", sw: 5, L, line: DEEP.ink, lw: 2.4, seed: 171,
  });
  // right wall
  const rw = [[W + OV, -160], [1490, -70], [1362, 210], [1394, H + OV], [W + OV, H + OV]];
  cels(g, rough(rw, 4, 172, 10), {
    base: "#121921", sh: "#0a0f15", sw: 5, L, line: DEEP.ink, lw: 2.4, seed: 172,
  });

  // floor: kept above the caption band so the lander reads, not the words
  const floorPts = [[380, 600], [700, 634], [964, 648], [1240, 630], [1540, 604], [1540, H + OV], [380, H + OV]];
  cels(g, rough(floorPts, 2.4, 173, 8), {
    base: "#1d232b", sh: "#141a21", sw: 2, L, line: DEEP.ink, lw: 2, seed: 173,
  });

  // a small science lander on the floor, lamp on. The beam goes down first so
  // its hot core cannot wash out the body that emits it (the white box defect).
  const lx = x;
  const ly = 592;
  lampCone(g, lx - 34, ly - 42, -0.62 + 0.06 * Math.sin(on2(t) * 1.4), 420, 0.22, 0.16);
  glow(g, lx - 34, ly - 44, 2, 44, DEEP.lamp, 0.4);
  g.fillStyle = css(DEEP.lampCore, 0.95);
  g.beginPath();
  g.arc(lx - 34, ly - 44, 3.4, 0, TAU);
  g.fill();

  cels(g, rough([[lx - 54, ly - 44], [lx + 54, ly - 44], [lx + 46, ly + 16], [lx - 46, ly + 16]], 1.4, 174, 6), {
    base: "#37414e", sh: "#222a34", sw: 1.6, L, line: DEEP.ink, lw: 1.8, seed: 174,
  });
  // top hatch and instrument box, so the body is not a plain slab
  cels(g, rough([[lx - 22, ly - 52], [lx + 4, ly - 52], [lx + 4, ly - 42], [lx - 22, ly - 42]], 0.8, 179, 4), {
    base: "#46515f", sh: "#2a333e", sw: 1, L, line: DEEP.ink, lw: 1.4, seed: 179,
  });
  g.fillStyle = css("#8fb6cf", 0.5);
  g.fillRect(lx + 12, ly - 32, 18, 7);
  for (let k = 0; k < 3; k++) {
    const legX = lx - 40 + k * 40;
    seam(g, [[legX, ly + 14], [legX + (k - 1) * 12, ly + 44]], 2.4, "#0d1319", 175 + k, 0.9);
  }

  // silt drifting off the floor
  for (let i = 0; i < 22; i++) {
    const h = hash(i, 176);
    const hx = 420 + h * 1100;
    g.fillStyle = css(DEEP.silt, 0.35 + 0.3 * hash(i, 177));
    g.beginPath();
    g.ellipse(hx, 648 + hash(i, 178) * 90, 20 + h * 60, 3 + h * 5, 0, 0, TAU);
    g.fill();
  }
}

// ================= shots =================

// ---------- S0: surface — the hook. Light from above, first bubbles. ----------
shot("surface", shotAt("surface").from, shotAt("surface").to, () => {
  const r = RNG(301);
  const back = makePlate(-OV, -OV, W + 2 * OV, H + 2 * OV, 1.1, (g) => {
    const x0 = -OV, y0 = -OV, w = W + 2 * OV, h = H + 2 * OV;
    const pal = waterAt(0);
    const gr = g.createLinearGradient(0, y0, 0, y0 + h);
    gr.addColorStop(0, "#a7d8ea");
    gr.addColorStop(0.18, pal.top);
    gr.addColorStop(0.52, pal.mid);
    gr.addColorStop(0.78, mixHex(pal.mid, pal.low, 0.6));
    gr.addColorStop(1, pal.low);
    g.fillStyle = gr;
    g.fillRect(x0, y0, w, h);

    // the underside of the surface: bright caustic pools, painted. Washes run
    // horizontally, the way light lies on water; the earlier vertical dabs read
    // as pale smears on a flat card.
    const rect = [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]];
    paintRegion(g, rect, pal.top, r, {
      noBase: true,
      size: 78, dens: 0.22, stretch: 4.6, a: 0.045, var: 11,
      colAt: (x, y, rr) => jit(stopsAt([[y0, "#cdeef8"], [y0 + 320, pal.top], [y0 + h, pal.low]], y), rr, 9),
      ang: 0, angVar: 0.045,
    });

    // caustics: small soft ellipses of light crawling across the surface band.
    // They fade with depth so the band has a soft lower edge instead of a rim.
    for (let i = 0; i < 34; i++) {
      const h1 = hash(i, 302);
      const cx = x0 + h1 * w;
      const cy = y0 + 120 + hash(i, 303) * 300;
      const fade = clamp(1 - (cy - y0 - 120) / 340);
      const rx = 34 + h1 * 66;
      const ry = 4 + h1 * 6;
      g.fillStyle = css(DEEP.sun, (0.04 + 0.06 * hash(i, 304)) * fade);
      g.beginPath();
      g.ellipse(cx, cy, rx, ry, (h1 - 0.5) * 0.4, 0, TAU);
      g.fill();
    }

    // the underside of the surface: a soft pool of light where the hull sits.
    // hazeBand is bristles with no hard edge, so it reads as light in water,
    // not as a seam across the plate.
    const surfTop = y0 + 400;
    hazeBand(g, x0, x0 + w, surfTop + 66, 90, "#f2fdff", 0.16, r);
    hazeBand(g, x0, x0 + w, surfTop + 40, 220, "#dff4fb", 0.14, r);

    // light falling through the surface: a narrow fan from just above the frame
    const fan = rayFan(420, 16, 307, DEEP.sun);
    g.save();
    g.globalCompositeOperation = "screen";
    g.globalAlpha = 0.3;
    g.drawImage(fan, 520 - 420, -300 - 420, 840, 840);
    g.restore();

    paperOver(g, w, h, 0.26);
  });
  return { back };
}, (g, local, t, S) => {
  const dur = Math.max(0.001, shotAt("surface").to - shotAt("surface").from);
  g.save();
  deepCam(g, lerp(1, 1.02, E.io2(local / dur)));
  plateDraw(g, S.back);

  // bubbles from the splash cue
  const u = seg(t, CUE_SPLASH, CUE_SPLASH + 2.4);
  if (u > 0 && u < 1) {
    for (let i = 0; i < 18; i++) {
      const h = hash(i, 311);
      const bu = seg(u + h * 0.5, 0, 1);
      const bx = 960 + (h - 0.5) * 300;
      const by = 470 - bu * 300;
      g.fillStyle = css(DEEP.foam, (1 - bu) * 0.85);
      g.beginPath();
      g.arc(bx, by, 2 + h * 4.5, 0, TAU);
      g.fill();
    }
  }
  snow(g, t, 312, 0, 16);

  // A small sailboat at the surface: hull, wheelhouse, mast and sail. The old
  // four-point hull read as a black bar; a cabin and rig make it a boat at a
  // glance, and the pale sail gives the hook one legible shape.
  const bob = 2.2 * Math.sin(on2(t) * 1.1);
  g.save();
  g.translate(960, 300);
  g.scale(0.86, 0.86);
  g.translate(-960, -300);
  g.translate(0, bob);

  // sail first, so the mast and hull sit in front of it
  cels(g, rough([[1014, 220], [1014, 266], [960, 260]], 0.7, 315, 5), {
    base: "#e8eef2", sh: "#c6d4dd", sw: 1.2, L: DEEP_LIGHT, line: DEEP.ink, lw: 1.5, seed: 315, rimA: 0.2,
  });
  // mast + pennant
  seam(g, [[1014, 268], [1014, 216]], 2.2, "#121a22", 316, 0.9);
  g.fillStyle = css(DEEP.bone, 0.85);
  g.beginPath();
  g.moveTo(1014, 216);
  g.lineTo(1032, 221);
  g.lineTo(1014, 226);
  g.closePath();
  g.fill();

  // wheelhouse
  cels(g, rough([[948, 292], [954, 274], [1002, 272], [1008, 290]], 0.5, 317, 5), {
    base: "#2c3947", sh: "#1b242d", sw: 1.2, L: DEEP_LIGHT, line: DEEP.ink, lw: 1.5, seed: 317,
  });
  g.fillStyle = css("#bcd8f4", 0.5);
  g.fillRect(960, 279, 13, 7);
  g.fillRect(980, 278, 13, 7);

  // hull: pointed bow right, curved keel line, narrow transom left
  cels(g, rough([[836, 298], [900, 289], [970, 286], [1030, 288], [1088, 298], [1052, 311], [1000, 321], [950, 327], [896, 322], [852, 311]], 0.6, 313, 6), {
    base: "#33414f", sh: "#1e2830", sw: 1.4, L: DEEP_LIGHT, line: DEEP.ink, lw: 1.7, seed: 313,
  });
  seam(g, [[842, 301], [1082, 300]], 1.6, "#121820", 314, 0.5);

  // keel fin (deep, midship) and rudder (small, aft): tapered blades, because
  // the old two rectangles read as legs under a barge.
  cels(g, [[942, 322], [954, 323], [948, 352], [940, 344]], {
    base: "#1a222d", sh: "#111820", sw: 1, L: DEEP_LIGHT, line: DEEP.ink, lw: 1.2, seed: 318,
  });
  cels(g, [[872, 317], [880, 318], [884, 338], [876, 334]], {
    base: "#1a222d", sh: "#111820", sw: 1, L: DEEP_LIGHT, line: DEEP.ink, lw: 1.2, seed: 319,
  });
  g.restore();
  g.restore();

  drawScale(g, 0, { readout: "SEA LEVEL", markerLabel: "0 m" });
}, { in: { type: "cut", dur: 0 } });

// ---------- S1: 40 m — a diver. ----------
shot("stop-1", shotAt("stop-1").from, shotAt("stop-1").to, () => {
  const back = plateWater(40, 401);
  return { back };
}, (g, local, t, S) => {
  const dur = Math.max(0.001, shotAt("stop-1").to - shotAt("stop-1").from);
  const u = E.io2(local / dur);
  g.save();
  deepCam(g, lerp(1, 1.03, u));
  plateDraw(g, S.back);
  glow(g, 960, 400, 20, 230, DEEP.sun, 0.16);
  diverFigure(g, 960, 430, 150, -0.06 + 0.03 * Math.sin(on2(t) * 1.3), t);
  snow(g, t, 402, 40, 26);
  g.restore();
  drawScale(g, 40, { readout: "40 m" });
}, { in: { type: "dissolve", dur: 0.45 } });

// ---------- S2: 332 m — the deepest dive, torchlight in the dark. ----------
shot("stop-2", shotAt("stop-2").from, shotAt("stop-2").to, () => {
  const back = plateWater(332, 411, { shafts: true, bands: 6 });
  return { back };
}, (g, local, t, S) => {
  const dur = Math.max(0.001, shotAt("stop-2").to - shotAt("stop-2").from);
  const u = E.io2(local / dur);
  g.save();
  deepCam(g, lerp(1, 1.035, u));
  plateDraw(g, S.back);
  // a thin last shaft of daylight from the surface, almost gone
  g.save();
  g.globalCompositeOperation = "screen";
  g.globalAlpha = 0.1;
  const beam = g.createLinearGradient(760, 60, 1080, 620);
  beam.addColorStop(0, css("#bfe6f5", 0.7));
  beam.addColorStop(1, css("#bfe6f5", 0));
  g.fillStyle = beam;
  g.beginPath();
  g.moveTo(760, -200);
  g.lineTo(900, -200);
  g.lineTo(1120, 620);
  g.lineTo(960, 620);
  g.closePath();
  g.fill();
  g.restore();

  // torch cone from the diver's hand
  const torchA = -0.62 + 0.05 * Math.sin(on2(t) * 0.9);
  lampCone(g, 900, 452, torchA, 430, 0.22, 0.2);
  diverFigure(g, 990, 430, 144, 0.04, t);
  snow(g, t, 412, 332, 20);
  g.restore();
  drawScale(g, 332, { readout: "332 m" });
}, { in: { type: "dissolve", dur: 0.45 } });

// ---------- S3: 828 m — the Burj Khalifa, head down. ----------
shot("stop-3", shotAt("stop-3").from, shotAt("stop-3").to, () => {
  const back = plateWater(828, 421, { shafts: false, bands: 5 });
  return { back };
}, (g, local, t, S) => {
  const dur = Math.max(0.001, shotAt("stop-3").to - shotAt("stop-3").from);
  const u = E.io2(local / dur);
  g.save();
  deepCam(g, lerp(1, 1.04, u));
  plateDraw(g, S.back);
  glow(g, 960, 400, 30, 330, "#7fb4d8", 0.13);
  towerFigure(g, 960, 400, 132, -0.05, t);
  snow(g, t, 422, 828, 16);
  g.restore();
  drawScale(g, 828, { readout: "828 m" });
}, { in: { type: "dissolve", dur: 0.5 } });

// ---------- S4: 3 800 m — the Titanic. ----------
shot("stop-4", shotAt("stop-4").from, shotAt("stop-4").to, () => {
  const back = plateWater(3800, 431, { shafts: false, bands: 4 });
  return { back };
}, (g, local, t, S) => {
  const dur = Math.max(0.001, shotAt("stop-4").to - shotAt("stop-4").from);
  const u = E.io2(local / dur);
  g.save();
  deepCam(g, lerp(1, 1.025, u));
  plateDraw(g, S.back);
  // Silt floor under the wreck: a far swell, a near swell and debris. One flat
  // polygon read as a grey slab across the bottom of the frame.
  const floorTop = (xx) => 600 + 26 * n1(xx / 240, 432);
  const swell = (xx) => 648 + 36 * n1(xx / 190, 434);
  g.fillStyle = css("#121820", 0.5);
  g.beginPath();
  g.moveTo(-OV, 560);
  for (let xx = -OV; xx <= W + OV; xx += 60) g.lineTo(xx, swell(xx));
  g.lineTo(W + OV, H + OV);
  g.lineTo(-OV, H + OV);
  g.closePath();
  g.fill();
  g.fillStyle = css("#1b222c", 0.85);
  g.beginPath();
  g.moveTo(-OV, 600);
  for (let xx = -OV; xx <= W + OV; xx += 50) g.lineTo(xx, floorTop(xx));
  g.lineTo(W + OV, H + OV);
  g.lineTo(-OV, H + OV);
  g.closePath();
  g.fill();
  // a lit crest where the silt meets the wreck's shadow
  hazeBand(g, -OV, W + OV, 614, 24, "#3b556e", 0.14, RNG(435));
  // debris: small stones and a fallen plate, so the floor has scale
  for (let i = 0; i < 16; i++) {
    const h = hash(i, 436);
    const dx = 120 + h * 1680;
    const dy = floorTop(dx) + 14 + hash(i, 437) * 40;
    g.fillStyle = css(i % 3 === 0 ? "#2a3441" : "#0e141b", 0.7);
    g.beginPath();
    g.ellipse(dx, dy, 8 + h * 18, 3 + h * 5, (h - 0.5) * 0.5, 0, TAU);
    g.fill();
  }

  glow(g, 960, 500, 40, 380, "#6f9dc4", 0.12);
  // Scale is bounded by the crop: the 9:16 window is 607.5 art units wide, so a
  // subject centred at 960 can be at most ~250 units each side. The liner's hull
  // is 210 wide at scale 100, so 112 is the largest that fits without clipping.
  // y 548 puts the keel on the silt (floor top ~600) instead of floating.
  linerFigure(g, 960, 548, 112, 0.045, t);
  // silt kicked up where the hull meets the floor, so the wreck sits in it
  for (let i = 0; i < 7; i++) {
    const h = hash(i, 438);
    g.fillStyle = css("#2b3442", 0.2 + h * 0.12);
    g.beginPath();
    g.ellipse(760 + h * 400, 580 + hash(i, 439) * 18, 40 + h * 60, 6 + h * 7, 0, 0, TAU);
    g.fill();
  }
  snow(g, t, 433, 3800, 14);
  g.restore();
  drawScale(g, 3800, { readout: "3 800 m" });
}, { in: { type: "dip", dur: 0.6, color: "#000000" } });

// ---------- S5: 8 849 m — Everest, inverted. ----------
shot("stop-5", shotAt("stop-5").from, shotAt("stop-5").to, () => {
  const back = plateWater(8849, 441, { shafts: false, bands: 4 });
  return { back };
}, (g, local, t, S) => {
  const dur = Math.max(0.001, shotAt("stop-5").to - shotAt("stop-5").from);
  const u = E.io2(local / dur);
  g.save();
  deepCam(g, lerp(1, 1.03, u));
  plateDraw(g, S.back);
  glow(g, 960, 410, 30, 330, "#7ea8c8", 0.11);
  peakFigure(g, 960, 400, 104, 0.02, t);
  snow(g, t, 442, 8849, 11);
  g.restore();
  drawScale(g, 8849, { readout: "8 849 m" });
}, { in: { type: "dissolve", dur: 0.5 } });

// ---------- S6: 10 935 m — the Challenger Deep. ----------
shot("stop-6", shotAt("stop-6").from, shotAt("stop-6").to, () => {
  const back = plateWater(10935, 451, { shafts: false, bands: 3 });
  return { back };
}, (g, local, t, S) => {
  const dur = Math.max(0.001, shotAt("stop-6").to - shotAt("stop-6").from);
  const u = E.io2(local / dur);
  g.save();
  deepCam(g, lerp(1, 1.02, u));
  plateDraw(g, S.back);
  trenchFigure(g, 960, 0, 1, t);
  snow(g, t, 452, 10935, 9);
  g.restore();
  drawScale(g, 10935, { readout: "10 935 m" });
}, { in: { type: "dissolve", dur: 0.6 } });

// ---------- S7: column — the close. Whole column, six ticks, mean line. ----------
shot("column", shotAt("column").from, shotAt("column").to, () => {
  const r = RNG(461);
  const pal = waterAt(3700);
  const back = makePlate(-OV, -OV, W + 2 * OV, H + 2 * OV, 1.1, (g) => {
    const x0 = -OV, y0 = -OV, w = W + 2 * OV, h = H + 2 * OV;
    // the whole column, painted as one continuous wash: surface light at the
    // top, black at the floor. No banding — v1's painted strata read as stripes.
    const gr = g.createLinearGradient(0, y0, 0, y0 + h);
    gr.addColorStop(0, "#8dc5df");
    gr.addColorStop(0.1, "#4a90c2");
    gr.addColorStop(0.24, "#2a6a97");
    gr.addColorStop(0.42, "#1a4a70");
    gr.addColorStop(0.62, "#123350");
    gr.addColorStop(0.82, "#0a1c2e");
    gr.addColorStop(1, "#050c16");
    g.fillStyle = gr;
    g.fillRect(x0, y0, w, h);

    const rect = [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]];
    paintRegion(g, rect, pal.mid, r, {
      size: 46, dens: 0.22, stretch: 3.2, a: 0.04, var: 8, ang: Math.PI / 2, angVar: 0.05,
      colAt: (x, y, rr) =>
        jit(stopsAt([[y0, "#8dc5df"], [y0 + h * 0.3, pal.top], [y0 + h * 0.7, pal.mid], [y0 + h, pal.low]], y), rr, 9),
    });

    // a painted band for each cited depth. Drawn as a very soft vertical falloff
    // rather than a stripe, because hard bands read as printing errors.
    const bands = [40, 332, 828, 3800, 8849, 10935];
    for (const metres of bands) {
      const a = Math.log10(metres) / Math.log10(10935);
      const y = y0 + 40 + a * (h - 120);
      const bandGrad = g.createLinearGradient(0, y - 70, 0, y + 70);
      bandGrad.addColorStop(0, "rgba(255,255,255,0)");
      bandGrad.addColorStop(0.5, css(pal.top, 0.05));
      bandGrad.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = bandGrad;
      g.fillRect(x0, y - 70, w, 140);
    }
    // a faint warm glow at the surface end only. No ray fan here: at this size
    // its streaks read as dark shapes across the top of the frame.
    const topGlow = g.createRadialGradient(540, -120, 40, 540, -120, 620);
    topGlow.addColorStop(0, css(DEEP.sun, 0.22));
    topGlow.addColorStop(1, css(DEEP.sun, 0));
    g.fillStyle = topGlow;
    g.fillRect(x0, y0, w, h * 0.5);
    paperOver(g, w, h, 0.28);
  });
  return { back };
}, (g, local, t, S) => {
  const dur = Math.max(0.001, shotAt("column").to - shotAt("column").from);
  const u = E.io2(local / dur);
  g.save();
  deepCam(g, lerp(1, 1.012, u));
  plateDraw(g, S.back);
  snow(g, t, 463, 3700, 22);
  g.restore();
  drawScale(g, 3700, { readout: "3.7 km mean", marker: false, meanMetres: 3700 });
}, { in: { type: "dissolve", dur: 0.6 } });
