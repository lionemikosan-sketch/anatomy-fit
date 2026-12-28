/* ANATOMY FIT — 描画エンジン
 * 点の列から手描き風のなめらかな線をつくり、「ステッカー風パーツ」のSVGにする。
 * すべてのファイルは window.AF を共有する（file:// で開いても動くよう、モジュールにはしていない）。 */
(function () {
  'use strict';
  const AF = (window.AF = window.AF || {});
  const r1 = n => Math.round(n * 10) / 10;

  /* ---------- 点列 → パス ---------- */
  // "x,y x,y*" 形式。* は角（とがらせる点）
  const pts = s => typeof s !== 'string' ? s : s.trim().split(/\s+/).map(t => {
    const c = t.endsWith('*'); const [x, y] = (c ? t.slice(0, -1) : t).split(',').map(Number);
    return { x, y, c };
  });
  function smooth(input, closed) {
    const p = pts(input), n = p.length;
    if (n < 2) return '';
    const at = i => closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))];
    // 接線は隣りあう点から決め、行きすぎ防止のため区間の長さで制限する
    const handle = (i, dir) => {
      const a = at(i); if (a.c) return a;
      const q = at(i - 1), b = at(i + 1), to = at(i + dir);
      const tx = b.x - q.x, ty = b.y - q.y, tl = Math.hypot(tx, ty) || 1;
      const seg = Math.hypot(to.x - a.x, to.y - a.y), h = Math.min(tl / 6, seg * .36) * dir;
      return { x: a.x + tx / tl * h, y: a.y + ty / tl * h };
    };
    let d = `M${r1(p[0].x)} ${r1(p[0].y)}`;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const c1 = handle(i, 1), c2 = handle(i + 1, -1), b = at(i + 1);
      d += `C${r1(c1.x)} ${r1(c1.y)} ${r1(c2.x)} ${r1(c2.y)} ${r1(b.x)} ${r1(b.y)}`;
    }
    return closed ? d + 'Z' : d;
  }
  const S = s => /^M/.test(s) ? s : smooth(s, true);   // 閉じた形
  const O = s => /^M/.test(s) ? s : smooth(s, false);  // 開いた線
  // 半分だけ書いた輪郭（正中からの距離 dx,y）を左右対称の閉じた形にする
  const sym = (half, cx) => { const h = pts(half); return smooth(h.map(q => ({ ...q, x: cx + q.x })).concat(h.slice().reverse().map(q => ({ ...q, x: cx - q.x }))), true); };
  const flipX = (s, w) => pts(s).map(q => `${r1(w - q.x)},${q.y}${q.c ? '*' : ''}`).join(' ');
  const ell = (x, y, a, b, rot = 0) => {
    const t = rot * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), q = [];
    for (let i = 0; i < 8; i++) { const u = i * Math.PI / 4, X = a * Math.cos(u), Y = b * Math.sin(u); q.push({ x: x + X * c - Y * s, y: y + X * s + Y * c }); }
    return smooth(q, true);
  };
  const along = (s, t) => { // 折れ線上の位置 t(0..1)
    const p = pts(s), L = []; let sum = 0;
    for (let i = 1; i < p.length; i++) { const l = Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); L.push(l); sum += l; }
    let g = t * sum;
    for (let i = 0; i < L.length; i++) { if (g <= L[i] || i === L.length - 1) { const k = L[i] ? g / L[i] : 0; return { x: p[i].x + (p[i + 1].x - p[i].x) * k, y: p[i].y + (p[i + 1].y - p[i].y) * k }; } g -= L[i]; }
    return p[0];
  };

  /* ---------- 描画の部品 ---------- */
  const F = (d, c, o = {}) => ({ t: 'f', d: S(d), c, ...o });              // 面（輪郭線＋影つき）
  const T = (d, w, c, o = {}) => ({ t: 't', d: O(d), w, c, ...o });        // 管
  const H = (d, w, c, o = {}) => ({ t: 'h', d: O(d), w, c, ...o });        // 結腸膨起（ハウストラ）つきの管
  const L = (d, w = 2, c = 'line', o = {}) => ({ t: 'l', d: O(d), w, c, ...o }); // 線
  const P = (d, c, o = {}) => ({ t: 'p', d: S(d), c, ...o });              // 輪郭なしの色面
  // 筋線維：起始の線 a から停止の線 b へ n 本。bend は中央のふくらみ
  const fib = (a, b, n = 7, bend = 0, c = 'fiber', w = 1.3) => {
    let d = ''; const span = l => { const p = pts(l), e = p[p.length - 1]; return Math.hypot(e.x - p[0].x, e.y - p[0].y); };
    n = Math.min(n, Math.max(2, Math.round((span(a) + span(b)) / 2 / 3.6))); // 細い筋で線が詰まりすぎないように
    for (let i = 0; i < n; i++) {
      const t = (i + .5) / n, p = along(a, t), q = along(b, t);
      const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2, dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1;
      d += `M${r1(p.x)} ${r1(p.y)}Q${r1(mx - dy / l * bend)} ${r1(my + dx / l * bend)} ${r1(q.x)} ${r1(q.y)}`;
    }
    return { t: 'l', d, w, c, op: .5, fib: true };
  };

  // [基本色, 影, ハイライト]
  AF.colors = {
    lung: ['#62bbf0', '#4299d8', '#a9dffb'], heart: ['#f0555b', '#cb3642', '#ff9c96'], artery: ['#ee4f55', '#c73540', '#ff9c96'], vein: ['#7b9be0', '#5a79c4', '#b4c8f5'],
    liver: ['#b54d40', '#8f362e', '#dd8272'], gall: ['#3fae78', '#2c8a5d', '#8ddcb2'], stomach: ['#f89fa2', '#e67d86', '#ffd0cc'], spleen: ['#9a68c0', '#7a4aa1', '#c9a2e4'],
    pancreas: ['#67c9b4', '#47a894', '#aeeadc'], kidney: ['#74bb45', '#56982c', '#aee07f'], ureter: ['#f7cf3f', '#d9ab1f', '#ffe990'], si: ['#fcd970', '#efbd45', '#fff0b4'],
    colon: ['#f8ab3f', '#e18c22', '#ffd488'], bladder: ['#8fd3e4', '#66b3c9', '#c8eef6'], trachea: ['#fdfaf2', '#ddd6c8', '#ffffff'],
    bone: ['#fff5d8', '#ecd6a4', '#ffffff'], bone2: ['#fbe8bd', '#e0c48c', '#fff7e0'], boneBack: ['#e6cf9f', '#d3b780', '#f3e2bb'], cart: ['#cfe6ee', '#a8c9d6', '#eef8fb'],
    m1: ['#f0695f', '#cf4a47', '#ffaaa0'], m2: ['#f58a72', '#d96a57', '#ffc0ae'], m3: ['#e4565d', '#c03c48', '#fb9a99'], m4: ['#f7a183', '#de8066', '#ffd0bb'],
    tendon: ['#fdeedd', '#ecd3bb', '#ffffff'], skin: ['#fbd3ba', '#f2b89b', '#ffe6d6'],
    myo: ['#ee9a8a', '#d77c6e', '#ffc8bb'], valve: ['#fff3cf', '#e8cf97', '#ffffff'], portal: ['#a493dc', '#8270bf', '#d3c8f5'], hep: ['#f4b893', '#dc946c', '#ffdcc6'], node: ['#ffd84a', '#e3b21f', '#fff0a8'], caud: ['#cf6d55', '#ab5140', '#eea18d'], quad: ['#d98458', '#b96740', '#f6b48f'],
    line: ['#2b1b16'], fiber: ['#8f2a2c'], soft: ['#5d3a2c'], white: ['#ffffff'], hole: ['#d9b98a'], dark: ['#5a3b2c'], nose: ['#b98a63']
  };
  AF.INK = '#2b1b16';
  const col = (c, i = 0) => { const q = AF.colors[c]; return q ? q[i] || q[0] : c; };
  let uid = 0;

  // ctx: k=輪郭線の太さ, sh=影のずれ, flip=左右反転中か
  function draw(list, ctx) {
    const k = ctx.k, sx = (ctx.flip ? 1 : -1) * ctx.sh; let s = '';
    for (const e of list) {
      const op = e.op ? ` opacity="${e.op}"` : '';
      if (e.t === 'f') {
        const id = 'c' + (++uid), kk = k * (e.k || 1), rule = e.eo ? ' clip-rule="evenodd" fill-rule="evenodd"' : '';
        const m = e.sh === undefined ? 1 : e.sh;
        s += `<g${op}><clipPath id="${id}"><path d="${e.d}"${rule}/></clipPath><path d="${e.d}"${rule} fill="${col(e.c, 1)}"/><g clip-path="url(#${id})">`
          + `<path d="${e.d}"${rule} fill="${col(e.c)}" transform="translate(${r1(sx * m)} ${r1(-ctx.sh * .8 * m)})"/><path d="${e.d}"${rule} fill="url(#pencil)"/>`
          + (e.hl ? `<path d="${O(e.hl)}" fill="none" stroke="${col(e.c, 2)}" stroke-width="${e.hw || k * 2.4}" stroke-linecap="round" opacity=".85"/>` : '')
          + (e.in ? draw(e.in.filter(q => q.fib).concat(e.in.filter(q => !q.fib)), ctx) : '') + `</g><path d="${e.d}" fill="none" stroke="${AF.INK}" stroke-width="${r1(kk)}" stroke-linejoin="round"/></g>`;
      } else if (e.t === 't') {
        const cap = e.cap || 'round', kk = k * (e.k || 1), a = `d="${e.d}" fill="none" stroke-linecap="${cap}" stroke-linejoin="round"`;
        s += `<g${op}><path ${a} stroke="${AF.INK}" stroke-width="${r1(e.w + kk * 2 * .95)}"/><path ${a} stroke="${col(e.c)}" stroke-width="${e.w}"/>`
          + (e.w > 9 ? `<path ${a} stroke="${col(e.c, 2)}" stroke-width="${r1(e.w * .22)}" opacity=".75" transform="translate(${r1(sx * .35)} ${r1(-ctx.sh * .35)})"/>` : '')
          + (e.ring ? `<path d="${e.d}" fill="none" stroke="${AF.INK}" stroke-width="${e.w}" stroke-dasharray="${k * .7} ${e.ring}" opacity=".85"/>` : '') + '</g>';
      } else if (e.t === 'h') {
        const bead = `d="${e.d}" fill="none" stroke-linecap="round" stroke-dasharray="0.1 ${e.gap || e.w * .62}"`, line = `d="${e.d}" fill="none" stroke-linecap="round" stroke-linejoin="round"`;
        s += `<g${op}><path ${bead} stroke="${AF.INK}" stroke-width="${e.w + k * 1.9}"/><path ${line} stroke="${AF.INK}" stroke-width="${e.w * .74 + k * 1.9}"/>`
          + `<path ${bead} stroke="${col(e.c, 1)}" stroke-width="${e.w}"/><path ${line} stroke="${col(e.c, 1)}" stroke-width="${e.w * .74}"/>`
          + `<g transform="translate(${r1(sx * .3)} ${r1(-ctx.sh * .3)})"><path ${bead} stroke="${col(e.c)}" stroke-width="${e.w * .86}"/><path ${line} stroke="${col(e.c)}" stroke-width="${e.w * .7}"/></g>`
          + `<path ${line} stroke="${col(e.c, 2)}" stroke-width="${e.w * .13}" opacity=".9"/></g>`;
      } else if (e.t === 'l') {
        s += `<path d="${e.d}" fill="none" stroke="${col(e.c)}" stroke-width="${e.w}" stroke-linecap="round" stroke-linejoin="round"${op}${e.dash ? ` stroke-dasharray="${e.dash}"` : ''}/>`;
      } else if (e.t === 'p') s += `<path d="${e.d}" fill="${col(e.c)}"${op}/>`;
    }
    return s;
  }
  // 影絵（シルエット）と白フチ
  const solids = v => v.sil ? [{ t: 'f', d: S(v.sil) }] : v.art.filter(e => !e.noSil && (e.t === 'f' || e.t === 't' || e.t === 'h'));
  function outline(list, width, color, extra = '') {
    return list.map(e => e.t === 'f' ? `<path d="${e.d}" fill="${color}" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" ${extra}/>`
      : `<path d="${e.d}" fill="none" stroke="${color}" stroke-width="${e.w + width}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`).join('');
  }

  /* ---------- 視点ごとの配置 ----------
   * view.sym : 'pair' … 左右1個ずつ（どちら側に置いても反対側も入る）
   *            'both' … 左右がつながった1個   なし … 絶対座標のまま */
  const sides = v => v.sym === 'pair' ? [-1, 1] : [0];
  const xf = (v, side, cx) => v.sym === 'pair' ? `translate(${cx} 0) scale(${side} 1)` : '';
  function body(v, cfg, fn) { // 左右ぶんを並べて返す
    if (v.sym === 'pair') return sides(v).map(s => `<g transform="${xf(v, s, cfg.cx)}">${fn(s < 0)}</g>`).join('');
    if (v.sym === 'both') return [-1, 1].map(s => `<g transform="translate(${cfg.cx} 0) scale(${s} 1)">${fn(s < 0)}</g>`).join('') + (v.mid ? draw(v.mid, { k: cfg.k, sh: cfg.sh, flip: false }) : '');
    return fn(false);
  }
  function one(v, cfg, side, fn) {
    return v.sym === 'pair' ? `<g transform="${xf(v, side, cfg.cx)}">${fn(side < 0)}</g>` : body(v, cfg, fn);
  }
  const artOf = (v, cfg) => flip => draw(v.art, { k: cfg.k, sh: cfg.sh, flip });
  AF.draw = draw;
  AF.renderArt = (v, cfg) => body(v, cfg, artOf(v, cfg));
  AF.renderSticker = (v, cfg, side) => {
    const w = cfg.k * 5.2;
    return `<g class="halo">${one(v, cfg, side, () => outline(solids(v), w, '#fff'))}</g>` + one(v, cfg, side, artOf(v, cfg));
  };
  AF.renderSil = (v, cfg) => {
    const k = cfg.k, s = solids(v);
    return body(v, cfg, () => {
      const tubes = s.filter(e => e.t !== 'f'), f = s.filter(e => e.t === 'f');
      return outline(tubes, k * 1.5, 'var(--sil-line)') + outline(tubes, -k * .4, 'var(--sil-fill)')
        + f.map(e => `<path d="${e.d}" fill="var(--sil-fill)"${e.eo ? ' fill-rule="evenodd"' : ''}/>`).join('')
        + f.map(e => `<path d="${e.d}" fill="none" stroke="var(--sil-line)" stroke-width="${r1(k * .95)}" stroke-dasharray="${r1(k * 2.6)} ${r1(k * 2)}" stroke-linecap="round"/>`).join('');
    });
  };
  // 絵の要素を1つずつ分けたもの（一覧のカードで、線の太さまで入れた大きさを測る）
  AF.paintParts = (v, cfg, side) => [...v.art.map(e => [one(v, cfg, side, () => `<path d="${e.d}"/>`), e]), ...(v.mid || []).map(e => [`<path d="${e.d}"/>`, e])].map(([svg, e]) => ({ svg, w: e.t === 'f' || e.t === 'p' ? 0 : e.w }));
  // 当たり判定・位置計算用の透明な形
  AF.renderHit = (v, cfg, side, pad) => one(v, cfg, side, () => outline(solids(v), pad, '#000'));

  /* ---------- 人体の土台：複数の形を1つの輪郭にまとめる ---------- */
  AF.union = (shapes, k, fill, line = AF.INK) => {
    const get = (e, w, c) => e.w ? `<path d="${e.d}" fill="none" stroke="${c}" stroke-width="${e.w + w}" stroke-linecap="round" stroke-linejoin="round"/>` : `<path d="${e.d}" fill="${c}" stroke="${c}" stroke-width="${w}" stroke-linejoin="round"/>`;
    return shapes.map(e => get(e, k * 2, line)).join('') + shapes.map(e => get(e, 0, fill)).join('');
  };

  /* ---------- 外枠：全パーツを合わせた、いちばん外側の輪郭だけ ----------
   * パーツを小さなキャンバスに塗り、すき間をふさいでから外周をなぞる。内側の境目は残らないので、答えは見えない。 */
  const frames = {};
  AF.framePath = (m, view) => {
    const key = m.id + '/' + view; if (key in frames) return frames[key];
    const cfg = m.views[view], [bx, by, bw, bh] = cfg.box, gap = (typeof cfg.frame === 'number' && cfg.frame > 1 ? cfg.frame : Math.max(bw, bh) * .045), M = gap + 6;
    const q = 300 / (Math.max(bw, bh) + M * 2), W = Math.ceil((bw + M * 2) * q), H = Math.ceil((bh + M * 2) * q), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d', { willReadFrequently: true }); g.lineJoin = g.lineCap = 'round';
    for (const p of m.parts) {
      const v = p.views[view]; if (!v || v.passive) continue;
      for (const sd of v.sym === 'pair' || v.sym === 'both' ? [-1, 1] : [0]) {
        g.setTransform(q, 0, 0, q, (M - bx) * q, (M - by) * q); if (sd) { g.translate(cfg.cx, 0); g.scale(sd, 1); }
        for (const e of solids(v)) { const d = new Path2D(e.d); g.lineWidth = (e.t === 'f' ? 0 : e.w) + gap * 2; if (e.t === 'f') g.fill(d); g.stroke(d); }
      }
    }
    const px = g.getImageData(0, 0, W, H).data, N = W * H, out = new Uint8Array(N), st = [0]; out[0] = 1; // 外側から塗って、中の穴をふさぐ
    while (st.length) { const i = st.pop(), x = i % W; for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < N && !out[j] && px[j * 4 + 3] < 128) { out[j] = 1; st.push(j); } }
    const D = new Float32Array(N); for (let i = 0; i < N; i++) D[i] = out[i] ? 0 : 1e6; // 外側からの距離（ふくらませた分だけ縮めもどす）
    const at = (i, j, c) => { if (D[j] + c < D[i]) D[i] = D[j] + c; };
    for (let y = 1; y < H; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; at(i, i - 1, 1); at(i, i - W, 1); at(i, i - W - 1, 1.414); at(i, i - W + 1, 1.414); }
    for (let y = H - 2; y >= 0; y--) for (let x = W - 2; x > 0; x--) { const i = y * W + x; at(i, i + 1, 1); at(i, i + W, 1); at(i, i + W + 1, 1.414); at(i, i + W - 1, 1.414); }
    const cut = (gap - Math.max(bw, bh) * .011) * q, inn = (x, y) => x > 0 && y > 0 && x < W && y < H && D[y * W + x] > cut, seen = new Uint8Array(N); let path = '';
    for (let y = 1; y < H; y++) for (let x = 1; x < W; x++) {
      if (!inn(x, y) || inn(x, y - 1) || seen[y * W + x]) continue;
      let cx = x, cy = y, dir = 0, l = []; // 画素のふちを右回りになぞる
      const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
      do { if (dir === 0) seen[cy * W + cx] = 1; l.push([cx, cy]); cx += DX[dir]; cy += DY[dir];
        const R = [[cx, cy], [cx - 1, cy], [cx - 1, cy - 1], [cx, cy - 1]][dir], F2 = [[cx, cy - 1], [cx, cy], [cx - 1, cy], [cx - 1, cy - 1]][dir]; // 右前と左前の画素
        if (inn(...F2)) dir = (dir + 3) % 4; else if (!inn(...R)) dir = (dir + 1) % 4;
      } while (!(cx === x && cy === y && dir === 0) && l.length < 9000);
      let ar = 0; l.forEach((a, i) => { const b = l[(i + 1) % l.length]; ar += a[0] * b[1] - b[0] * a[1]; });
      if (Math.abs(ar) / 2 < N * .002) continue;
      for (let r = 0; r < 3; r++) l = l.map((_, i) => { let a = 0, b = 0; for (let k = -3; k <= 3; k++) { const e = l[(i + k + l.length * 3) % l.length]; a += e[0]; b += e[1]; } return [a / 7, b / 7]; });
      path += smooth(l.filter((_, i) => i % 6 === 0).map(e => ({ x: r1(e[0] / q - M + bx), y: r1(e[1] / q - M + by) })), true);
    }
    return (frames[key] = path);
  };
  AF.frame = (m, view) => {
    const c = m.views[view]; if (!c.frame) return '';
    const w = r1(Math.max(c.box[2], c.box[3]) / 190), d = AF.framePath(m, view);
    return `<g class="frame"><path d="${d}" fill="var(--frame-fill)" stroke="var(--frame-line)" stroke-width="${w}" stroke-linejoin="round"/></g>`;
  };


  /* ---------- 部位別モード用の部品 ---------- */
  // 筋を「中心線＋太さ」で描く： "x,y,太さ x,y,太さt …"  t を付けた点は腱
  const band = (spec, c = 'm1', o = {}) => {
    const p = spec.trim().split(/\s+/).map(q => { const t = q.endsWith('t'), [x, y, w] = (t ? q.slice(0, -1) : q).split(',').map(Number); return { x, y, w, t }; }), n = p.length, N = 5, s = [];
    const cr = (a, b, d, e, t) => .5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t);
    for (let i = 0; i < n - 1; i++) { const a = p[Math.max(0, i - 1)], b = p[i], d = p[i + 1], e = p[Math.min(n - 1, i + 2)];
      for (let j = 0; j < N + (i === n - 2 ? 1 : 0); j++) { const t = j / N, u = t * t * (3 - 2 * t); s.push({ x: cr(a.x, b.x, d.x, e.x, t), y: cr(a.y, b.y, d.y, e.y, t), w: b.w + (d.w - b.w) * u }); } }
    s.forEach((q, i) => { const a = s[Math.max(0, i - 1)], b = s[Math.min(s.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; q.nx = -(b.y - a.y) / l; q.ny = (b.x - a.x) / l; });
    const off = (q, k) => ({ x: q.x + q.nx * q.w * k, y: q.y + q.ny * q.w * k }), poly = (l, k) => smooth(l.map(q => off(q, k)).concat(l.slice().reverse().map(q => off(q, -k))), true);
    const inn = [], line = (l, k) => smooth(l.map(q => off(q, k)), false);
    for (let i = 0; i < n;) { // 腱と筋腹に分けて塗る
      let j = i; while (j + 1 < n && p[j + 1].t === p[i].t) j++;
      if (p[i].t) { const a = Math.max(0, i * N - (i ? 3 : 0)), l = s.slice(a, Math.min(s.length, j * N + (j < n - 1 ? 3 : 1))).map(q => ({ ...q })); if (i) { l[0].w *= .1; l[1].w *= .5; } if (j < n - 1) { l[l.length - 1].w *= .1; l[l.length - 2].w *= .5; } if (l.length > 1) inn.push({ t: 'p', d: poly(l, .6), c: 'tendon' }); }
      else { const l = s.slice(Math.max(0, i * N - 3), j * N + 3), mw = Math.max(...p.slice(i, j + 1).map(q => q.w)), m = Math.min(9, Math.max(1, Math.round(mw / 6))); let d = ''; for (let g = 0; g < m; g++) d += line(l, m === 1 ? 0 : (g / (m - 1) - .5) * .74); inn.push({ t: 'l', d, w: o.fw || 1.2, c: 'fiber', op: .45, fib: true }); }
      i = j + 1;
    }
    const all = p.every(q => q.t);
    return { t: 'f', d: poly(s, .5), c: all ? 'tendon' : c, ...o, in: all ? o.in : inn.concat(o.in || []) };
  };
  const bands = (list, c, o) => list.map(s => band(s, c, o));
  const poly = (d, c, f = [], o = {}) => F(d, c, { ...o, in: f });       // 面の筋（f に線維や腱）
  // 長い骨（底が広く、中央が細く、頭が丸い）。w=底の幅
  const lb = (x1, y1, x2, y2, w, c = 'bone', o = {}) => {
    const l = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / l, uy = (y2 - y1) / l, q = (t, k) => ({ x: x1 + ux * l * t - uy * w * k, y: y1 + uy * l * t + ux * w * k }), h = [[0, .42], [.1, .5], [.25, .34], [.5, .27], [.76, .32], [.9, .44], [.985, .3]];
    return F(smooth(h.map(([t, k]) => q(t, k)).concat(h.slice().reverse().map(([t, k]) => q(t, -k))), true), c, { sh: .5, k: .8, ...o });
  };
  const note = (x, y, t, a = 'middle', z = 13) => `<text x="${x}" y="${y}" text-anchor="${a}" font-size="${z}" fill="#a07f63" stroke="#fff6e4" stroke-width="3" paint-order="stroke">${t}</text>`;

  Object.assign(AF, { S, O, F, T, H, L, P, fib, band, bands, poly, lb, note, sym, flipX, ell, along, pts, smooth, sidesOf: sides });

  /* ---------- モードの登録 ---------- */
  AF.modes = [];
  AF.addMode = m => { AF.modes.push(m); m.byId = Object.fromEntries(m.parts.map(p => [p.id, p])); };
  AF.VIEWS = { front: '正面', back: '背面', side: '側面' };
  AF.viewNames = m => m.viewNames || AF.VIEWS;
  // 部位別モードの登録。parts は [id, 名前, よみ, 英名, 情報4行, 覚えかた, { 視点: [重なり順, 図形…] }]
  // 情報は筋なら「起始・停止・神経・作用」、骨なら infoKeys で見出しを変える
  AF.addRegion = r => AF.addMode({ region: true, unit: r.label, ...r,
    parts: r.parts.map(([id, name, kana, en, info, tip, views, extra]) => ({ id, name, kana, en, tip, info: info.map((v, i) => [(r.infoKeys || ['起始', '停止', '神経', '作用'])[i], v]).filter(q => q[1]),
      views: Object.fromEntries(Object.entries(views).map(([k, v]) => [k, Array.isArray(v) ? { z: v[0], art: v.slice(1).flat() } : v])), ...extra })) });

  AF.defs = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <pattern id="pencil" width="46" height="46" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)">
      <g stroke="#fff" fill="none" stroke-linecap="round" opacity=".25"><path d="M2 5C14 3 26 7 44 4" stroke-width="1.3"/><path d="M0 13C9 15 20 11 31 13" stroke-width=".9"/><path d="M10 21C22 19 34 23 46 20" stroke-width="1.5"/><path d="M1 29C12 31 22 27 36 30" stroke-width=".8"/><path d="M6 37C18 35 30 39 43 36" stroke-width="1.2"/><path d="M0 43C6 44 14 42 22 43" stroke-width=".8"/></g>
      <g stroke="#6b2d18" fill="none" stroke-linecap="round" opacity=".08"><path d="M4 9C16 8 24 11 38 9" stroke-width="1"/><path d="M14 33C24 34 32 31 45 33" stroke-width="1.1"/></g>
    </pattern></defs></svg>`;
})();
