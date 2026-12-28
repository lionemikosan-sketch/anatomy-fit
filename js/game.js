/* ANATOMY FIT — ゲーム本体（選択・ドラッグ・判定・吸着・画面） */
(function () {
  'use strict';
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], NS = 'http://www.w3.org/2000/svg';
  document.body.insertAdjacentHTML('afterbegin', AF.defs);
  const DIFF = { hint: 'ヒントあり', hard: 'ハード' };
  const RULE = { // 判定のゆるさ（画面上のpx）。size はパーツの大きさに対する割合
    hint: { r: 32, size: .12, pad: 16, magnet: true }, hard: { r: 21, size: .07, pad: 5, magnet: false }
  };

  /* ---------- 状態と保存 ---------- */
  const KEY = 'anatomy-fit-v1';
  let S = { mode: 'organ', diff: 'hint', style: 'time', view: 'front', zoom: 'all', games: {}, stars: {}, best: {}, weak: {}, bgm: true, se: true };
  try { S = { ...S, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) { /* 保存できない環境でも遊べる */ }
  if (!AF.modes.some(m => m.id === S.mode)) S.mode = AF.modes[0].id;
  if (S.last && !AF.modes.some(m => m.id === S.last.mode)) delete S.last;
  // weak：まちがえたパーツの控え { 部位id: { パーツid: 回数 } }。なくなったパーツは消しておく
  for (const k of Object.keys(S.weak)) { const m = AF.modes.find(q => q.id === k); for (const i of Object.keys(S.weak[k])) if (!m || !m.parts.some(p => p.id === i)) delete S.weak[k][i]; if (!Object.keys(S.weak[k]).length) delete S.weak[k]; }
  const dropReview = () => { for (const k of Object.keys(S.games)) if (k.endsWith('-r')) delete S.games[k]; }; dropReview();
  let review = null; // まちがい復習で遊んでいるとき { only: 置き直すパーツ, queue: このあとに続ける部位 }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* 同上 */ } };
  const mode = () => AF.modes.find(m => m.id === S.mode), cfg = (v = S.view) => mode().views[v];
  const views = () => AF.viewNames(mode()), firstView = () => Object.keys(views())[0];
  if (!mode().views[S.view]) S.view = firstView();
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const fresh = () => ({ ...(review ? { only: review.only.slice(), bad: {} } : {}), placed: review ? mode().parts.map(p => p.id).filter(i => !review.only.includes(i)) : [], miss: 0, ms: 0, combo: 0, top: 0, score: 0, bonus: 0, order: shuffle(mode().parts.map(p => p.id)) });
  // 遊びかた：time＝タイムアタック（毎回はじめから）、calm＝じっくり（途中から続けられる）
  const STYLE = { time: 'タイムアタック', calm: 'じっくり' }, timed = () => !review && S.style === 'time';
  const rkey = () => S.mode + '-' + S.diff, gkey = () => rkey() + (review ? '-r' : timed() ? '-t' : '');
  const limit = (m = mode(), d = S.diff) => { const n = m.parts.length, e = m.flow ? 2 : 0; return Math.ceil((d === 'hint' ? 20 + (6 + e) * n : 30 + (9 + e) * n) / 5) * 5; }; // 制限時間（秒）
  const jp = sec => `${sec >= 60 ? Math.floor(sec / 60) + '分' : ''}${sec % 60 ? sec % 60 + '秒' : ''}`; // 90 → 1分30秒
  const clock = sec => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`, whole = () => game().placed.length === mode().parts.length;
  const game = () => { // モード×難易度ごとに進み具合を分けて持つ。視点は進み具合に関係しない
    const k = gkey(), ids = mode().parts.map(p => p.id); let g = S.games[k];
    if (!g || !g.order || g.order.length !== ids.length || g.order.some(i => !ids.includes(i))) g = S.games[k] = fresh();
    return g;
  };
  const canPlace = (p, v = S.view) => p.views[v] && !p.views[v].passive;
  const viewsFor = p => Object.keys(views()).filter(v => canPlace(p, v));
  let sel = null, drag = null, missOn = {}, playing = false, locked = false; // playing＝パズルのページ、locked＝よーい中・終了後で動かせない
  // 血流たどり：つぎに血液が流れるパーツ（ふつうの部位では null）
  const flowNext = () => { const f = mode().flow; return f ? mode().byId[f.find(id => !game().placed.includes(id))] || null : null; };
  const flowDone = () => mode().flow.filter(id => game().placed.includes(id)).map(id => mode().byId[id]);
  const flowPrev = () => { const f = mode().flow, n = flowNext(), i = n ? f.indexOf(n.id) : f.length; return i ? mode().byId[f[i - 1]] : null; }; // いま血液が来ているところ
  const inTurn = p => !mode().flow || flowNext() === p;

  /* ---------- 位置の計算 ---------- */
  const meas = document.createElementNS(NS, 'svg'); meas.setAttribute('style', 'position:absolute;width:10px;height:10px;left:-999px;top:0;visibility:hidden'); document.body.append(meas);
  const boxes = {};
  function bbox(p, v, side) {
    const k = [S.mode, p.id, v, side].join(); if (boxes[k]) return boxes[k];
    meas.innerHTML = `<g>${AF.renderHit(p.views[v], mode().views[v], side, 0)}</g>`;
    const b = meas.firstChild.getBBox(); meas.innerHTML = '';
    return (boxes[k] = { x: b.x, y: b.y, w: b.width, h: b.height, cx: b.x + b.width / 2, cy: b.y + b.height / 2 });
  }
  function paintBox(p, v, side) { // カード用：線の太さや、判定に使わない細い部分まで入れた大きさ
    const k = [S.mode, p.id, v, side, 'paint'].join(); if (boxes[k]) return boxes[k];
    const ps = AF.paintParts(p.views[v], mode().views[v], side); meas.innerHTML = ps.map(q => `<g>${q.svg}</g>`).join('');
    let l = 1e9, t = 1e9, r = -1e9, b = -1e9; ps.forEach((q, i) => { const o = meas.children[i].getBBox(), w = q.w / 2; l = Math.min(l, o.x - w); t = Math.min(t, o.y - w); r = Math.max(r, o.x + o.width + w); b = Math.max(b, o.y + o.height + w); }); meas.innerHTML = '';
    return (boxes[k] = { x: l, y: t, w: r - l, h: b - t });
  }
  const sidesOf = p => AF.sidesOf(p.views[S.view]);
  const stage = $('#stage');
  const ctm = () => { $('#stageBox').classList.remove('turn'); return stage.getScreenCTM(); }; // めくり中は図が縮んでいるので、判定の前に止める
  const toStage = (x, y) => new DOMPoint(x, y).matrixTransform(ctm().inverse());
  const toScreen = (x, y) => new DOMPoint(x, y).matrixTransform(ctm());

  /* ---------- 絵文字を使わないアイコン ---------- */
  const ico = {
    man: '<svg viewBox="0 0 34 34" fill="#fffdf6" stroke="#2b1b16" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="17" cy="7" r="5"/><path d="M10 14h14l5 10-3 1.500-4-6V32h-4v-8h-2v8h-4V19.500l-4 6L5 24z"/></svg>',
    lens: '<svg viewBox="0 0 34 34" fill="#fffdf6" stroke="#2b1b16" stroke-width="2.6" stroke-linecap="round"><circle cx="14" cy="14" r="10"/><path d="M22 22l8 8" stroke-width="5"/><path d="M9 13c1-3 3-4 5-4" stroke="#ff9a3c"/></svg>',
    bulb: '<svg viewBox="0 0 24 24" fill="#fff" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 15C5 12 5 5 12 5s7 7 4 10v3H8z"/><path d="M10 21h4M12 1v1M3 5l1 1M21 5l-1 1M1 12h1M23 12h-1" fill="none"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="#fffdf6" stroke="#2b1b16" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="14" r="8.500"/><path d="M12 14V9.500M12 14l3 2M9.500 2h5M12 2v3" fill="none"/></svg>',
    cup: '<svg viewBox="0 0 24 24" fill="#fffdf6" stroke="#2b1b16" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M17 12.500c5-1 5 5 0 5M8 8c-2-2 2-3 0-5M13 8c-2-2 2-3 0-5" fill="none"/></svg>',
    crown: '<svg class="crown" viewBox="0 0 24 20" fill="#ffc61a" stroke="#2b1b16" stroke-width="2" stroke-linejoin="round"><path d="M3 17L2 5l6 5 4-8 4 8 6-5-1 12z"/></svg>',
    note: on => `<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V6l11-3v12" fill="none"/><ellipse cx="6.5" cy="18" rx="2.6" ry="2"/><ellipse cx="17.5" cy="15" rx="2.6" ry="2"/>${on ? '' : '<path d="M2 3l20 19" stroke="#e2570a"/>'}</svg>`,
    spk: on => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9v6h4l6 5V4L7 9z" fill="currentColor"/>${on ? '<path d="M17 9c1.500 2 1.500 4 0 6M20 6c3 4 3 8 0 12"/>' : '<path d="M17 9l5 6M22 9l-5 6" stroke="#e2570a"/>'}</svg>`,
    kotsu: '<svg viewBox="0 0 50 56"><path d="M17 16C9 19 5 9 12 6c1-6 11-6 12 0 2-6 13-5 13 2 7 3 2 13-5 9l1 20c8-3 12 7 5 11-1 6-11 6-12 0-2 6-13 5-13-2-7-3-3-13 4-10z" fill="#fff8e2" stroke="#2b1b16" stroke-width="2.800" stroke-linejoin="round"/><circle cx="20.500" cy="24" r="2" fill="#2b1b16"/><circle cx="29.500" cy="24" r="2" fill="#2b1b16"/><path d="M21 29q4 4 8 0" fill="none" stroke="#2b1b16" stroke-width="2.200" stroke-linecap="round"/><ellipse cx="18" cy="29" rx="2.500" ry="1.500" fill="#f59d86"/><ellipse cx="32" cy="29" rx="2.500" ry="1.500" fill="#f59d86"/></svg>'
  };
  const sticker = (p, v, side, card) => {
    const b = card ? paintBox(p, v, side) : bbox(p, v, side); let c = mode().views[v];
    if (card) { const thin = mode().region && Math.min(b.w / b.h, b.h / b.w) < .45, k = Math.max(b.h / 78, b.w / 130) * (thin ? .95 : 2.1); c = { ...c, k, sh: k * 1.7 }; } // 一覧ではどのパーツも同じ線の太さに見せる
    const pad = c.k * (card && mode().region ? 4.6 : 3.4);
    return `<svg viewBox="${b.x - pad} ${b.y - pad} ${b.w + pad * 2} ${b.h + pad * 2}" style="aspect-ratio:${((b.w + pad * 2) / (b.h + pad * 2)).toFixed(3)}">${AF.renderSticker(p.views[v], c, side)}</svg>`;
  };
  const figure = (v, flow) => { // 完成図（見本・拡大・クリア画面で共用）。flow：血液の流れも重ねる
    const m = mode(), c = m.views[v];
    return c.base + [...(c.deco || []), ...m.parts.filter(p => p.views[v]).map(p => ({ z: p.views[v].z, svg: `<g data-part="${p.id}"${p.views[v].op ? ` opacity="${p.views[v].op}"` : ''}>${AF.renderArt(p.views[v], c)}</g>` }))].sort((a, b) => a.z - b.z).map(l => l.svg).join('') + (flow && m.flow ? `<g pointer-events="none">${stream(m.parts, c)}</g>` : '');
  };

  /* ---------- 描画 ---------- */
  function renderTop() {
    $('#bgm').innerHTML = ico.note(S.bgm); $('#bgm').setAttribute('aria-pressed', S.bgm);
    $('#se').innerHTML = ico.spk(S.se); $('#se').setAttribute('aria-pressed', S.se);
    $('#top').innerHTML = `<button id="quit" aria-label="もどって、えらびなおす">‹ もどる</button><h2>${mode().label}<small>${DIFF[S.diff]}・${review ? 'まちがい復習' : STYLE[S.style]}</small></h2><div id="clock">${ico.clock}<b></b></div>`;
    $('#race').hidden = !timed();
    const vs = Object.entries(views()); $('#opts').hidden = vs.length < 2; // 視点が1つだけなら、切りかえは出さない
    $('#views').innerHTML = vs.map(([k, n]) => `<button data-view="${k}" aria-pressed="${k === S.view}">${n}</button>`).join('');
    const z = cfg().zoom; $('#zoom').hidden = !z;
    $('#zoom').innerHTML = [['all', '全身'], ['up', '上'], ['low', '下']].map(([k, n]) => `<button data-zoom="${k}" aria-pressed="${k === S.zoom}" aria-label="${{ all: '全身', up: '上半身を拡大', low: '下半身を拡大' }[k]}">${n}</button>`).join('');
    renderClock();
  }
  const leftMs = () => Math.max(0, limit() * 1000 + game().bonus - game().ms);
  function renderClock() {
    const c = $('#clock b'); if (!c) return; const g = game(), sec = timed() ? Math.ceil(leftMs() / 1000) : Math.floor(g.ms / 1000);
    c.innerHTML = clock(sec).replace(':', '<i>:</i>'); const hurry = timed() && sec <= 10 && !whole(); $('#clock').classList.toggle('hurry', hurry); $('#limit').classList.toggle('hurry', hurry);
    $('#limit i').style.width = `${Math.min(100, leftMs() / limit() / 10)}%`;
    $('#score').innerHTML = `${g.combo > 1 ? `<em>${g.combo}コンボ</em>` : ''}<b>${g.score}</b>点`;
  }
  const targetBox = () => { const c = cfg(); return (S.zoom !== 'all' && c.zoom && c.zoom[S.zoom]) || c.box; };
  let vb = null, vbRaf = 0;
  function setBox(animate) {
    const to = targetBox(), from = vb || to; cancelAnimationFrame(vbRaf);
    const put = t => { vb = from.map((n, i) => n + (to[i] - n) * t); stage.setAttribute('viewBox', vb.join(' ')); };
    if (!animate) return put(1);
    const t0 = performance.now(); (function step(now) { const t = Math.min(1, (now - t0) / 280); put(1 - (1 - t) ** 3); if (t < 1) vbRaf = requestAnimationFrame(step); else drawArrow(); })(t0);
  }
  function renderStage(newId) {
    const m = mode(), c = cfg(), g = game();
    const layers = (c.deco || []).filter(d => !d.need || g.placed.includes(d.need)).map(d => ({ z: d.z, svg: d.svg })); // need：そのパーツを置いたら現れる絵
    for (const p of m.parts) {
      const v = p.views[S.view]; if (!v) continue;
      if (g.placed.includes(p.id)) layers.push({ z: v.z, svg: `<g class="placed${p.id === newId ? ' new' : ''}${g.only && !g.only.includes(p.id) && !whole() ? ' pre' : ''}" data-part="${p.id}" data-z="${v.z}"${v.op ? ` style="opacity:${v.op}"` : ''}>${AF.renderArt(v, c)}</g>` });
      else if (S.diff === 'hint' && !v.passive) layers.push({ z: v.z + (g.only ? 1000 : 0), svg: `<g class="sil">${AF.renderSil(v, c)}</g>` });
    }
    $('#layers').innerHTML = layers.sort((a, b) => a.z - b.z).map(l => l.svg).join('');
    renderFlow(newId);
  }

  /* ---------- 血流たどり：流れる線と、旅をする赤血球 ---------- */
  const BLOOD = { a: ['#f4504e', '#ffb3aa'], v: ['#5f7fd6', '#bccdf8'], m: ['#a372cf', '#dcc6f2'] }; // 動脈血・静脈血・混合血
  const stream = (ps, c) => ps.map(p => `<path class="stream" d="${AF.smooth(p.path, false)}" stroke-width="${(c.k * 1.5).toFixed(1)}" stroke-dasharray="${c.k * 1.4} ${c.k * 4.6}" style="--l:${-c.k * 6}px"/>`).join('');
  const cell = (ox, r) => `<circle r="${r}" fill="${BLOOD[ox][0]}" stroke="#2b1b16" stroke-width="${r * .22}"/><ellipse cy="${-r * .28}" rx="${r * .58}" ry="${r * .28}" fill="${BLOOD[ox][1]}" opacity=".75"/><circle cx="${-r * .3}" cy="${r * .12}" r="${r * .13}" fill="#2b1b16"/><circle cx="${r * .3}" cy="${r * .12}" r="${r * .13}" fill="#2b1b16"/><path d="M${-r * .2} ${r * .4}Q0 ${r * .62} ${r * .2} ${r * .4}" fill="none" stroke="#2b1b16" stroke-width="${r * .13}" stroke-linecap="round"/>`;
  let tripRaf = 0;
  function renderFlow(go) {
    const box = $('#flow'); cancelAnimationFrame(tripRaf); box.innerHTML = ''; if (!mode().flow) return;
    const ps = flowDone(), c = cfg(); if (!ps.length) return;
    box.innerHTML = stream(ps, c) + '<g class="cell"></g>';
    const end = ps.length === mode().flow.length; const cur = [go ? mode().byId[go] : flowPrev()].filter(Boolean); if (!cur.length) { box.querySelector('.cell').remove(); return; } trip(box, go && end ? ps : cur, go ? (end ? 2600 : 900) : 0);
  }
  function trip(box, ps, ms) { // 赤血球が ps の通り道を順に進む（ms=0 なら終点に置く）
    const g = box.querySelector('.cell'), r = 8 / (ctm().a || 1), l = [...box.querySelectorAll('.stream')].slice(-ps.length), len = l.map(e => e.getTotalLength()), sum = len.reduce((a, b) => a + b, 0);
    let was = null; if (matchMedia('(prefers-reduced-motion:reduce)').matches) ms = 0;
    const put = t => { let d = t * sum, i = 0; while (i < l.length - 1 && d > len[i]) d -= len[i++]; const q = l[i].getPointAtLength(Math.min(d, len[i])); if (was !== ps[i].ox) g.innerHTML = cell(was = ps[i].ox, r); g.setAttribute('transform', `translate(${q.x} ${q.y})`); };
    if (!ms) return put(1);
    const t0 = performance.now(); put(0); (function step(now) { const t = Math.max(0, Math.min(1, (now - t0) / ms)); put(t < .5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2); if (t < 1) tripRaf = requestAnimationFrame(step); })(t0);
  }
  function renderAll(turn) {
    renderTop(); $('#frame').innerHTML = AF.frame(mode(), S.view); $('#base').innerHTML = cfg().base; $('#look').textContent = cfg().look || ''; setBox(false); renderStage();
    renderMini();
    renderCards(); renderProgress(); select(null);
    if (turn) { const b = $('#stageBox'); b.classList.remove('turn'); void b.offsetWidth; b.classList.add('turn'); }
    save();
  }
  // ハードは、ぜんぶ置くまで見本をかくす（見えると答えになるため）
  const hidden = () => S.diff === 'hard' && game().placed.length < mode().parts.length;
  function renderMini() {
    const h = hidden(), b = $('#sample'); b.classList.toggle('hid', h); b.setAttribute('aria-label', h ? '見本を見る' : '見本を拡大する'); b.querySelector('small').textContent = h ? 'かくし中' : 'タップで拡大';
    $('#mini').setAttribute('viewBox', cfg().box.join(' ')); $('#mini').innerHTML = h ? AF.frame(mode(), S.view) + cfg().base : figure(S.view);
  }
  function peekSheet() {
    if (game().peek) return sampleSheet(null);
    openModal(`<div class="sheet" role="dialog" aria-modal="true" aria-label="見本を見る"><h2>見本を見る？</h2><p>ハードでは見本をかくしています。見ると、${review ? 'このあと置くパーツは「おぼえた」になりません' : 'この回の星は1つまでになります'}。</p><div class="acts"><button data-no>やめる</button><button class="go">見る</button></div></div>`);
    $('[data-no]').onclick = closeModal; $('#modal .go').onclick = () => { game().peek = true; save(); sampleSheet(null); };
  }
  function renderProgress() {
    const g = game(), n = g.only ? g.only.length : mode().parts.length, k = g.placed.length - (mode().parts.length - n);
    $('#num').textContent = `${k}/${n}`; const bar = $('#bar');
    bar.firstChild.style.cssText = `width:${k / n * 100}%;--u:${k ? 100 / k : 100}%`;
    bar.setAttribute('aria-valuemax', n); bar.setAttribute('aria-valuenow', k);
  }
  function renderCards() {
    const g = game(), m = mode(), left = g.order.filter(id => !g.placed.includes(id)).map(id => m.byId[id]);
    left.sort((a, b) => !!canPlace(b) - !!canPlace(a));
    $('#cards').innerHTML = left.map(p => {
      const ok = canPlace(p), v = ok ? S.view : viewsFor(p)[0], s = AF.sidesOf(p.views[v])[0];
      return `<button class="card${ok ? '' : ' away'}" data-id="${p.id}" aria-label="${p.name}${ok ? '' : '（この視点では置けません）'}">${sticker(p, v, s, true)}${ok ? '' : `<em>${viewsFor(p).map(q => views()[q]).join('／')}で</em>`}<span>${p.kana ? `<i>${p.kana}</i>` : ''}${p.name}</span></button>`;
    }).join('') || `<button class="again">ぜんぶ置けたよ！ もういちど遊ぶ</button>`;
    $('#cards').scrollLeft = 0; lead(); navState();
  }
  function lead() {
    const p = sel && mode().byId[sel], nx = flowNext();
    if (nx) { const at = flowPrev(), nm = q => q.name.replace(/（.*/, ''); $('#lead').innerHTML = `<span>${p ? (S.diff === 'hint' ? `つぎは「${nm(p)}」？ 光る場所へ！` : `つぎは「${nm(p)}」？ どこにある？`) : at ? `「${nm(at)}」の つぎは どこへ？` : `${mode().start}から出発！ まずどこ？`}</span>`; return; }
    $('#lead').innerHTML = `<span>${p ? (S.diff === 'hint' ? `「${p.name}」を光っている場所へ！` : `「${p.name}」はどこにある？`) : 'パーツをえらんで ぴったり配置！'}</span>`;
  }
  const cardOf = id => $(`.card[data-id="${id}"]`);

  /* ---------- 選択と矢印（ヒントありのみ） ---------- */
  function select(id) {
    sel = id; $$('.card').forEach(c => c.classList.toggle('sel', c.dataset.id === id));
    const nx = S.diff === 'hint' && flowNext(), p = nx || (id && mode().byId[id]), hint = p && S.diff === 'hint', v = p && p.views[S.view]; // 血流たどりでは、つぎに流れる場所がいつも光る
    $('#focus').innerHTML = hint ? `<g>${AF.renderSil(v, cfg())}</g>` : '';
    stage.classList.toggle('dim', !!hint && !nx);
    if (hint && !nx) $$('#layers .placed').forEach(e => e.classList.toggle('over', +e.dataset.z > v.z));
    if (hint && S.zoom !== 'all') { // 拡大中に範囲外のパーツを選んだら、全身にもどす
      const z = targetBox(); if (!sidesOf(p).some(s => { const b = bbox(p, S.view, s); return b.cx > z[0] && b.cx < z[0] + z[2] && b.cy > z[1] && b.cy < z[1] + z[3]; })) { S.zoom = 'all'; $$('#zoom button').forEach(q => q.setAttribute('aria-pressed', q.dataset.zoom === 'all')); setBox(false); }
    }
    lead(); drawArrow();
  }
  function drawArrow() {
    const a = $('#arrow'), c = sel && cardOf(sel); a.innerHTML = '';
    if (!playing || !c || drag || S.diff !== 'hint') return;
    const o = $('#app').getBoundingClientRect(), r = c.getBoundingClientRect(), p = flowNext() || mode().byId[sel], b = bbox(p, S.view, sidesOf(p)[0]);
    const x1 = r.left + r.width / 2 - o.left, y1 = r.top - o.top + 8, q = toScreen(b.cx, b.cy), x2 = q.x - o.left, y2 = q.y - o.top, st = $('#stageBox').getBoundingClientRect();
    if (x1 < 0 || x1 > o.width || q.y < st.top || q.y > st.bottom) return;
    const cx = (x1 + x2) / 2 + (x2 < o.width / 2 ? 34 : -34), cy = (y1 + y2) / 2, t = Math.atan2(y2 - cy, x2 - cx), h = 15;
    const d = `M${x1} ${y1}Q${cx} ${cy} ${x2 - Math.cos(t) * 8} ${y2 - Math.sin(t) * 8}`, w = s => `L${x2 - Math.cos(t + s) * h} ${y2 - Math.sin(t + s) * h}`, hd = `M${x2} ${y2}${w(.55)}${w(-.55)}Z`;
    a.innerHTML = `<path d="${d}${hd}" stroke="#fff" stroke-width="12"/><path d="${d}" stroke="#f2650f" stroke-width="6"/><path d="${hd}" stroke="#f2650f" stroke-width="4" style="fill:#f2650f"/>`;
  }

  /* ---------- ドラッグ ---------- */
  const layer = $('#drag');
  function startDrag(e, id) {
    if (locked) return;
    const p = mode().byId[id]; if (!canPlace(p)) return wrongView(p);
    toast(''); select(id); cardOf(id).classList.add('hold');
    drag = { id, p, side: null, scale: ctm().a, touch: e.pointerType !== 'mouse', near: false }; $('#arrow').innerHTML = '';
    AF.audio.fx('pick'); moveDrag(e.clientX, e.clientY);
  }
  function moveDrag(x, y) {
    const d = drag; d.x = x; d.y = y;
    const lift = d.touch ? 52 : 0, s = toStage(x, y - lift), cx = cfg().cx, sides = sidesOf(d.p);
    // 左右ペアのパーツは、からだのどちら側にいるかで向きが変わる
    const side = sides.length === 1 ? sides[0] : d.side && Math.abs(s.x - cx) < 8 ? d.side : s.x < cx ? -1 : 1;
    if (side !== d.side) { d.side = side; d.b = bbox(d.p, S.view, side); layer.innerHTML = sticker(d.p, S.view, side); const g = layer.firstChild, pad = cfg().k * 3.4; d.w = (d.b.w + pad * 2) * d.scale; d.h = (d.b.h + pad * 2) * d.scale; g.style.width = d.w + 'px'; g.style.height = d.h + 'px'; }
    const t = toScreen(d.b.cx, d.b.cy), R = RULE[S.diff], dist = Math.hypot(t.x - x, t.y - (y - lift));
    d.hit = dist < R.r + Math.max(d.b.w, d.b.h) * d.scale * R.size; d.dist = dist;
    if (d.hit && S.diff === 'hard' && rivals(d.p).some(id => sidesOf(mode().byId[id]).some(sd => { const q = bbox(mode().byId[id], S.view, sd), u = toScreen(q.cx, q.cy); return Math.hypot(u.x - t.x, u.y - t.y) > 12 && Math.hypot(u.x - x, u.y - (y - lift)) < dist; }))) d.hit = false; // となりのよく似た骨の場所に近いときは不正解
    const near = d.hit && R.magnet && inTurn(d.p);
    if (near && !d.near) { AF.audio.fx('near'); if (navigator.vibrate) try { navigator.vibrate(8); } catch (e) { /* 非対応 */ } }
    d.near = near; layer.classList.toggle('near', near);
    const px = near ? t.x : x, py = near ? t.y : y - lift;
    layer.style.transition = near || d.was ? 'transform .1s' : ''; d.was = near;
    layer.style.transform = `translate(${px - d.w / 2}px,${py - d.h / 2}px)`; d.px = px; d.py = py;
  }
  function endDrag(cancel) {
    const d = drag; if (!d) return; drag = null;
    const r = $('#stageBox').getBoundingClientRect(), over = d.px > r.left - 10 && d.px < r.right + 10 && d.py > r.top && d.py < r.bottom;
    if (!cancel && d.hit && inTurn(d.p)) { clearLayer(); return place(d.p); }
    const c = cardOf(d.id), q = c.getBoundingClientRect();
    layer.classList.remove('near'); layer.style.transition = 'transform .3s cubic-bezier(.3,1.1,.5,1),opacity .3s'; layer.style.opacity = '.4';
    layer.style.transform = `translate(${q.left + q.width / 2 - d.w / 2}px,${q.top + q.height / 2 - d.h / 2}px)`;
    setTimeout(() => { if (!drag) clearLayer(); c.classList.remove('hold'); c.classList.add('back'); setTimeout(() => c.classList.remove('back'), 400); }, 290);
    if (!cancel && (over || d.hit)) miss(d.p, d.dist < 85, d.hit); else drawArrow();
  }
  function clearLayer() { layer.innerHTML = ''; layer.removeAttribute('style'); layer.className = ''; }

  /* ---------- 判定の結果 ---------- */
  // ハードで取り違えを見分ける相手。部位別では、同じ視点にあるほかのパーツ全部
  const rivals = p => mode().region ? mode().parts.filter(q => q !== p && canPlace(q)).map(q => q.id) : p.rival || [];
  const tapOK = (p, x, y) => hitTest(p, x, y) && !(S.diff === 'hard' && !hitTest(p, x, y, 0) && rivals(p).some(id => hitTest(mode().byId[id], x, y, 0)));
  function hitTest(p, x, y, px = RULE[S.diff].pad) { // タップした点がパーツの形の中か
    const c = cfg(), pad = px * 2 / ctm().a, g = document.createElementNS(NS, 'g');
    g.innerHTML = sidesOf(p).map(s => AF.renderHit(p.views[S.view], c, s, pad)).join(''); $('#fx').append(g);
    const ok = [...g.querySelectorAll('path')].some(e => { const q = new DOMPoint(x, y).matrixTransform(e.getScreenCTM().inverse()); return (e.getAttribute('fill') !== 'none' && e.isPointInFill(q)) || e.isPointInStroke(q); });
    g.remove(); return ok;
  }
  function place(p) {
    const g = game(); if (g.placed.includes(p.id)) return;
    g.placed.push(p.id); sel = null; missOn.flow = 0; select(null); renderStage(p.id);
    stage.classList.add('reveal'); setTimeout(() => stage.classList.remove('reveal'), 1100);
    sidesOf(p).forEach(s => sparkle(bbox(p, S.view, s))); AF.audio.fx('ok', g.placed.length);
    if (timed()) addScore(p);
    if (review && !g.bad[p.id] && !g.peek) forget(p.id); // 復習で、まちがえずに置けたら「おぼえた」
    const c = cardOf(p.id); if (c) c.remove(); if (!$('.card')) renderCards(); navState(); renderProgress(); save();
    if (g.placed.length === mode().parts.length) { toast(''); locked = true; renderMini(); award(); renderClock(); const w = mode().flow ? 2300 : 500, still = f => () => { if (playing && game() === g && whole()) f(); }; setTimeout(still(() => stamp('ゴール！')), w); return setTimeout(still(clear), w + 1100); }
    say(p.name, p.tip, 'くわしく', () => infoSheet(p), 5200);
    const rest = mode().parts.filter(q => !g.placed.includes(q.id));
    if (!rest.some(q => canPlace(q))) setTimeout(() => {
      const n = k => rest.filter(q => canPlace(q, k)).length, v = Object.keys(views()).sort((a, b) => n(b) - n(a))[0]; if (!n(v) || drag || !$('#modal').hidden) return;
      const b = $(`#views [data-view=${v}]`); if (b) b.classList.add('call'); say('この視点はコンプリート！', `のこり${rest.filter(q => canPlace(q, v)).length}個は「${views()[v]}」で置けるよ`, views()[v] + 'へ', () => setView(v), 9000);
    }, 2600);
  }
  // タイムアタックの得点：続けて正解するほど高い。5コンボごとに時間がのびる
  function addScore(p) {
    const g = game(); g.combo++; g.top = Math.max(g.top, g.combo);
    const pt = (100 + Math.min(g.combo - 1, 10) * 20) * (S.diff === 'hard' ? 2 : 1), plus = g.combo % 5 === 0; g.score += pt; if (plus) g.bonus += 5000;
    const b = bbox(p, S.view, sidesOf(p)[0]), q = toScreen(b.cx, b.cy); pop(`+${pt}${g.combo > 1 ? `<small>${g.combo}コンボ！${plus ? ' +5秒' : ''}</small>` : ''}`, 'good', q); renderClock();
  }
  function pop(html, cls, q) { // 得点や時間のふえへりを、その場にふわっと出す
    const o = $('#app').getBoundingClientRect(), r = $('#clock').getBoundingClientRect(), e = document.createElement('div'); q = q || { x: r.left + r.width / 2, y: r.bottom + 12 };
    e.className = 'pop ' + cls; e.innerHTML = html; e.style.left = Math.max(56, Math.min(o.width - 56, q.x - o.left)) + 'px'; e.style.top = q.y - o.top + 'px'; $('#app').append(e); setTimeout(() => e.remove(), 1100);
  }
  function stamp(t) { const r = $('#ready'); r.innerHTML = `<b class="stamp">${t}</b>`; r.className = 'goal'; r.hidden = false; setTimeout(() => { if (r.className === 'goal') r.hidden = true; }, 1050); }
  const weakOf = id => Object.keys(S.weak[id] || {}), weakAll = () => AF.modes.filter(m => weakOf(m.id).length), weakSum = () => weakAll().reduce((n, m) => n + weakOf(m.id).length, 0);
  function forget(id) { const w = S.weak[S.mode]; if (!w) return; delete w[id]; if (!Object.keys(w).length) delete S.weak[S.mode]; }
  function remember(p) { const nx = flowNext(), id = nx && p !== nx ? nx.id : p.id, w = S.weak[S.mode] = S.weak[S.mode] || {}, g = game(); w[id] = (w[id] || 0) + 1; if (g.bad) g.bad[id] = true; } // 血流たどりで順番をまちがえたら、本当のつぎを控える
  function miss(p, close, early) { // early：血流たどりで、場所は合っているが順番がちがう
    const g = game(); remember(p); g.miss++; g.combo = 0; if (timed()) { g.bonus -= 5000; pop('-5秒', 'bad'); } renderClock(); missOn[p.id] = (missOn[p.id] || 0) + 1; save(); AF.audio.fx('ng');
    stage.classList.remove('no'); void stage.getBBox(); stage.classList.add('no'); setTimeout(() => stage.classList.remove('no'), 400);
    drawArrow();
    const nx = flowNext();
    if (nx) {
      const n = (missOn.flow = (missOn.flow || 0) + 1);
      if (S.diff === 'hint' && n > 1) return say('つぎの血管のヒント', nx.info[0].join('：'), '', null, 5200);
      if (early || p !== nx) return say(early ? '場所は合ってる！' : 'つぎは、それじゃないみたい', early ? 'でも、その前に通るところがあるよ' : 'いまの場所から、血液はどこへ流れる？', '', null, 3000);
    }
    if (S.diff === 'hint' && missOn[p.id] > 1) say(p.name + 'のヒント', p.info[0].join('：'), '', null, 4200);
    else say(close ? 'おしい！' : 'ここじゃないみたい', close ? 'もうちょっとだけずらしてみよう' : 'もういちど考えてみよう', '', null, 2200);
  }
  function wrongView(p) { const v = viewsFor(p)[0]; AF.audio.fx('tap'); say(p.name, `いまの視点では置けないよ`, views()[v] + 'へ', () => { setView(v); select(p.id); const c = cardOf(p.id); if (c) c.scrollIntoView({ inline: 'center', block: 'nearest' }); }, 5000); }
  function sparkle(b) {
    const u = 1 / ctm().a, n = 9, cols = ['#ffd21f', '#ff9a3c', '#fff']; let s = '';
    for (let i = 0; i < n; i++) { const a = i / n * 6.283 + .3, r = (26 + Math.random() * 20) * u, k = (5 + Math.random() * 4) * u;
      s += `<path class="spark" style="--x:${(Math.cos(a) * r).toFixed(1)}px;--y:${(Math.sin(a) * r).toFixed(1)}px;animation-delay:${i * 18}ms" d="M${b.cx + Math.cos(a) * b.w * .36} ${b.cy + Math.sin(a) * b.h * .36 - k}l${k * .3} ${k * .7} ${k * .7} ${k * .3} ${-k * .7} ${k * .3} ${-k * .3} ${k * .7} ${-k * .3} ${-k * .7} ${-k * .7} ${-k * .3} ${k * .7} ${-k * .3}z" fill="${cols[i % 3]}" stroke="#2b1b16" stroke-width="${1.2 * u}" stroke-linejoin="round"/>`; }
    const g = document.createElementNS(NS, 'g'); g.innerHTML = s; $('#fx').append(g); setTimeout(() => g.remove(), 1200);
  }

  /* ---------- ふきだし・シート ---------- */
  let toastT = 0;
  function toast(html) { clearTimeout(toastT); $('#toast').innerHTML = html; }
  function say(t, d, btn, fn, ms) {
    toast(`<div class="msg">${ico.kotsu}<div><b>${t}</b><p>${d}</p></div>${btn ? `<button>${btn}</button>` : ''}</div>`);
    if (btn) $('#toast button').onclick = () => { toast(''); fn(); }; toastT = setTimeout(() => toast(''), ms || 4000);
  }
  const infoHTML = p => `<h3>${p.name}<small>${p.kana ? p.kana + '　' : ''}${p.en}</small></h3><dl>${p.info.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl><p>${p.tip}</p>`;
  let back = null;
  function openModal(html) { back = back || document.activeElement; const m = $('#modal'); m.innerHTML = html; m.hidden = false; const x = m.querySelector('.x,.go'); if (x) { x.focus({ preventScroll: true }); } m.querySelectorAll('.x').forEach(b => (b.onclick = closeModal)); }
  function closeModal() { $('#modal').hidden = true; $('#modal').innerHTML = ''; if (back && back.isConnected) back.focus({ preventScroll: true }); back = null; }
  function infoSheet(p) { openModal(`<div class="sheet" role="dialog" aria-modal="true" aria-label="${p.name}"><button class="x" aria-label="とじる">✕</button><h2><small>もっと知る</small>${p.name}</h2><div class="info">${infoHTML(p)}</div></div>`); }
  function sampleSheet(id, v = S.view) {
    const m = mode(), c = m.views[v], all = game().placed.length === m.parts.length, list = (m.flow && !all ? game().order.map(i => m.byId[i]) : m.parts).filter(p => p.views[v]); // 血流たどりは、解き終わるまで順番を見せない
    if (id && !m.byId[id].views[v]) id = null;
    openModal(`<div class="sheet full" role="dialog" aria-modal="true" aria-label="見本"><button class="x" aria-label="とじる">✕</button><h2>見本<small>パーツをタップすると、名前と解説が見られるよ</small></h2>
      <div class="seg">${Object.entries(views()).map(([k, n]) => `<button data-v="${k}" aria-pressed="${k === v}">${n}</button>`).join('')}</div>
      <div class="big"><svg viewBox="${c.box.join(' ')}">${figure(v, all)}</svg></div>
      <div class="chips">${list.map((p, i) => `<button data-c="${p.id}">${m.flow && all ? i + 1 + '　' : ''}${p.name}</button>`).join('')}</div><div class="info"></div></div>`);
    const root = $('#modal'), pick = q => {
      id = q; const big = root.querySelector('.big'); big.classList.toggle('pick', !!q);
      big.querySelectorAll('[data-part]').forEach(e => e.classList.toggle('on', e.dataset.part === q));
      root.querySelectorAll('.chips button').forEach(b => { b.classList.toggle('on', b.dataset.c === q); if (b.dataset.c === q) b.parentNode.scrollTo({ left: b.offsetLeft - b.parentNode.offsetWidth / 2 + b.offsetWidth / 2, behavior: 'smooth' }); });
      root.querySelector('.info').innerHTML = q ? infoHTML(m.byId[q]) : ''; root.querySelector('.info').hidden = !q;
    };
    root.querySelectorAll('[data-v]').forEach(b => (b.onclick = () => { AF.audio.fx('tap'); sampleSheet(id, b.dataset.v); }));
    root.querySelectorAll('[data-c]').forEach(b => (b.onclick = () => pick(b.dataset.c === id ? null : b.dataset.c)));
    root.querySelector('.big').onclick = e => { const g = e.target.closest('[data-part]'); pick(g && g.dataset.part !== id ? g.dataset.part : null); };
    pick(id || null);
  }
  function resetSheet() {
    openModal(`<div class="sheet" data-pause role="dialog" aria-modal="true" aria-label="はじめから"><h2>はじめからやりなおす？</h2><p>「${mode().label}・${DIFF[S.diff]}」で置いたパーツが、ぜんぶもどります。</p><div class="acts"><button data-no>やめる</button><button class="go">やりなおす</button></div></div>`);
    $('[data-no]').onclick = closeModal; $('#modal .go').onclick = () => { closeModal(); begin(); };
  }
  function restart() { S.games[gkey()] = fresh(); locked = false; missOn = {}; toast(''); AF.audio.fx('tap'); renderAll(true); }
  // 終わったときに1回だけ、星・得点・ベストをきめる
  function award() {
    if (review) { save(); return 0; }
    const g = game(), k = rkey(), st = g.peek ? 1 : g.miss === 0 ? 3 : g.miss <= 4 ? 2 : 1; if (g.done) return st; g.done = true;
    S.stars[k] = Math.max(S.stars[k] || 0, st);
    if (timed()) { g.rest = Math.floor(leftMs() / 1000); g.plus = g.rest * 10; g.score += g.plus; const b = S.best[k]; g.rec = !b ? 'first' : g.score > b.score ? 'new' : ''; if (g.rec) S.best[k] = { score: g.score, ms: g.ms }; }
    save(); return st;
  }
  const spent = ms => { const t = Math.round(ms / 1000); return `${Math.floor(t / 60)}分${String(t % 60).padStart(2, '0')}秒`; };
  function clear() {
    if (review) return reviewEnd();
    const g = game(), st = award(); renderTop(); AF.audio.fx('clear');
    const i = AF.modes.findIndex(m => m.id === S.mode), nx = AF.modes[(i + 1) % AF.modes.length], hard = S.diff === 'hint';
    openModal(`<div class="sheet clear" role="dialog" aria-modal="true" aria-label="クリア"><h2>${[...'かんせい！'].map((c, i) => `<i style="--i:${i}">${c}</i>`).join('')}</h2>
      <div class="stars" aria-label="星${st}つ">${[0, 1, 2].map(i => `<i class="${i < st ? 'on' : ''}" style="--i:${i}">★</i>`).join('')}</div>
      <div class="fig"><svg viewBox="${cfg(firstView()).box.join(' ')}">${figure(firstView(), true)}</svg></div>
      ${timed() ? `<div class="result"><b>${g.score}<small>点</small></b>${g.rec ? `<em>${g.rec === 'new' ? 'ベスト更新！' : 'はじめての記録！'}</em>` : `<span>ベスト ${S.best[rkey()].score}点</span>`}</div>` : ''}
      <p>${mode().label}・${DIFF[S.diff]}<br>タイム ${spent(g.ms)}　ミス ${g.miss}回${timed() ? `<br>最大 ${g.top}コンボ　のこり時間 +${g.plus}点` : ''}</p>
      <div class="acts"><button data-a="again">もういちど</button><button data-a="review">見本で復習</button><button data-a="menu">えらぶ画面へ</button></div>${g.miss && weakOf(S.mode).length ? `<div class="acts"><button data-a="weak">まちがえた ${weakOf(S.mode).length}こを 復習する</button></div>` : ''}
      <div class="acts"><button class="go" data-a="next">${hard ? 'ハードにちょうせん' : `つぎは「${nx.label}」`}</button></div></div>
      ${Array.from({ length: 34 }, (_, i) => `<i class="conf" style="left:${Math.random() * 100}%;background:${['#f2650f', '#ffe04a', '#6fbe3c', '#62bbf0', '#f89fa2'][i % 5]};--t:${2.6 + Math.random() * 2.2}s;--d:${Math.random() * 1.2}s;--x:${Math.random() * 120 - 60}px;--r:${Math.random() * 900 - 450}deg"></i>`).join('')}`);
    $('[data-a=again]').onclick = () => { closeModal(); begin(); };
    weakBtn();
    $('[data-a=review]').onclick = () => sampleSheet(null, firstView());
    $('[data-a=menu]').onclick = () => { closeModal(); listPage(); };
    $('[data-a=next]').onclick = () => { closeModal(); if (hard) S.diff = 'hard'; else { S.mode = nx.id; S.diff = 'hint'; } setupPage(S.mode); };
  }
  const weakBtn = () => { const b = $('[data-a=weak]'); if (b) b.onclick = () => { closeModal(); startReview(S.mode); }; };
  // まちがい復習のおわり：おぼえた分と、もう1回の分を分けて見せる
  function reviewEnd() {
    const g = game(), left = weakOf(S.mode), got = g.only.filter(i => !left.includes(i)), again = g.only.filter(i => left.includes(i)), q = review.queue.filter(i => weakOf(i).length), nx = q.length && AF.modes.find(m => m.id === q[0]), name = i => `<li>${mode().byId[i].name}</li>`;
    renderTop(); AF.audio.fx('clear'); save();
    openModal(`<div class="sheet clear rev" role="dialog" aria-modal="true" aria-label="復習おわり"><h2>${again.length ? 'ふくしゅう おわり！' : 'ぜんぶ おぼえた！'}</h2><p>${nameOf(mode())}・${DIFF[S.diff]}</p>
      <div class="lists">${got.length ? `<div><h3>おぼえた ${got.length}こ</h3><ul>${got.map(name).join('')}</ul></div>` : ''}${again.length ? `<div class="ag"><h3>もう1回 ${again.length}こ</h3><ul>${again.map(name).join('')}</ul></div>` : ''}</div>
      <div class="acts">${again.length ? '<button data-a="again">もう1回の分を やる</button>' : ''}<button data-a="list">復習リストへ</button></div>
      <div class="acts"><button class="go" data-a="next">${nx ? `つぎは「${nameOf(nx)}」${weakOf(nx.id).length}こ` : 'さいしょの画面へ'}</button></div></div>`);
    if (again.length) $('[data-a=again]').onclick = () => { closeModal(); startReview(S.mode, q); };
    $('[data-a=list]').onclick = () => { closeModal(); weakPage(); };
    $('[data-a=next]').onclick = () => { closeModal(); if (nx) startReview(nx.id, q.slice(1)); else home(); };
  }
  function startReview(id, queue = []) { S.mode = id; const only = mode().parts.map(p => p.id).filter(i => weakOf(id).includes(i)); if (!only.length) return weakPage(); review = { only, queue: queue.filter(i => i !== id) }; begin(); }
  function timeUp() {
    endDrag(true); press = null; locked = true; select(null); toast(''); AF.audio.fx('up'); const g = game(), n = mode().parts.length, k = g.placed.length; g.over = true; save();
    openModal(`<div class="sheet clear over" data-pause role="dialog" aria-modal="true" aria-label="タイムアップ"><h2>タイムアップ！</h2><div class="result"><b>${k}<small>／${n}こ</small></b><span>${g.score}点</span></div>
      <p>${k >= n * .7 ? 'あと少し！ もう1回でいけそう！' : 'じっくりで覚えてから、もう1回ためしてみよう'}</p>
      <div class="acts"><button data-a="calm">つづきを じっくり</button><button data-a="menu">えらぶ画面へ</button></div>${g.miss && weakOf(S.mode).length ? `<div class="acts"><button data-a="weak">まちがえた ${weakOf(S.mode).length}こを 復習する</button></div>` : ''}<div class="acts"><button class="go" data-a="again">もういちど</button></div></div>`);
    $('[data-a=again]').onclick = () => { closeModal(); begin(); };
    $('[data-a=menu]').onclick = () => { closeModal(); listPage(); };
    weakBtn();
    $('[data-a=calm]').onclick = () => { // 置いたところから、時間制限なしで続ける（前のじっくりの分も残す）
      closeModal(); S.style = 'calm'; const c = game(); if (c.placed.length === n) S.games[gkey()] = { ...fresh(), order: g.order, placed: g.placed.slice(), miss: g.miss, ms: g.ms, peek: g.peek };
      else { c.placed = mode().parts.map(p => p.id).filter(i => c.placed.includes(i) || g.placed.includes(i)); c.miss = Math.max(c.miss, g.miss); c.ms = Math.max(c.ms, g.ms); c.peek = c.peek || g.peek; }
      begin(true);
    };
  }

  /* ---------- パズルのページを開く：よーい → スタート！ ---------- */
  let readyT = 0;
  function openPlay() { playing = true; $('#app').classList.remove('menu'); $('#menu').innerHTML = ''; }
  function begin(resume) {
    if (!S.howto) return howto(() => begin(resume));
    clearTimeout(readyT); if (!resume) S.games[gkey()] = fresh(); if (!timed() && !review) S.last = { mode: S.mode, diff: S.diff };
    S.view = firstView(); if (review) S.view = Object.keys(views()).find(v => review.only.some(i => canPlace(mode().byId[i], v))) || S.view; // まちがえたパーツのある視点から
    S.zoom = 'all'; missOn = {}; toast(''); openPlay(); locked = true; renderAll();
    const r = $('#ready'), n = mode().parts.length - game().placed.length;
    r.className = 'go'; r.hidden = false; r.innerHTML = `<b>よーい…</b><p>${review ? 'まちがえた所を もう一度' : mode().flow ? '血液が流れる順に' : S.diff === 'hint' ? '光る場所をヒントに' : '影も見本もなしで'}<br>${resume ? 'のこり' : ''}<em>${n}こ</em> ぜんぶ置いたら ゴール！${timed() ? `<br>制限時間 <em>${jp(limit())}</em>` : ''}</p>`; AF.audio.fx('ready');
    readyT = setTimeout(() => {
      r.innerHTML = '<b class="stamp">スタート！</b>'; AF.audio.fx('go'); last = performance.now(); locked = false; r.classList.add('open');
      readyT = setTimeout(() => { r.hidden = true; if (r.className === 'go open' && !sel && !drag && !game().placed.length) !review && say(mode().flow ? '血流たどり' : 'やりかた', mode().flow ? (S.diff === 'hint' ? '光っている場所に、つぎの血管を置こう！' : '血液が流れる順に、置いていこう！') : '下のパーツを、上に引き出して置こう！', '', null, 3400); }, 700);
    }, 1500);
  }
  // 時計。タイムアタックは、解説や見本を見ているあいだも進む（やめる確認のときだけ止まる）
  let last = performance.now(), lastSec = 0;
  function tick() {
    const now = performance.now(), dt = Math.min(1000, now - last); last = now; if (!playing || locked || document.hidden || matchMedia('(max-height:430px) and (orientation:landscape)').matches) return;
    if (timed() ? $('#modal [data-pause]') : !$('#modal').hidden) return; const g = game(); if (whole()) return;
    const was = g.ms; g.ms += dt; renderClock(); if ((g.ms / 10000 | 0) !== (was / 10000 | 0)) save(); if (!timed()) return;
    const sec = Math.ceil(leftMs() / 1000); if (sec <= 5 && sec > 0 && sec !== lastSec) AF.audio.fx('tick'); lastSec = sec; if (leftMs() <= 0) timeUp();
  }
  function quit() {
    if (!timed() || whole() || !game().placed.length) return listPage();
    openModal(`<div class="sheet" data-pause role="dialog" aria-modal="true" aria-label="やめる"><h2>とちゅうでやめる？</h2><p>タイムアタックは、つぎにはじめるとき最初からになります。</p><div class="acts"><button data-no>つづける</button><button class="go">やめる</button></div></div>`);
    $('[data-no]').onclick = closeModal; $('#modal .go').onclick = () => { closeModal(); listPage(); };
  }

  // 選ぶ画面をとばして開く（自動テスト用）
  function setMode(id) { review = null; clearTimeout(readyT); $('#ready').hidden = true; S.style = 'calm'; S.howto = true; locked = false; openPlay(); S.mode = id; S.zoom = 'all'; if (!cfg()) S.view = firstView(); if (mode().region) S.view = firstView(); missOn = {}; AF.audio.fx('tap'); toast(''); renderAll(true); if (mode().flow && !game().placed.length) say('血流たどり', S.diff === 'hint' ? '血液が流れる順に、光っている場所へ置こう！' : '血液が流れる順に、置いていこう！', '', null, 3400); }
  /* ---------- 選ぶ画面：全体像か部位別か → どれにするか → 遊びかた ---------- */
  const KIND = { 骨: ['骨'], 筋肉: ['頭・体幹の筋', '上肢の筋', '下肢の筋'], 臓器: ['胸・腹の臓器', '泌尿器・生殖器', '口・のど・目・耳・皮膚'], 血管: ['血流たどり', '血管・リンパ'], '脳・神経': ['脳・神経'] };
  const WHOLE = { organ: '肺・心臓・胃など、内臓の場所', bone: '頭からつま先までの骨', muscle: 'からだを動かす、大きな筋肉' };
  const fig = m => { const now = S.mode; S.mode = m.id; const v = m.thumb || firstView(), h = `<svg viewBox="${(m.thumbBox || cfg(v).box).join(' ')}" aria-hidden="true">${figure(v)}</svg>`; S.mode = now; return h; };
  const medal = m => ['hint', 'hard'].map(d => `${S.stars[m.id + '-' + d] ? '★' : ''}`).join('') + (S.best[m.id + '-hint'] || S.best[m.id + '-hard'] ? ico.crown : '');
  const nameOf = m => m.id === 'muscle' ? '筋肉' : m.label, calmGame = (m, d) => S.games[m.id + '-' + d], doing = (m, d) => { const g = calmGame(m, d), n = g ? g.placed.length : 0; return n && n < m.parts.length ? n : 0; };
  function page(html, cls) {
    if (review) { review = null; dropReview(); }
    clearTimeout(readyT); playing = false; locked = true; $('#ready').hidden = true; toast(''); cancelAnimationFrame(tripRaf); $('#arrow').innerHTML = ''; $('#app').classList.add('menu'); const e = $('#menu'); e.className = cls; e.innerHTML = html; e.scrollTop = 0; save();
    e.querySelectorAll('[data-back]').forEach(b => (b.onclick = () => { AF.audio.fx('tap'); b.dataset.back === 'home' ? home() : listPage(); }));
  }
  const head = (back, t, sub) => `<div class="mh"><button data-back="${back}">‹ もどる</button><h2>${t}<small>${sub}</small></h2></div>`;
  const count = l => { const n = l.filter(m => S.stars[m.id + '-hint'] || S.stars[m.id + '-hard']).length; return `<i class="done">クリア ${n}／${l.length}</i>`; };
  function home() {
    const w = AF.modes.filter(m => !m.region), r = AF.modes.filter(m => m.region), l = S.last, lm = l && AF.modes.find(m => m.id === l.mode), n = lm && doing(lm, l.diff);
    page(`<p class="hi">からだのパーツを、正しい場所にはめるパズル</p><h2 class="ask">どっちであそぶ？</h2>
      <button class="big1" data-go="whole"><span>${fig(w[0])}</span><div><b>${ico.man}全体像</b><p>からだ全体に、臓器・骨・筋肉を置く</p><em>はじめての人は こっち</em>${count(w)}</div></button>
      <button class="big1" data-go="region"><span>${fig(AF.modes.find(m => m.id === 'r-heart') || r[0])}</span><div><b>${ico.lens}部位別</b><p>手・心臓・血管など、1か所をくわしく</p><em>しっかり覚えたい人は こっち</em>${count(r)}</div></button>
      ${n ? `<button class="cont" data-go="cont"><b>つづきから</b><span>${nameOf(lm)}・${DIFF[l.diff]}　${n}／${lm.parts.length}こ</span></button>` : ''}<button class="cont" data-go="weak"><b>まちがい復習</b><span>${weakSum() ? `まちがえたパーツ <em>${weakSum()}こ</em>` : 'まちがえたパーツが、ここに集まる'}</span></button><button class="cont" data-go="how"><b>あそびかた</b><span>1分でわかる、3つのこと</span></button>`, 'home');
    $$('#menu [data-go]').forEach(b => (b.onclick = () => { AF.audio.fx('tap'); const g = b.dataset.go; if (g === 'whole') wholePage(); else if (g === 'region') regionPage(); else if (g === 'how') howto(); else if (g === 'weak') weakPage(); else { S.mode = l.mode; S.diff = l.diff; S.style = 'calm'; begin(true); } }));
  }
  const listPage = () => review ? weakPage() : mode().region ? regionPage() : wholePage();
  function weakPage() { // まちがい復習：部位ごとのリスト
    page(head('home', 'まちがい復習', '1回で置けたら「おぼえた」'), 'list setup weak'); // review を終わらせてから中身を作る
    const l = weakAll(), hard = S.diff === 'hard', e = document.createElement('div'); e.className = 'wk';
    e.innerHTML = l.length ? `<div class="two">${['hint', 'hard'].map(d => `<button data-diff="${d}" aria-pressed="${S.diff === d}">${d === 'hint' ? ico.bulb : ''}<b>${DIFF[d]}</b><small>${d === 'hint' ? '影と矢印が出る' : '影も見本もなし'}</small></button>`).join('')}</div>
      <div class="rows">${l.map(m => { const w = weakOf(m.id); return `<button class="cont" data-r="${m.id}"><i>${fig(m)}</i><div><b>${nameOf(m)}<em>${w.length}こ</em></b><span>${m.parts.filter(p => w.includes(p.id)).map(p => p.name).join('・')}</span></div></button>`; }).join('')}</div>
      <div class="start"><div class="acts"><button class="go" data-all>ぜんぶ復習する ${weakSum()}こ</button></div></div>`
      : `<p class="none"><b>まちがえたパーツは ありません</b>パズルでまちがえると、そのパーツがここに集まります。<br>まちがえた所だけを、もう一度れんしゅうできます。</p>`;
    $('#menu').append(e);
    $$('#menu [data-diff]').forEach(q => (q.onclick = () => { AF.audio.fx('tap'); S.diff = q.dataset.diff; weakPage(); }));
    $$('#menu [data-r]').forEach(q => (q.onclick = () => { AF.audio.fx('tap'); startReview(q.dataset.r); }));
    const a = $('#menu [data-all]'); if (a) a.onclick = () => startReview(l[0].id, l.slice(1).map(m => m.id));
  }
  function wholePage() {
    page(head('home', '全体像', 'どれを置く？') + `<div class="three">${AF.modes.filter(m => !m.region).map(m => `<button class="big1" data-r="${m.id}"><span>${fig(m)}</span><div><b>${nameOf(m)}</b><p>${WHOLE[m.id] || ''}</p><em>${m.parts.length}パーツ</em><i class="st">${medal(m)}</i></div></button>`).join('')}</div>`, 'list');
    $$('#menu [data-r]').forEach(b => (b.onclick = () => { AF.audio.fx('tap'); setupPage(b.dataset.r); }));
  }
  function regionPage(kind) {
    const list = AF.modes.filter(m => m.region); kind = kind || Object.keys(KIND).find(k => KIND[k].includes(mode().group)) || '骨'; const gs = KIND[kind];
    page(head('home', '部位別', 'どの部位にする？') + `<nav class="seg">${Object.keys(KIND).map(k => `<button data-k="${k}" aria-pressed="${k === kind}">${k}</button>`).join('')}</nav><div class="regs">${gs.map(g => `${gs.length > 1 ? `<h3>${g}</h3>${g === '血流たどり' ? '<p>血液が流れる順に、置いていこう</p>' : ''}` : ''}<div>${list.filter(m => m.group === g).map(m => {
      const n = doing(m, S.diff); return `<button data-r="${m.id}"${m.id === S.mode ? ' class="on"' : ''}><span>${fig(m)}</span><b>${m.label}</b><small>${n ? `つづき ${n}/${m.parts.length}` : `${m.parts.length}パーツ`}</small><i>${medal(m)}</i></button>`; }).join('')}</div>`).join('')}</div>`, 'list region');
    $$('#menu [data-k]').forEach(b => (b.onclick = () => { AF.audio.fx('tap'); if (b.dataset.k !== kind) regionPage(b.dataset.k); }));
    const cur = $('#menu .regs .on'), box = $('#menu .regs'); if (cur) box.scrollTop += cur.getBoundingClientRect().top - box.getBoundingClientRect().top - 34; // 前に選んだ部位のところから
    $$('#menu [data-r]').forEach(b => (b.onclick = () => { AF.audio.fx('tap'); setupPage(b.dataset.r); }));
  }
  function setupPage(id) { // 遊びかたを決めて、スタートを押すところ
    S.mode = id; S.view = firstView(); S.zoom = 'all'; const m = mode(), n = m.parts.length, hard = S.diff === 'hard', c = timed() ? 0 : doing(m, S.diff), b = S.best[rkey()], t = jp(limit());
    const opt = (k, v, on, ic, name, txt) => `<button data-${k}="${v}" aria-pressed="${on}">${ic}<b>${name}</b><small>${txt}</small></button>`;
    page(head('list', nameOf(m), m.region ? m.group : '全体像') + `<div class="set"><div class="pic${hard ? ' hid' : ''}">${hard ? `<svg viewBox="${cfg().box.join(' ')}" aria-hidden="true">${AF.frame(m, S.view) + cfg().base}</svg>` : fig(m)}</div>
      <h3>むずかしさ</h3><div class="two">${opt('diff', 'hint', !hard, ico.bulb, 'ヒントあり', '影と矢印が出る')}${opt('diff', 'hard', hard, '', 'ハード', '影も見本もなし')}</div>
      <h3>あそびかた</h3><div class="two">${opt('style', 'time', timed(), ico.clock, 'タイムアタック', `制限時間 ${t}。コンボで高得点`)}${opt('style', 'calm', !timed(), ico.cup, 'じっくり', '時間制限なし。途中でやめてもOK')}</div></div>
      <div class="start"><p>ゴール：<b>${n}こ</b> ぜんぶ置く${timed() ? `（<b>${t}</b> 以内）` : ''}${timed() && b ? `<br><small>ベスト ${b.score}点・${spent(b.ms)}</small>` : ''}</p>${c ? `<div class="acts"><button data-start="new">はじめから</button><button class="go" data-start="on">つづきから ${c}/${n}</button></div>` : '<div class="acts"><button class="go" data-start="new">スタート！</button></div>'}</div>`, 'list setup');
    $$('#menu [data-diff]').forEach(q => (q.onclick = () => { AF.audio.fx('tap'); S.diff = q.dataset.diff; setupPage(id); }));
    $$('#menu [data-style]').forEach(q => (q.onclick = () => { AF.audio.fx('tap'); S.style = q.dataset.style; setupPage(id); }));
    $$('#menu [data-start]').forEach(q => (q.onclick = () => begin(q.dataset.start === 'on')));
  }
  function howto(then) { // はじめて遊ぶ前に1回だけ自動で出る
    const o = AF.modes[0], p = o.byId.heart || o.parts[0], v = o.views.front, now = S.mode; S.mode = o.id; const st = sticker(p, 'front', AF.sidesOf(p.views.front)[0], true); S.mode = now;
    const b = v.box, sil = `<svg viewBox="${b.join(' ')}">${v.base}${AF.renderSil(p.views.front, v)}</svg>`, dn = `<svg viewBox="${b.join(' ')}">${v.base}${AF.renderArt(p.views.front, v)}</svg>`;
    openModal(`<div class="sheet how" data-pause role="dialog" aria-modal="true" aria-label="あそびかた"><h2>あそびかた</h2><ol><li><span class="h1">${st}<i></i></span><div><b>1. 引き出す</b><p>下にならんだパーツを、指で上へ引き出す</p></div></li><li><span>${sil}</span><div><b>2. はめる</b><p>影の形にあわせて、指をはなす。光る所が正しい場所</p></div></li><li><span>${dn}</span><div><b>3. ぜんぶ置いたら ゴール！</b><p>置いたパーツをタップすると、解説が見られる</p></div></li></ol><div class="acts"><button class="go">${then ? 'わかった！' : 'とじる'}</button></div></div>`);
    $('#modal .go').onclick = () => { AF.audio.fx('tap'); S.howto = true; save(); closeModal(); if (then) then(); };
  }
  function setView(v) { if (v === S.view) return; S.view = v; AF.audio.fx('flip'); toast(''); renderAll(true); }

  /* ---------- 操作 ---------- */
  $('#app').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (b.closest('#menu')) return; // 選ぶ画面は、それぞれのボタンで動く
    if (locked && !b.classList.contains('snd') && b.id !== 'quit' && !b.classList.contains('again') && b.id !== 'sample') return;
    if (b.id === 'quit') { AF.audio.fx('tap'); quit(); }
    else if (d.view) setView(d.view);
    else if (d.zoom) { S.zoom = d.zoom; AF.audio.fx('tap'); $('#arrow').innerHTML = ''; $$('#zoom button').forEach(q => q.setAttribute('aria-pressed', q === b)); setBox(true); save(); }
    else if (b.id === 'bgm') { S.bgm = !S.bgm; AF.audio.bgm(S.bgm); renderTop(); save(); }
    else if (b.id === 'se') { S.se = !S.se; AF.audio.se = S.se; AF.audio.fx('tap'); renderTop(); save(); }
    else if (b.id === 'sample') { AF.audio.fx('tap'); hidden() ? peekSheet() : sampleSheet(null); }
    else if (b.id === 'reset') resetSheet();
    else if (b.classList.contains('again')) begin();
    else if (b.classList.contains('nav')) $('#cards').scrollBy({ left: b.classList.contains('next') ? 260 : -260, behavior: 'smooth' });
    else if (b.classList.contains('card') && e.detail === 0) tapCard(d.id); // キーボード操作
  });
  function tapCard(id) { if (locked) return; const p = mode().byId[id]; if (!canPlace(p)) return wrongView(p); AF.audio.fx('tap'); toast(''); select(sel === id ? null : id); }

  // パーツ一覧：横になぞるとスクロール、上に引き出すとドラッグ（マウスはどの向きでもドラッグ）
  let press = null;
  const cards = $('#cards');
  cards.addEventListener('pointerdown', e => { const c = e.target.closest('.card'); if (!c || press || drag || (e.pointerType === 'mouse' && e.button)) return; press = { id: c.dataset.id, x: e.clientX, y: e.clientY, pid: e.pointerId, mouse: e.pointerType === 'mouse' }; });
  addEventListener('pointermove', e => {
    if (press && e.pointerId === press.pid && !drag) {
      const dx = e.clientX - press.x, dy = e.clientY - press.y;
      if (press.mouse ? Math.hypot(dx, dy) > 5 : dy < -7 && -dy > Math.abs(dx) * .7) { const id = press.id; startDrag(e, id); if (!drag) press = null; }
      else if (Math.abs(dx) > 10) press.scroll = true;
    } else if (drag && press && e.pointerId === press.pid) moveDrag(e.clientX, e.clientY);
  });
  addEventListener('pointerup', e => { if (!press || e.pointerId !== press.pid) return; const p = press; press = null; if (drag) { moveDrag(e.clientX, e.clientY); endDrag(); } else if (!p.scroll && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 10) tapCard(p.id); });
  addEventListener('pointercancel', e => { if (press && e.pointerId === press.pid) { press = null; endDrag(true); } });
  addEventListener('blur', () => { press = null; endDrag(true); });
  addEventListener('touchmove', e => { if (drag && e.cancelable) e.preventDefault(); }, { passive: false }); // ドラッグ中は画面を動かさない
  addEventListener('gesturestart', e => e.preventDefault()); addEventListener('contextmenu', e => { if (e.target.closest('#app')) e.preventDefault(); }); addEventListener('dragstart', e => e.preventDefault());
  cards.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { cards.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
  function navState() { $('.prev').disabled = cards.scrollLeft < 4; $('.next').disabled = cards.scrollLeft > cards.scrollWidth - cards.clientWidth - 4; }
  cards.addEventListener('scroll', () => { navState(); drawArrow(); });

  // 人体をタップ：選択中なら配置、そうでなければ解説
  let down = null; const box = $('#stageBox');
  box.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
  box.addEventListener('pointerup', e => {
    if (locked || !down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) return; down = null;
    if (!sel) { const g = e.target.closest('.placed'); if (g) { AF.audio.fx('tap'); infoSheet(mode().byId[g.dataset.part]); } return; }
    const p = mode().byId[sel]; const ok = tapOK(p, e.clientX, e.clientY); if (ok && inTurn(p)) place(p); else miss(p, false, ok);
  });
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal' && !$('.clear')) closeModal(); });
  addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('#modal').hidden) { if (!$('.over')) closeModal(); } else if (playing && !locked) select(null); } });
  addEventListener('resize', () => { if (drag) { press = null; endDrag(true); } drawArrow(); navState(); });

  // プレイ時間（画面を見ているあいだだけ数える）
  setInterval(tick, 200);

  AF.audio.se = S.se; AF.audio.want = S.bgm;
  // 自動テスト（tools/selftest.js）用の入口
  AF.test = {
    get state() { return S; }, setMode, setDiff(d) { S.diff = d; missOn = {}; toast(''); locked = false; renderAll(); }, home, setupPage, weakPage, startReview, begin, tick, limit, get locked() { return locked; }, game, bbox, toScreen, place: id => place(mode().byId[id]), redraw: () => renderAll(), reset: restart,
    inside(p, side) { const b = bbox(p, S.view, side); for (let i = 0; i < 400; i++) { const q = toScreen(b.x + b.w * ((i % 20) + .5) / 20, b.y + b.h * ((i * 7 / 20 | 0) % 20 + .5) / 20); if (hitTest(p, q.x, q.y, 0)) return q; } return toScreen(b.cx, b.cy); }
  };
  renderTop(); home(); if (document.fonts) document.fonts.ready.then(drawArrow);
})();
