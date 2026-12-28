/* BGM（オリジナルのLo-Fi）と効果音。音源ファイルは使わず、その場で合成する */
(function () {
  'use strict';
  let ac, master, bus, echo, timer, step = 0, next = 0, on = false, noise, hiss;
  const hz = m => 440 * 2 ** ((m - 69) / 12), BPM = 74, S16 = 60 / BPM / 4;
  // コード進行（ルート, 和音）。A・Bの2パターンを4小節ずつ
  const A = [[41, [57, 60, 64, 67]], [40, [55, 59, 62, 66]], [38, [53, 57, 60, 64]], [36, [52, 55, 59, 62]]];
  const B = [[46, [57, 60, 62, 65]], [45, [55, 60, 64, 67]], [43, [53, 58, 62, 65]], [36, [52, 58, 62, 67]]];
  const SCALE = [72, 74, 76, 79, 81, 84]; let mel = 2;

  function init() {
    if (ac) return true; const C = window.AudioContext || window.webkitAudioContext; if (!C) return false;
    ac = new C(); master = ac.createDynamicsCompressor(); master.connect(ac.destination);
    bus = ac.createGain(); bus.gain.value = 0; const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3400; bus.connect(lp).connect(master);
    echo = ac.createDelay(1); echo.delayTime.value = S16 * 3; const fb = ac.createGain(), wet = ac.createGain(); fb.gain.value = .34; wet.gain.value = .3; echo.connect(fb).connect(echo); echo.connect(wet).connect(bus);
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const cr = ac.createBuffer(1, ac.sampleRate * 5, ac.sampleRate), c = cr.getChannelData(0); // レコードのパチパチ
    for (let i = 0; i < c.length; i++) { c[i] = (Math.random() * 2 - 1) * .012; if (Math.random() < .00009) for (let k = 0; k < 40 && i + k < c.length; k++) c[i + k] += (Math.random() * 2 - 1) * .5 * (1 - k / 40); }
    hiss = ac.createBufferSource(); hiss.buffer = cr; hiss.loop = true; const hg = ac.createGain(); hg.gain.value = .16; hiss.connect(hg).connect(bus); hiss.start();
    return true;
  }
  function tone(o) { // 1音
    const t = o.t, s = ac.createOscillator(), g = ac.createGain(); s.type = o.type || 'sine'; s.frequency.setValueAtTime(o.f, t); if (o.to) s.frequency.exponentialRampToValueAtTime(o.to, t + (o.glide || o.d));
    if (o.det) s.detune.value = o.det; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(o.g, t + (o.a || .008)); g.gain.exponentialRampToValueAtTime(.0001, t + o.d);
    s.connect(g).connect(o.out || master); if (o.send) g.connect(echo); s.start(t); s.stop(t + o.d + .05);
  }
  function hit(t, d, g, type, f) { const s = ac.createBufferSource(), v = ac.createGain(), q = ac.createBiquadFilter(); s.buffer = noise; q.type = type; q.frequency.value = f; v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(.0001, t + d); s.connect(q).connect(v).connect(bus); s.start(t, Math.random()); s.stop(t + d + .02); }
  function keys(t, notes, g, d) { notes.forEach((n, i) => { const u = t + i * .018 + Math.random() * .008, w = (Math.random() - .5) * 9; tone({ t: u, f: hz(n), d, g, a: .012, out: bus, det: w }); tone({ t: u, f: hz(n), d: d * .6, g: g * .32, type: 'triangle', out: bus, det: -w }); tone({ t: u, f: hz(n + 24), d: .22, g: g * .12, out: bus }); }); }
  function tick(i, t) {
    const s = i % 16, bar = (i / 16 | 0), sec = (bar / 8 | 0) % 4, [root, ch] = (bar % 8 < 4 ? A : B)[bar % 4], sw = s % 2 ? S16 * .28 : s % 4 === 2 ? S16 * .16 : 0; t += sw;
    if (s === 0) keys(t, ch, .042, 2.6); if (s === 10 && bar % 2) keys(t, ch.slice(1), .024, 1.1); if (s === 7 && bar % 4 === 2) keys(t, ch.slice(2), .02, .8);
    if (s === 0 || s === 7 || (s === 10 && bar % 2 === 0)) tone({ t, f: hz(root), d: s ? .45 : .85, g: s ? .1 : .15, a: .015, out: bus });
    if (sec !== 0 || bar % 8 > 3) { // ドラムは休む区間をつくって聴き疲れを防ぐ
      if (s === 0 || s === 8 && bar % 2 === 0 || s === 10) tone({ t, f: 118, to: 44, glide: .09, d: .26, g: s ? .19 : .27, a: .003, out: bus });
      if (s === 4 || s === 12) { hit(t, .16, .075, 'bandpass', 1700); hit(t, .05, .04, 'highpass', 4000); }
      if (s % 2 === 0) hit(t, .035, s % 4 ? .024 : .014, 'highpass', 6500);
    }
    if (sec % 2 === 1 || bar % 8 > 5) if ([2, 5, 8, 11, 14].includes(s) && Math.random() < .3) { mel = Math.max(0, Math.min(5, mel + (Math.random() * 3 | 0) - 1)); tone({ t, f: hz(SCALE[mel]), d: .9, g: .03, a: .01, out: bus, send: true }); }
  }
  function run() { while (next < ac.currentTime + .28) { tick(step++, next); next += S16; } }

  const A_ = AF.audio = {
    se: true, want: true,
    bgm(v) {
      A_.want = v; if (!init()) return; ac.resume();
      if (v && !on) { on = true; next = ac.currentTime + .08; timer = setInterval(run, 90); } else if (!v && on) { on = false; clearInterval(timer); }
      const n = ac.currentTime; bus.gain.cancelScheduledValues(n); bus.gain.setTargetAtTime(v ? .8 : 0, n, v ? .7 : .18);
    },
    fx(name, n = 0) {
      if (!A_.se || !init()) return; if (ac.state !== 'running') ac.resume(); const t = ac.currentTime + .01;
      const seq = (a, gap, g, d, type) => a.forEach((m, i) => tone({ t: t + i * gap, f: hz(m), d, g, type }));
      if (name === 'ok') { const u = [0, 2, 4, 7, 9][n % 5]; seq([76 + u, 83 + u], .085, .11, .42); seq([88 + u], .17, .04, .7); }
      else if (name === 'ng') { tone({ t, f: 235, to: 175, d: .2, g: .07 }); }
      else if (name === 'near') seq([88], 0, .035, .09);
      else if (name === 'pick') tone({ t, f: 420, to: 640, d: .09, g: .05 });
      else if (name === 'tap') tone({ t, f: 640, to: 520, d: .07, g: .05 });
      else if (name === 'flip') tone({ t, f: 300, to: 720, d: .16, g: .045, type: 'triangle' });
      else if (name === 'ready') seq([67, 67], .55, .07, .3);
      else if (name === 'go') seq([79, 84], .09, .1, .6);
      else if (name === 'tick') seq([91], 0, .035, .08);
      else if (name === 'up') seq([72, 67, 60], .17, .08, .5);
      else if (name === 'clear') { seq([67, 72, 76, 79, 84], .12, .1, .6); seq([88, 91, 96], .14, .05, 1.1, 'triangle'); [72, 76, 79, 84].forEach(m => tone({ t: t + .72, f: hz(m), d: 1.8, g: .06 })); }
    }
  };
  // ブラウザの決まりで、最初に画面をさわったときに音を始める
  const unlock = () => { if (!init()) return; ac.resume(); if (A_.want && !on) A_.bgm(true); if (ac.state === 'running') ['pointerup', 'touchend', 'keydown'].forEach(e => removeEventListener(e, unlock)); };
  ['pointerup', 'touchend', 'keydown'].forEach(e => addEventListener(e, unlock));
  document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) ac.suspend(); else { ac.resume(); if (on) next = Math.max(next, ac.currentTime + .1); } });
})();
