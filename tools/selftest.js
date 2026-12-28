/* 自動テスト：ブラウザのコンソールに貼ると、全モード×難易度×視点の配置をポインター操作で確認する */
(async (only = window.AF_ONLY) => {
  const wait = ms => new Promise(r => setTimeout(r, ms)), $ = s => document.querySelector(s), bad = []; let ok = 0;
  const ev = (el, t, x, y) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'mouse', button: 0 }));
  AF.audio.se = false;
  for (const m of AF.modes.filter(m => !only || only.includes(m.id))) for (const diff of ['hint', 'hard']) for (const v of Object.keys(m.views)) for (const how of ['drag', 'tap', 'wrong']) {
    AF.test.setMode(m.id); // 選ぶ画面をとばして必ず開く
     AF.test.setDiff(diff); $(`[data-view=${v}]`).click(); const z = $('[data-zoom=all]'); if (z) z.click(); await wait(300);
    for (const p of m.parts.filter(p => p.views[v] && !p.views[v].passive)) {
      const g = AF.test.game(); g.placed = m.parts.filter(q => q !== p).slice(0, 1).map(q => q.id); // 1個だけ置いた状態から
      for (const s of AF.sidesOf(p.views[v])) {
        g.placed = g.placed.filter(i => i !== p.id); if (!$(`.card[data-id=${p.id}]`)) AF.test.redraw();
        const k = $(`.card[data-id=${p.id}]`), r = k.getBoundingClientRect(), b = AF.test.bbox(p, v, s), t = AF.test.toScreen(b.cx, b.cy); let x = t.x, y = t.y;
        if (how === 'wrong') { x += b.cx > (m.region ? 170 : 200) ? -95 : 95; y += y > 330 ? -120 : 120; }
        if (how === 'tap') { // 形の中の点をさがす
          const q = AF.test.inside(p, s); x = q.x; y = q.y; ev(k, 'pointerdown', r.left + 9, r.top + 9); ev(k, 'pointerup', r.left + 9, r.top + 9); const st = $('#stageBox'); ev(st, 'pointerdown', x, y); ev(st, 'pointerup', x, y);
        } else { ev(k, 'pointerdown', r.left + 9, r.top + 9); ev(window, 'pointermove', r.left + 9, r.top - 30); ev(window, 'pointermove', x, y); ev(window, 'pointerup', x, y); }
        const placed = AF.test.game().placed.includes(p.id); if (placed === (how !== 'wrong')) ok++; else bad.push([m.id, diff, v, how, p.id, s].join('/'));
        if (how === 'wrong') await wait(300);
      }
    }
    AF.test.reset();
  }
  return JSON.stringify({ ok, bad });
})();
