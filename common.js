// ===========================
// ためして — 各ページで共通の画面の部品（保存・記録・書き出し・読み込み・Service Worker）
// calc.js のあとに読む。window.Tameshite に置く
// ===========================
(function () {
  'use strict';
  var Calc = window.Calc;

  // --- ブラウザへの保存（README「ツールを追加するとき」12） ---
  // キーは必ず "tameshite_" で始める。全ツールが同じオリジンで localStorage を共有しているため
  var PREFIX = 'tameshite_';
  var store = {
    get: function (name) {
      try {
        var v = localStorage.getItem(PREFIX + name);
        return v === null ? null : JSON.parse(v);
      } catch (e) { return null; }   // 保存できない環境（プライベートモードなど）でも動くように
    },
    set: function (name, value) {
      try { localStorage.setItem(PREFIX + name, JSON.stringify(value)); return true; } catch (e) { return false; }
    },
    remove: function (name) { try { localStorage.removeItem(PREFIX + name); } catch (e) { /* 続ける */ } },
  };

  function $(id) { return document.getElementById(id); }

  // --- 記録: tameshite_records に { mimi: [], hansha: [], doutai: [], kioku: [], roogan: [] } ---
  function records() { return Calc.normRecords(store.get('records')); }
  function addRecord(kind, rec) {
    var all = records();
    rec.at = new Date().toISOString();
    all[kind].push(rec);
    all = Calc.normRecords(all);
    store.set('records', all);
    return all[kind];
  }
  function clearRecords(kind) {
    var all = records();
    all[kind] = [];
    store.set('records', all);
  }

  // --- 記録の移り変わりの図（点の並びと印の位置は Calc.recordChart）。一覧の上に折れ線 1 本。o: { values, dir, fmt, name } ---
  // values: 古い→新しいの値（結果が無い回は null）。dir: 'min' | 'max' | null（calc.js の判定の向き。null なら印を出さない）。fmt: 値を今の表示の文字にする
  function recordChart(host, o) {
    host.textContent = '';
    var c = Calc.recordChart(o.values, o.dir);
    if (!c.n) return;
    var NS = 'http://www.w3.org/2000/svg';
    function mk(tag, attrs, text) {
      var e = document.createElementNS(NS, tag);
      Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
      if (text !== undefined) e.textContent = text;
      return e;
    }
    var first = c.points[0].v, last = c.points[c.n - 1].v;
    var svg = mk('svg', { viewBox: '0 0 ' + c.w + ' ' + c.h, role: 'img', 'class': 'rec-chart-svg',
      'aria-label': o.name + 'の移り変わり。' + c.n + ' 回、最初 ' + o.fmt(first) + '、最後 ' + o.fmt(last) });
    var padL = 52;
    var labels = c.min === c.max ? [[c.points[0].y, c.min]] : [[c.points.reduce(function (a, p) { return p.v === c.max ? p.y : a; }, 0), c.max], [c.points.reduce(function (a, p) { return p.v === c.min ? p.y : a; }, 0), c.min]];
    labels.forEach(function (l) {
      svg.appendChild(mk('line', { x1: padL - 4, x2: c.w - 14, y1: l[0], y2: l[0], stroke: 'var(--border)', 'stroke-width': 1 }));
      svg.appendChild(mk('text', { x: padL - 8, y: l[0] + 4, 'text-anchor': 'end', 'font-size': 11, fill: 'var(--text)' }, o.fmt(l[1])));
    });
    if (c.n > 1) svg.appendChild(mk('polyline', { points: c.points.map(function (p) { return p.x + ',' + p.y; }).join(' '), fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2, 'stroke-linejoin': 'round' }));
    c.points.forEach(function (p, i) {
      if (i === c.best) return;
      svg.appendChild(mk('circle', { cx: p.x, cy: p.y, r: 3.5, fill: 'var(--accent)' }));
    });
    if (c.best >= 0) {
      var b = c.points[c.best], r = 7;
      svg.appendChild(mk('polygon', { points: [[b.x, b.y - r], [b.x + r, b.y], [b.x, b.y + r], [b.x - r, b.y]].map(function (q) { return q.join(','); }).join(' '),
        fill: 'var(--card)', stroke: 'var(--accent)', 'stroke-width': 2.5 }));
      svg.appendChild(mk('text', { x: Math.min(Math.max(b.x, 70), c.w - 22), y: b.y < 30 ? b.y + 22 : b.y - 11, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: 'var(--text)', stroke: 'var(--card)', 'stroke-width': 3, 'paint-order': 'stroke' }, '最良'));
    }
    host.appendChild(svg);
  }

  // 画面の実寸（1 mm あたりの CSS px）。老眼チェックで合わせたもの。無ければ null
  function scale() { var s = store.get('scale'); return s && Calc.normScale(s.pxPerMm); }
  function setScale(pxPerMm) { store.set('scale', { pxPerMm: pxPerMm, at: new Date().toISOString() }); }

  function fmtDate(iso) {
    var d = new Date(iso);
    return isNaN(d) ? '' : (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  // --- ファイルへの書き出し・読み込み（README「ツールを追加するとき」20。決定 D31） ---
  // このサイトの 5 つのテストの記録と画面の実寸をまとめて 1 つのファイルにする（data は保存と同じ形: { records, scale }）
  var TOOL = 'tameshite';
  function backupSetup(o) {
    var msg = $('rec-msg');
    $('rec-export').addEventListener('click', function () {
      var blob = new Blob([JSON.stringify(Calc.buildBackup(TOOL, { records: records(), scale: store.get('scale') }), null, 2)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = Calc.backupFileName(TOOL);
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      msg.textContent = 'ファイルに書き出しました（5 つのテストの記録をまとめて）。機種変更のときは、新しい端末で「ファイルから読み込む」を押してください。';
    });
    $('rec-import').addEventListener('click', function () { $('rec-file').click(); });
    $('rec-file').addEventListener('change', function () {
      var file = this.files && this.files[0];
      this.value = '';
      if (!file) return;
      if (file.size > 1024 * 1024) { msg.textContent = 'ファイルが大きすぎます。このツールで書き出したファイルを選んでください。'; return; }
      file.text().then(function (text) {
        var r = Calc.parseBackup(text, TOOL, ['records']);
        if (!r.ok) { msg.textContent = r.error; return; }
        if (!window.confirm('ファイルの内容で、この端末に保存している記録を置き換えます。よろしいですか？')) return;
        store.set('records', Calc.normRecords(r.data.records));
        var s = r.data.scale && Calc.normScale(r.data.scale.pxPerMm);
        if (s) setScale(s);
        if (o && o.afterImport) o.afterImport();
        msg.textContent = 'ファイルから読み込みました。';
      }, function () { msg.textContent = 'ファイルを読み取れませんでした。'; });
    });
    $('rec-reset').addEventListener('click', function () {
      if (!window.confirm('このテストの記録を、この端末から消します。よろしいですか？')) return;
      clearRecords(o.kind);
      if (o.afterClear) o.afterClear();
      msg.textContent = 'この端末から消しました。';
    });
  }

  // --- 共有される結果（yorozu-plans K124・企画書 60）。カードは share-card.js、URL の中身は calc.js の shareEncode ---
  // URL は結果の種類ごとの着地ページ（<テスト>/s/<種類>.html。OG 画像だけが違い、開くとすぐテストの画面へ移る）＋「#」以降に結果
  var SITE = 'https://yorozu-craft.com/tameshite/';
  var LABELS = { hansha: '反射神経テスト', kioku: '記憶力テスト', mimi: 'モスキート音テスト' };
  function shareUrl(test, r, atMs) {
    return window.ShareCard.link(SITE + test + '/s/' + Calc.shareKind(test, r) + '.html', Calc.shareEncode(test, r, atMs));
  }
  /** 結果が出たときのカード（o: { test, r, result, sub }） */
  function shareCard(o) {
    var at = Date.now();
    return window.ShareCard.mount($('share-host'), {
      label: LABELS[o.test], result: o.result, sub: o.sub, when: at, url: shareUrl(o.test, o.r, at),
      title: LABELS[o.test] + '｜ためして', btnClass: 'btn btn-sub btn-sm',
      note: 'URL に入るのは結果の数字と日時だけです（名前や記録の一覧は入りません）。',
    });
  }
  /** 共有の URL で開いたときの結果（無ければ null）。カードは「共有された結果」として出す */
  function sharedResult(test) { return Calc.shareDecode(test, location.hash); }
  function sharedCard(o) {
    return window.ShareCard.mount($('share-host'), {
      shared: true, label: LABELS[o.test], result: o.result, sub: o.sub, when: o.r.atMs === null ? NaN : o.r.atMs,
      btnClass: 'btn btn-sm', again: { label: '自分もためす', onClick: o.again },
    });
  }
  /** 自分で始めたら、共有された結果のカードと「#」を消す */
  function clearShared() {
    var c = $('share-host').querySelector('.share-card');
    if (c) c.remove();
    if (location.hash) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* 古いブラウザ */ } }
  }

  // --- Service Worker（オフラインで開けるように。README 13: 相対の sw.js だけで登録。scope を指定しない） ---
  function registerSW(path) {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      window.addEventListener('load', function () { navigator.serviceWorker.register(path).catch(function () {}); });
    }
  }

  window.Tameshite = { store: store, $: $, records: records, addRecord: addRecord, clearRecords: clearRecords, recordChart: recordChart, scale: scale, setScale: setScale, fmtDate: fmtDate, backupSetup: backupSetup, registerSW: registerSW,
    shareCard: shareCard, sharedResult: sharedResult, sharedCard: sharedCard, clearShared: clearShared };
})();
