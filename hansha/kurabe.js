// ===========================
// 反射神経テスト「2条件を比較」（yorozu-plans Q-2440） — どちらの条件で測るかをランダムに決め、10 回ごとに差と確率を出す。計算は calc.js の kurabe〜
// ===========================
(function () {
  'use strict';
  var Calc = window.Calc, T = window.Tameshite, $ = T.$;
  var B = Calc.KURABE_BLOCK, MAX = Calc.KURABE_MAX;
  var root = $('kurabe'), stage = $('k-stage'), big = $('k-big'), sub = $('k-sub'), status = $('k-status');
  var inX = $('k-x'), inY = $('k-y');
  var NS = 'http://www.w3.org/2000/svg';

  var saved, trials, looks;
  var order, orderAt;     // 今の組の順番と、その組が何回目から始まるか
  function load() {
    saved = Calc.normKurabe(T.store.get('kurabe'));
    trials = saved.cur ? Calc.kurabeUnpack(saved.cur.v, true) : [];
    looks = Calc.kurabeLooks(trials);
    order = saved.cur && trials.length % B ? saved.cur.order : null;
    orderAt = Math.floor(trials.length / B) * B;
    if (saved.cur) { inX.value = saved.cur.x; inY.value = saved.cur.y; }
  }
  var view = null;        // 終わった実験・共有された結果を見ている時の { x, y, trials, looks, atMs, shared }
  var resting = 0;        // 押した直後の二度押しで次を始めない（この時刻まで）
  var measuring = false;

  function names() { return [Calc.kurabeName(inX.value) || '右手', Calc.kurabeName(inY.value) || '左手']; }
  function sameName() { var n = names(); return n[0] === n[1]; }
  function save() {
    var n = names();
    saved.cur = trials.length ? { x: n[0], y: n[1], v: Calc.kurabePack(trials), order: order } : null;
    T.store.set('kurabe', saved);
  }
  function nextSide() {
    if (!order || trials.length >= orderAt + B) { order = Calc.kurabeOrder(Math.random); orderAt = trials.length; }
    return order[trials.length - orderAt];
  }

  // --- 押す枠 ---
  function setStage(cls, b, s, next) { stage.className = 'stage k-stage' + (cls ? ' ' + cls : ''); big.textContent = b; $('k-next-side').textContent = next || ''; sub.textContent = s || ''; }
  var atLook = false;     // 10 回ごとのひと休み
  var lastMs = 0;         // 直前の 1 回。いちばん大きく出す（0 なら出さない）
  /** 測っていない時の枠: 直前の時間、次の条件 */
  function rest() {
    measuring = false;
    signal.stop();
    var side = nextSide(), name = names()[side], ms = lastMs ? lastMs + ' ms' : '';
    if (sameName()) return setStage('bad', '同じ名前です', '2 つの条件に別の名前を付けてください');
    if (atLook) return setStage('look' + (ms ? ' has-ms' : ''), ms || trials.length + ' 回終了', (ms ? trials.length + ' 回終了。' : '') + 'タップで次の 10 回へ');
    setStage('side' + side + (ms ? ' has-ms' : ''), ms || name, 'タップでスタート', ms ? '次は ' + name : '');
  }
  var signal = window.HanshaSignal({
    stage: stage,
    active: function () { return !root.hidden && !view; },
    onTap: function () {
      if (performance.now() < resting) return;
      if (sameName()) return;
      if (atLook) { atLook = false; lastMs = 0; rest(); renderActions(); return; }
      measuring = true;
      $('k-presets').hidden = true;
      setStage('wait', names()[nextSide()], '緑になったらタップ');
      signal.wait();
    },
    onGo: function () { setStage('go', '今！', ''); },
    onEarly: function () { again('フライング'); },
    onPress: function (j) {
      if (j.kind !== 'ok') return again('フライング');
      if (Math.round(j.ms) > Calc.KURABE_TOO_SLOW) return again('遅すぎました');
      add(Math.round(j.ms));
    },
  });
  function again(why) {
    measuring = false;
    lastMs = 0;
    resting = performance.now() + 350;
    setStage('bad', why, names()[nextSide()] + 'でもう一度。タップでスタート');
  }
  function add(ms) {
    measuring = false;
    resting = performance.now() + 350;
    var side = nextSide();
    trials.push([side, ms]);
    if (trials.length % B === 0) {
      looks.push(Calc.kurabeTest(trials));
      if (Calc.kurabeSettled(looks[looks.length - 1]) || trials.length >= MAX) return finish();
      atLook = true;
      resting = performance.now() + 700;
    }
    lastMs = ms;
    rest();
    save();
    render(true);
  }
  function finish() {
    var n = names(), at = new Date().toISOString();
    saved.done.push({ at: at, x: n[0], y: n[1], v: Calc.kurabePack(trials) });
    saved.cur = null;
    saved = Calc.normKurabe(saved);
    T.store.set('kurabe', saved);
    view = { x: n[0], y: n[1], trials: trials, looks: looks, atMs: Date.parse(at) };
    reset();
    render(true);
    renderList();
    $('k-result').scrollIntoView({ block: 'nearest' });
  }
  function reset() { trials = []; looks = []; order = null; orderAt = 0; atLook = false; measuring = false; lastMs = 0; signal.stop(); $('k-presets').hidden = false; }

  // --- 名前 ---
  var PRESETS = [['右手', '左手'], ['両目', '片目'], ['立つ', '座る'], ['音楽あり', '音楽なし']];
  [inX, inY].forEach(function (el, i) {
    el.maxLength = Calc.KURABE_NAME_MAX;
    el.addEventListener('focus', function () { if (measuring) rest(); });   // 測っている途中なら、その回をやめる
    el.addEventListener('input', function () { rest(); if (!sameName()) save(); render(); });
    el.addEventListener('change', function () { el.value = names()[i]; });
  });
  PRESETS.forEach(function (p) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'btn btn-sub btn-sm'; b.textContent = p[0] + '・' + p[1];
    b.addEventListener('click', function () { inX.value = p[0]; inY.value = p[1]; rest(); render(); });
    $('k-presets').appendChild(b);
  });

  // --- 図 ---
  function mk(tag, attrs, text) {
    var e = document.createElementNS(NS, tag);
    Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text !== undefined) e.textContent = text;
    return e;
  }
  /** 2 つの山。s: { x, y, trials }、drop: 最後の 1 点を落とす */
  function drawHills(s, drop) {
    var W = 340, H = 160, c = Calc.kurabeChart(s.trials, W, H), nm = [s.x, s.y];
    var svg = mk('svg', { viewBox: '0 -4 ' + W + ' ' + (H + 8), role: 'img', 'aria-label': nm.map(function (n, i) { return n + (c.med[i] ? ' 中央値 ' + c.med[i].v + ' ms' : ' まだなし'); }).join('、') });
    svg.appendChild(mk('rect', { x: 0, y: c.mid - c.gap, width: W, height: c.gap * 2, class: 'k-axis' }));
    c.ticks.forEach(function (t) { svg.appendChild(mk('text', { x: Math.min(Math.max(t.x, 3), W - 3), y: c.mid + 4, 'text-anchor': t.x < 10 ? 'start' : t.x > W - 10 ? 'end' : 'middle', class: 'k-tick' }, t.v + (c.over && t.v === c.hi ? '〜' : ''))); });
    c.med.forEach(function (m, i) {
      if (m) svg.appendChild(mk('line', { x1: m.x, x2: m.x, y1: i ? c.mid + c.gap : 24, y2: i ? H - 24 : c.mid - c.gap, class: 'k-med s' + i }));
    });
    c.dots.forEach(function (d, i) {
      svg.appendChild(mk('circle', { cx: d.x.toFixed(1), cy: d.y.toFixed(1), r: c.r.toFixed(1), class: 'k-dot s' + d.c + (drop && i === c.dots.length - 1 ? ' drop' + d.c : '') }));
    });
    c.med.forEach(function (m, i) {
      svg.appendChild(mk('text', { x: W, y: i ? H - 2 : 12, 'text-anchor': 'end', class: 'k-name' }, nm[i] + (m ? ' ' + Math.round(m.v) + ' ms' : '')));
    });
    $('k-hills').replaceChildren(svg);
  }
  // 確率の道のり。縦は 100% から 0.3% まで（10 倍ごとに同じ幅）。1% の線を下に抜けたら終了
  function pathY(p) { return 18 + (Math.log(1 / Math.max(p, 0.003)) / Math.log(1 / 0.003)) * 104; }
  function drawPath(ls, ended) {
    var W = 340, L = 6, step = (W - L * 2) / (MAX / B), X = function (n) { return L + step * (n / B - 0.5); }, line = pathY(Calc.KURABE_LINE);
    var last = ls[ls.length - 1], svg = mk('svg', { viewBox: '0 0 ' + W + ' 146', role: 'img', 'aria-label': '10 回ごとの確率: ' + ls.map(function (r) { return r.n + ' 回 ' + Calc.kurabePct(r.p); }).join('、') });
    svg.appendChild(mk('rect', { x: 0, y: line, width: W, height: 126 - line, class: 'k-goal' }));
    svg.appendChild(mk('text', { x: last.n > MAX / 2 ? 4 : W - 4, y: line + 14, 'text-anchor': last.n > MAX / 2 ? 'start' : 'end', class: 'k-goal-t' }, '1% 未満で終了'));
    for (var n = B; n <= MAX; n += B) svg.appendChild(mk('text', { x: X(n), y: 141, 'text-anchor': 'middle', class: 'k-tick' }, n + (n === MAX ? '回' : '')));
    var need = !ended && last.n > GUESS_FROM && Calc.kurabeNeed(last);
    if (need && need <= MAX) svg.appendChild(mk('line', { x1: X(last.n), y1: pathY(last.p), x2: X(need), y2: line + 4, class: 'k-guess' }));
    svg.appendChild(mk('polyline', { points: ls.map(function (r) { return X(r.n).toFixed(1) + ',' + pathY(r.p).toFixed(1); }).join(' '), class: 'k-line' }));
    ls.forEach(function (r, i) {
      svg.appendChild(mk('circle', { cx: X(r.n), cy: pathY(r.p), r: i === ls.length - 1 ? 5.5 : 3.5, class: 'k-pt' }));
      // 上から下りて来た線に字を重ねない: 最後の点は右、途中の点は下（右端だけは上）
      var fell = i > 0 && ls[i - 1].p > r.p && r.n < MAX, end = i === ls.length - 1;
      svg.appendChild(mk('text', { x: X(r.n) + (fell && end ? 9 : 0), y: pathY(r.p) + (fell ? (end ? 5 : 16) : -8), 'text-anchor': fell && end ? 'start' : 'middle', class: 'k-pct' + (i === ls.length - 1 ? ' now' : '') }, Calc.kurabePct(r.p).replace(' 未満', '↓')));
    });
    $('k-path').replaceChildren(svg);
  }

  // --- 結果の字（画面と画像が同じ字を使う） ---
  function diffText(s, r) {
    var d = Math.round(r.b) - Math.round(r.a);   // 図に出ている 2 つの値の引き算と同じ数にする
    return d ? (d > 0 ? s.x : s.y) + 'のほうが ' + Math.abs(d) + ' ms 速かった' : '差は ' + (r.d ? '1 ms 未満' : '0 ms');
  }
  var GUESS_FROM = 30;    // この回数までは差が大きく揺れるので、目安の回数を出さない
  function verdict(r, ended) {
    if (Calc.kurabeSettled(r)) return r.n + ' 回で終了。偶然では出にくい差です';
    if (ended) return '差があるとは言えません（偶然でも出る差です）';
    var need = Calc.kurabeNeed(r);
    if (!need) return '今のところ差なし';
    if (r.n <= GUESS_FROM) return 'あと ' + (GUESS_FROM + B - r.n) + ' 回で、必要な回数の目安が出ます';
    return '今の差のままなら、合計 ' + (need > 1000 ? '1,000 回以上' : need + ' 回') + 'が目安' + (need > MAX ? '（100 回で終了）' : '');
  }
  /** 差の幅。r.range は 2 つ目 − 1 つ目 の下と上（ms） */
  function rangeText(s, r) {
    var q = r.range;
    if (!q) return '';
    if (q[0] >= 0 || q[1] <= 0) {
      var lo = Math.min(Math.abs(q[0]), Math.abs(q[1])), hi = Math.max(Math.abs(q[0]), Math.abs(q[1]));
      return (q[1] > 0 ? s.x : s.y) + 'が ' + lo + '〜' + hi + ' ms 速い';
    }
    var y = Math.round(r.b) < Math.round(r.a);   // 結論の文と同じ側の名前で書く
    return (y ? s.y : s.x) + 'が ' + (y ? -q[0] : q[1]) + ' ms 速い〜' + (y ? q[1] : -q[0]) + ' ms 遅い';
  }
  function render(drop) {
    var n = names(), s = view || { x: n[0], y: n[1], trials: trials, looks: looks }, r = s.looks[s.looks.length - 1];
    root.classList.toggle('viewing', !!view);
    $('k-play').hidden = !!view;
    drawHills(s, drop === true && !view);
    $('k-kicker').textContent = view ? (view.shared ? '共有された結果・' : '') + s.x + ' と ' + s.y : '';
    $('k-kicker').hidden = !view;
    $('k-diff').textContent = r ? diffText(s, r) : '';
    $('k-next').textContent = r ? verdict(r, !!view) : 'あと ' + (B - trials.length) + ' 回で最初の結果';
    $('k-next').classList.toggle('settled', !!view && Calc.kurabeSettled(r));
    $('k-prob').hidden = $('k-count').hidden = !r;
    $('k-range-row').hidden = true;
    if (r) {
      $('k-count').textContent = r.n + ' 回（' + r.n / 2 + ' 回ずつ）の反応時間';
      if (r.range === undefined) r.range = Calc.kurabeRange(s.trials.slice(0, r.n), r);
      $('k-range').textContent = rangeText(s, r);
      $('k-range-row').hidden = !r.range;
      $('k-p').textContent = Calc.kurabePct(r.p);
      drawPath(s.looks, !!view);
    }
    status.textContent = trials.length ? trials.length + ' / ' + MAX + ' 回' : '';
    renderActions();
  }

  // --- ボタン ---
  function renderActions() {
    var canEnd = !view && atLook;
    $('k-end').hidden = !canEnd || sameName();
    $('k-restart').hidden = !trials.length;
    $('k-done').hidden = !view;
    if (!view) return;
    $('k-share').hidden = $('k-copy').hidden = $('k-image').hidden = !!view.shared;
    if (typeof navigator.share !== 'function') $('k-share').hidden = true;
    $('k-new').textContent = view.shared ? '自分も測る' : saved.cur ? '続きを測る' : '新しく測る';
    $('k-msg').textContent = '';
  }
  function shareUrl() { return location.origin + location.pathname + Calc.kurabeEncode(view, view.atMs); }
  function shareTitle() { return view.x + 'と' + view.y + 'を比較｜反射神経テスト'; }
  function shareText() { var r = view.looks[view.looks.length - 1]; return diffText(view, r) + '。' + verdict(r, true); }
  $('k-end').addEventListener('click', finish);
  $('k-restart').addEventListener('click', function () {
    if (!window.confirm('ここまでの ' + trials.length + ' 回を削除して、最初から測ります。元に戻せません。よろしいですか？')) return;
    reset(); save(); rest(); render();
  });
  $('k-share').addEventListener('click', function () { navigator.share({ title: shareTitle(), text: shareText(), url: shareUrl() }).catch(function () { /* 閉じただけ */ }); });
  $('k-copy').addEventListener('click', function () {
    var url = shareUrl(), done = function () { $('k-msg').textContent = 'リンクをコピーしました。'; };
    var manual = function () { window.prompt('リンク', url); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, manual);
    else manual();
  });
  $('k-image').addEventListener('click', function () {
    drawImage(view).toBlob(function (blob) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'kurabe-' + view.x.replace(/[\\/:*?"<>|]/g, '') + '-' + view.y.replace(/[\\/:*?"<>|]/g, '') + '.png';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    }, 'image/png');
  });
  $('k-new').addEventListener('click', function () {
    var v = view;
    view = null;
    if (v.shared) T.clearShared();
    if (saved.cur) { inX.value = saved.cur.x; inY.value = saved.cur.y; } else if (v.shared) { inX.value = v.x; inY.value = v.y; }
    resume();
    render();
    window.scrollTo(0, 0);
    stage.focus({ preventScroll: true });
  });

  // --- 画像 1 枚（条件・手順・結果） ---
  function drawImage(s) {
    var W = 1080, H = 1080, P = 64, cv = document.createElement('canvas'), g = cv.getContext('2d');
    var r = s.looks[s.looks.length - 1], col = ['#1f5f99', '#f2b632'], ink = '#2c2416', mute = '#5f5340';
    cv.width = W; cv.height = H;
    function text(t, x, y, size, weight, color, align) {
      g.font = weight + ' ' + size + 'px "Hiragino Sans", "Noto Sans JP", "Yu Gothic UI", "Meiryo", sans-serif';
      g.fillStyle = color; g.textAlign = align || 'left'; g.fillText(t, x, y, W - P * 2);
    }
    g.fillStyle = '#fffdf8'; g.fillRect(0, 0, W, H);
    text('反射神経テスト｜' + s.x + ' と ' + s.y, P, 96, 34, 600, mute);
    text(diffText(s, r), P, 186, 68, 800, ink);
    text(verdict(r, true), P, 248, 34, 600, ink);
    var z = (W - P * 2) / 340, cw = 340, ch = 168, c = Calc.kurabeChart(s.trials, cw, ch);   // 画面の図と同じ割合で描いて拡大する
    g.save(); g.translate(P, 296); g.scale(z, z);
    g.fillStyle = '#efe7da'; g.fillRect(-P / z, c.mid - c.gap, W / z, c.gap * 2);
    c.med.forEach(function (m, i) {
      g.strokeStyle = i ? '#7a5200' : col[0]; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(m.x, i ? c.mid + c.gap : 18); g.lineTo(m.x, i ? ch - 18 : c.mid - c.gap); g.stroke();
    });
    c.dots.forEach(function (d) {
      g.beginPath(); g.arc(d.x, d.y, c.r - 0.3, 0, Math.PI * 2); g.fillStyle = col[d.c]; g.fill();
      if (d.c) { g.strokeStyle = '#7a5200'; g.lineWidth = 0.8; g.stroke(); }
    });
    c.ticks.forEach(function (t) { text(t.v + (c.over && t.v === c.hi ? '〜' : ''), t.x, c.mid + 4, 10, 400, mute, 'center'); });
    c.med.forEach(function (m, i) { text([s.x, s.y][i] + ' ' + Math.round(m.v) + ' ms', cw, i ? ch - 2 : 11, 12.5, 700, ink, 'right'); });
    g.restore();
    text('偶然でもこのくらい差が出る確率', P, 838, 32, 600, ink);
    text(Calc.kurabePct(r.p), W - P, 844, 60, 800, ink, 'right');
    if (r.range) { text('差の幅', P, 900, 32, 600, ink); text(rangeText(s, r), W - P, 900, 32, 700, ink, 'right'); }
    text('緑になったらタップ。どちらの条件かは毎回ランダム。', P, 954, 28, 400, mute);
    text(r.n + ' 回（' + r.n / 2 + ' 回ずつ）。時間は中央値。', P, 992, 28, 400, mute);
    text(location.host + location.pathname, P, 1036, 28, 400, mute);
    return cv;
  }

  // --- これまでの結果 ---
  function renderList() {
    var box = $('k-rec'), body = $('k-rec-body');
    $('k-rec-state').textContent = saved.done.length ? saved.done.length + ' 件' : 'まだありません';
    body.replaceChildren();
    $('k-clear').hidden = !saved.done.length;
    if (!box.open) return;
    saved.done.slice().reverse().forEach(function (e) {
      var t = Calc.kurabeUnpack(e.v), r = Calc.kurabeTest(t), li = document.createElement('li'), b = document.createElement('button');
      b.type = 'button'; b.className = 'k-item';
      [['k-item-n', e.x + ' と ' + e.y], ['k-item-d', diffText(e, r)], ['k-item-s', T.fmtDate(e.at) + '・' + r.n + ' 回・' + '確率 ' + Calc.kurabePct(r.p)]].forEach(function (q) {
        var sp = document.createElement('span'); sp.className = q[0]; sp.textContent = q[1]; b.appendChild(sp);
      });
      b.addEventListener('click', function () {
        if (measuring) rest();
        view = { x: e.x, y: e.y, trials: t, looks: Calc.kurabeLooks(t), atMs: Date.parse(e.at) };
        render();
        $('k-result').scrollIntoView({ block: 'start' });
      });
      li.appendChild(b); body.appendChild(li);
    });
  }
  $('k-rec').addEventListener('toggle', renderList);
  $('k-clear').addEventListener('click', function () {
    if (!window.confirm('これまでの結果を、この端末から削除します。元に戻せません。よろしいですか？')) return;
    saved.done = [];
    T.store.set('kurabe', saved);
    renderList();
  });

  // --- 開いた時・切り替え ---
  function resume() {
    $('k-presets').hidden = trials.length > 0;
    lastMs = 0;
    atLook = trials.length > 0 && trials.length % B === 0;
    rest();
    renderList();
  }
  var FIVE_TEXT = $('subtitle').textContent;
  function setMode(kurabe) {
    if (measuring) rest();
    root.hidden = !kurabe;
    $('five').hidden = kurabe;
    document.body.classList.toggle('kurabe-on', kurabe);
    $('subtitle').textContent = kurabe ? '2 つの条件で反応時間を測り、差が偶然かどうかを確率で出します。' : FIVE_TEXT;
    $('mode-five').setAttribute('aria-pressed', String(!kurabe));
    $('mode-kurabe').setAttribute('aria-pressed', String(kurabe));
  }
  $('mode-five').addEventListener('click', function () { setMode(false); });
  $('mode-kurabe').addEventListener('click', function () { window.HanshaFive.stop(); setMode(true); });

  load();
  var got = Calc.kurabeDecode(location.hash);
  if (got) view = { x: got.x, y: got.y, trials: got.trials, looks: Calc.kurabeLooks(got.trials), atMs: got.atMs, shared: true };
  resume();
  render();
  setMode(!!got || !!saved.cur || location.hash === '#kurabe');
  // 読み込んだファイルの後は、保存されている物に合わせる
  window.HanshaKurabe = { reload: function () { view = null; load(); resume(); render(); } };
})();
