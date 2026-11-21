/* eslint-disable -- vendored from the cinematic skill (see NOTICE.md); keep edits minimal */
// Vendored from C:\Users\Narwal\Downloads\cinematic\cinematic\template\src\99_main.js
// Changed for method D: draws through window.FRAME into the real VIDEO-sized
// canvas (cover-crop, each shot centred on its own focus); no <audio>, no sound
// and no audio references in the player; the page contract is unchanged
// (window.renderAt(t), window.__ready).
// ---------- timeline, finish and player ----------
// window.renderAt(t) draws the frame at time t. The renderer calls it in any order and in several browsers at once.
function clearOut(g) {
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, cv.height);
}
function renderAt(t) {
  const g = CTX;
  clearOut(g);
  const time = clamp(+t || 0, 0, Math.max(0, DUR - 1e-6));
  const i = SHOTS.findIndex(s => time >= s.t0 && time < s.t1), s = SHOTS[i < 0 ? SHOTS.length - 1 : i];
  if (!s) return;
  const f = frameAt(s.focusX, s.focusY);
  setArt(g, f);
  drawShot(g, s, time);
  // optional transition into this shot: { in: { type: 'dissolve' | 'dip', dur, color } }
  const tr = s.in, prev = SHOTS[i - 1];
  if (tr && prev && time < s.t0 + tr.dur) {
    const k = E.io2(seg(time, s.t0, s.t0 + tr.dur));
    if (tr.type === 'dip') { // previous fades to a color, new one fades up from it
      if (k < 0.5) { setArt(g, frameAt(prev.focusX, prev.focusY)); drawShot(g, prev, time); }
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1 - Math.abs(k * 2 - 1); g.fillStyle = tr.color || '#000'; g.fillRect(0, 0, cv.width, cv.height); g.globalAlpha = 1;
    } else { // dissolve: previous shot (still running) fades out over the new one
      const buf = scratch(), bg = buf.getContext('2d');
      bg.setTransform(1, 0, 0, 1, 0, 0); bg.globalAlpha = 1; bg.globalCompositeOperation = 'source-over';
      bg.clearRect(0, 0, buf.width, buf.height);
      setArt(bg, frameAt(prev.focusX, prev.focusY)); drawShot(bg, prev, time);
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1 - k; g.drawImage(buf, 0, 0); g.globalAlpha = 1;
    }
  }
  setArt(g, f);
  if (window.overlay) overlay(g, time);
  finish(g, time, f);
}
function drawShot(g, s, t) {
  if (!s.ready) { s.state = s.prep ? s.prep() : {}; s.ready = true; }
  g.save(); s.draw(g, t - s.t0, t, s.state); g.restore();
}
let SCR = null;
function scratch() {
  if (!SCR) SCR = mk(cv.width, cv.height);
  return SCR;
}
// film finish: fixed paper tooth (never animated, so nothing flickers), gentle lens falloff, fade in and out
function finish(g, t, view) {
  setArt(g, view || VIEW); g.globalAlpha = 1;
  g.save(); g.globalCompositeOperation = 'overlay'; g.globalAlpha = 0.16; g.fillStyle = g.createPattern(tooth(), 'repeat'); g.fillRect(0, 0, W, H); g.restore();
  const v = g.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, H * 1.1);
  v.addColorStop(0, 'rgba(6,10,14,0)'); v.addColorStop(1, 'rgba(6,10,14,0.32)');
  g.fillStyle = v; g.fillRect(0, 0, W, H);
  const f = Math.min(seg(t, 0, B.fadeIn ?? 0.8), 1 - seg(t, DUR - (B.fadeOut ?? 1.5), DUR - 0.1));
  if (f < 1) { g.fillStyle = `rgba(0,0,0,${1 - f})`; g.fillRect(0, 0, W, H); }
}
window.renderAt = renderAt;
(function () {
  const q = new URLSearchParams(location.search), ui = document.getElementById('ui');
  const end = SHOTS.length ? SHOTS[SHOTS.length - 1].t1 : 0;
  if (Math.abs(end - DUR) > 1e-2) console.warn(`shots end at ${end} s but VIDEO.duration is ${DUR} s`);
  window.__ready = true;
  if (q.has('render') || navigator.webdriver) return;
  if (q.has('design') && window.renderDesign) { renderDesign(); return; }
  if (q.has('t')) { renderAt(+q.get('t')); return; }
  // Silent player: click or space to play, arrow keys step a frame. (Audio is
  // added later by the shared spine; this page never loads or plays sound.)
  let playing = false, t0 = 0, pt = 0.0001;
  const now = () => (performance.now() - t0) / 1000;
  function toggle() {
    playing = !playing;
    if (playing) t0 = performance.now() - pt * 1000; else pt = now();
  }
  function stepTo(x) { playing = false; pt = clamp(x, 0, DUR - 1 / FPS); renderAt(pt); ui.textContent = pt.toFixed(2) + ' s  (paused)'; }
  cv.addEventListener('click', toggle);
  addEventListener('keydown', e => {
    if (e.code === 'Space') { e.preventDefault(); toggle(); }
    if (e.code === 'ArrowRight') stepTo(pt + (e.shiftKey ? 1 : 1 / FPS));
    if (e.code === 'ArrowLeft') stepTo(pt - (e.shiftKey ? 1 : 1 / FPS));
  });
  renderAt(0.0001); ui.textContent = 'Click or press space to play. Arrow keys step a frame.';
  function loop() {
    if (playing) {
      pt = now(); if (pt >= DUR) { pt = 0; playing = false; ui.textContent = 'Click to play again'; }
      else { renderAt(pt); ui.textContent = pt.toFixed(1) + ' / ' + DUR + ' s   (click to pause)'; }
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
