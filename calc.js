// ===========================
// 聴力・反射神経・老眼のセルフチェック — 計算ロジック（画面から切り離した純粋関数）
// DOM・Web Audio・localStorage に触らない。tests/calc.test.js から node --test で確かめる
// ブラウザでは window.Calc、Node（テスト）では module.exports で使う
// ===========================
(function (root) {
  'use strict';

  function num(v) { var n = Number(v); return v !== null && v !== '' && isFinite(n) ? n : NaN; }
  function round(v, d) { var p = Math.pow(10, d || 0); return Math.round(v * p) / p; }

  // --- 集計（反射神経の 5 回など） ---
  function mean(a) { return a.length ? a.reduce(function (s, x) { return s + x; }, 0) / a.length : NaN; }
  function median(a) {
    if (!a.length) return NaN;
    var s = a.slice().sort(function (x, y) { return x - y; });
    var m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  // ===== 耳（モスキート音） =====
  // 音量の上限（Web Audio のゲイン。1 がフルスケール）。これより大きくする操作は画面に無い（音量の調整は下げる方向だけ）。
  // 0.03 はフルスケールより約 30 dB 小さい（20·log10(0.03) ≒ −30.5 dBFS）。耳に届く大きさは端末の音量とイヤホンで決まるので、
  // 画面では鳴らす前に「端末の音量を小さく」「聞こえなくても上げない」と書く
  var TONE_GAIN = 0.03;
  var TONE_MAX_GAIN = 0.05;          // テストで TONE_GAIN がこれを超えないことを確かめる
  var TONE_SECONDS = 1.2;            // 1 回に鳴らす長さ（立ち上がり・消え際を含む）
  var TONE_RAMP = 0.1;               // 立ち上がりと消え際（秒）。急に鳴らすと「プツッ」という広い帯域の音が出て、高い音が出ていなくても聞こえてしまう
  var CHECK_FREQ = 1000;             // 最初に端末の音量を合わせる確認の音
  var TEST_FREQS = [8000, 10000, 12000, 14000, 15000, 16000, 17000, 18000, 19000, 20000];

  /** 鳴らせる周波数だけを残す（ナイキスト周波数＝サンプリング周波数の半分より下。W3C Web Audio API） */
  function playableFreqs(sampleRate, freqs) {
    var ny = num(sampleRate) / 2;
    return (freqs || TEST_FREQS).filter(function (f) { return isFinite(ny) && f < ny; });
  }

  /**
   * 耳のテストの進め方: 低い音から 1 つずつ上げ、「聞こえない」と答えたら終わり。途中に 1 回だけ無音の回を混ぜる
   * @param {number[]} freqs 鳴らす周波数（低い順）
   * @param {number} silentAt 無音の回を何番目（0 始まり）の音の前に入れるか（1〜freqs.length-1 に丸める）
   * @returns {{kind:'tone'|'silent', freq?:number}[]} 出す順番
   */
  function mimiPlan(freqs, silentAt) {
    var out = [];
    var at = Math.max(1, Math.min(freqs.length - 1, Math.floor(num(silentAt)) || 1));
    freqs.forEach(function (f, i) {
      if (i === at) out.push({ kind: 'silent' });
      out.push({ kind: 'tone', freq: f });
    });
    return out;
  }

  /**
   * 答えから結果を出す
   * @param {{kind:string, freq?:number, heard:boolean}[]} answers 出した順の答え（途中で終わってよい）
   * @returns {{highest:number|null, falseAlarm:boolean, stoppedAt:number|null}}
   *   highest: 「聞こえた」と答えた一番高い周波数（無ければ null）。falseAlarm: 無音の回に「聞こえた」。stoppedAt: 最初に「聞こえない」と答えた周波数
   */
  function mimiResult(answers) {
    var highest = null, falseAlarm = false, stoppedAt = null;
    answers.forEach(function (a) {
      if (a.kind === 'silent') { if (a.heard) falseAlarm = true; return; }
      if (a.heard) { if (highest === null || a.freq > highest) highest = a.freq; } else if (stoppedAt === null) stoppedAt = a.freq;
    });
    return { highest: highest, falseAlarm: falseAlarm, stoppedAt: stoppedAt };
  }

  // ===== 反射神経 =====
  var HANSHA_TRIALS = 5;
  var HANSHA_WAIT_MIN = 1500, HANSHA_WAIT_MAX = 4000;   // 合図までの待ち（ミリ秒）。毎回ランダム
  var HANSHA_TOO_FAST = 100;   // これより速い反応は、合図を見てからではなく先読みとみなしてやり直す（画面の説明と同じ値）

  /** 合図までの待ち時間（r は 0 以上 1 未満の乱数） */
  function hanshaWait(r) { return Math.round(HANSHA_WAIT_MIN + (HANSHA_WAIT_MAX - HANSHA_WAIT_MIN) * r); }

  /** 1 回分の判定: 合図の前 → early、100ms 未満 → anticipate、それ以外は ok と ms */
  function hanshaJudge(signalAt, pressedAt) {
    if (signalAt === null || signalAt === undefined || pressedAt < signalAt) return { kind: 'early' };
    var ms = pressedAt - signalAt;
    if (ms < HANSHA_TOO_FAST) return { kind: 'anticipate', ms: ms };
    return { kind: 'ok', ms: ms };
  }

  function hanshaSummary(times) {
    if (!times.length) return null;
    return { n: times.length, mean: Math.round(mean(times)), median: Math.round(median(times)), best: Math.round(Math.min.apply(null, times)) };
  }

  /**
   * 定規の落下距離（cm）から、つかむまでの時間（ms）。自由落下 d = ½gt²（空気の抵抗は無視）
   * g は標準重力加速度 980.665 cm/s²（第 3 回国際度量衡総会 1901 年 宣言 2）
   */
  var G = 9.80665;
  function rulerMs(cm) {
    var d = num(cm);
    if (!(d >= 0)) return NaN;
    return Math.sqrt(2 * (d / 100) / G) * 1000;
  }

  // ===== 老眼チェック（画面の実寸） =====
  // クレジットカード・キャッシュカードなどの ID-1 の大きさ（ISO/IEC 7810。85.60 × 53.98 mm）
  var CARD_W_MM = 85.60, CARD_H_MM = 53.98;
  // CSS の 1in = 96px = 2.54cm（W3C CSS Values and Units）。合わせる前はこの値で出す（実際の画面とはずれる）
  var CSS_PX_PER_MM = 96 / 25.4;
  var SCALE_MIN = 2, SCALE_MAX = 12;   // 1 mm あたりの CSS px として受け付ける範囲

  /**
   * 画面上のカードの辺の長さ（CSS px）から 1 mm あたりの CSS px（範囲外は NaN）
   * スマホの縦画面はカードの長い辺（85.60 mm）より幅が狭いことが多いので、画面では短い辺（53.98 mm）を横にして合わせる
   */
  function pxPerMmFromCard(sidePx, sideMm) {
    var v = num(sidePx) / (sideMm || CARD_H_MM);
    return v >= SCALE_MIN && v <= SCALE_MAX ? v : NaN;
  }
  function normScale(v) { var n = num(v); return n >= SCALE_MIN && n <= SCALE_MAX ? n : null; }

  /** mm → ポイント（1pt = 1/72in、1in = 2.54cm。W3C CSS Values and Units） */
  function mmToPt(mm) { return num(mm) * 72 / 25.4; }

  // 字の大きさの行（字の枠の高さ mm。大きい順）
  var ROOGAN_SIZES = [5, 4, 3, 2.5, 2, 1.6, 1.3, 1];

  /** 距離の入力（cm）を確かめる。5〜200 cm だけを受け付ける（小数 1 桁に丸める） */
  function normNearCm(v) {
    var n = num(v);
    if (!(n >= 5 && n <= 200)) return null;
    return round(n, 1);
  }

  // --- 記録（ブラウザに保存する形）をそろえる。読み込んだファイルもここを通す ---
  var REC_MAX = 30;
  function isoDate(v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) ? v.slice(0, 30) : null; }
  function normList(list, fn) {
    if (!Array.isArray(list)) return [];
    return list.map(function (r) { return r && typeof r === 'object' ? fn(r) : null; }).filter(Boolean).slice(-REC_MAX);
  }
  function normRecords(d) {
    d = d && typeof d === 'object' && !Array.isArray(d) ? d : {};
    return {
      mimi: normList(d.mimi, function (r) {
        var at = isoDate(r.at);
        if (!at) return null;
        var h = r.highest === null ? null : num(r.highest);
        if (h !== null && TEST_FREQS.indexOf(h) < 0) return null;
        return { at: at, highest: h, falseAlarm: r.falseAlarm === true };
      }),
      hansha: normList(d.hansha, function (r) {
        var at = isoDate(r.at);
        var m = num(r.median), a = num(r.mean), b = num(r.best);
        if (!at || !(m > 0 && m < 5000) || !(a > 0 && a < 5000) || !(b > 0 && b < 5000)) return null;
        return { at: at, median: Math.round(m), mean: Math.round(a), best: Math.round(b), input: ['key', 'mouse', 'touch', 'pen'].indexOf(r.input) >= 0 ? r.input : 'touch' };
      }),
      roogan: normList(d.roogan, function (r) {
        var at = isoDate(r.at);
        if (!at) return null;
        var near = r.nearCm == null ? null : normNearCm(r.nearCm);
        var size = r.sizeMm == null ? null : num(r.sizeMm);
        if (size !== null && ROOGAN_SIZES.indexOf(size) < 0) size = null;
        var dist = r.distCm == null ? null : normNearCm(r.distCm);
        var rg = ['red', 'green', 'same'].indexOf(r.redGreen) >= 0 ? r.redGreen : null;
        if (near === null && size === null && rg === null) return null;
        return { at: at, nearCm: near, sizeMm: size, distCm: size === null ? null : dist, redGreen: rg };
      }),
    };
  }

  // ===== 記録の移り変わりの図（点の並びと印の位置。描くのは common.js） =====
  // 横は回の順（古い→新しい。日付の間隔は使わない。同じ日に 2 回あっても 2 点）。縦は値。値が null の回（結果が無い回）は点にしない
  // dir は「良い」の向き: 'min'（小さいほど良い）・'max'（大きいほど良い）・null（向きを決めない → 印を出さない）。いちばん良い値が並んだら、先の回に印
  var CHART_W = 300, CHART_H = 110, CHART_PAD_L = 52, CHART_PAD_R = 14, CHART_PAD_T = 14, CHART_PAD_B = 14;
  function recordChart(values, dir) {
    var vs = (Array.isArray(values) ? values : []).filter(function (v) { return v !== null && v !== '' && v !== undefined && isFinite(Number(v)); }).map(Number);
    var n = vs.length;
    var out = { n: n, w: CHART_W, h: CHART_H, points: [], best: -1, min: null, max: null };
    if (!n) return out;
    var lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs);
    out.min = lo; out.max = hi;
    var innerW = CHART_W - CHART_PAD_L - CHART_PAD_R, innerH = CHART_H - CHART_PAD_T - CHART_PAD_B;
    vs.forEach(function (v, i) {
      out.points.push({
        v: v,
        x: round(n === 1 ? CHART_PAD_L + innerW / 2 : CHART_PAD_L + innerW * i / (n - 1), 1),
        y: round(hi === lo ? CHART_PAD_T + innerH / 2 : CHART_PAD_T + innerH * (hi - v) / (hi - lo), 1),
      });
    });
    if (dir === 'min' || dir === 'max') out.best = vs.indexOf(dir === 'min' ? lo : hi);
    return out;
  }

  // ===== 共有される結果（yorozu-plans K124・企画書 60） =====
  // 結果の URL は「#」以降だけ（サーバーに届かない）。入るのは結果の数字と日時（UNIX 秒）だけで、名前・記録の一覧・端末の情報は入れない
  // 開いた側は shareDecode で確かめ、範囲の外の値は捨てる（null）。種類（kind）ごとに静的な着地ページと OG 画像がある（s/<kind>.html・.png）
  var SHARE_T_MIN = 1500000000, SHARE_T_MAX = 4102444800;   // 2017-07〜2100-01（それ以外の日時は付けない）
  var INPUT_CODES = { key: 'k', mouse: 'm', touch: 't', pen: 'p' };
  var HANSHA_BANDS = [100, 150, 200, 250, 300, 350, 400];   // 中央値の帯（50 ms ごと。100 は「150 ms 未満」、400 は「400 ms 以上」）
  function intIn(v, lo, hi) { var n = Number(v); return v !== null && v !== '' && Math.floor(n) === n && n >= lo && n <= hi ? n : null; }
  function hashParams(hash) {
    var out = {};
    String(hash || '').replace(/^#/, '').split('&').forEach(function (kv) {
      var i = kv.indexOf('=');
      if (i > 0 && /^[a-z]{1,2}$/.test(kv.slice(0, i)) && /^[0-9a-z]{0,12}$/.test(kv.slice(i + 1))) out[kv.slice(0, i)] = kv.slice(i + 1);
    });
    return out;
  }
  function withTime(parts, atMs) {
    var t = Math.floor(Number(atMs) / 1000);
    if (t >= SHARE_T_MIN && t <= SHARE_T_MAX) parts.push('t=' + t);
    return '#' + parts.join('&');
  }
  function timeOf(p) { var t = intIn(p.t, SHARE_T_MIN, SHARE_T_MAX); return t === null ? null : t * 1000; }

  /** 結果 → 「#」から始まる文字列。test は 'hansha' | 'mimi'、r は記録と同じ形、atMs は結果が出た日時 */
  function shareEncode(test, r, atMs) {
    if (test === 'hansha') return withTime(['m=' + r.median, 'a=' + r.mean, 'b=' + r.best, 'i=' + (INPUT_CODES[r.input] || 't')], atMs);
    if (test === 'mimi') return withTime(['hz=' + (r.highest || 0)].concat(r.falseAlarm ? ['f=1'] : []), atMs);
    throw new Error('unknown test ' + test);
  }
  /** 「#…」→ 結果（記録と同じ形に at の代わりに atMs）。読めない・範囲の外なら null */
  function shareDecode(test, hash) {
    var p = hashParams(hash);
    if (test === 'hansha') {
      var m = intIn(p.m, HANSHA_TOO_FAST, 4999), a = intIn(p.a, HANSHA_TOO_FAST, 4999), b = intIn(p.b, HANSHA_TOO_FAST, 4999);
      if (m === null || a === null || b === null || b > m) return null;
      var input = Object.keys(INPUT_CODES).filter(function (k) { return INPUT_CODES[k] === p.i; })[0] || 'touch';
      return { median: m, mean: a, best: b, input: input, atMs: timeOf(p) };
    }
    if (test === 'mimi') {
      var hz = intIn(p.hz, 0, 20000);
      if (hz === null || (hz !== 0 && TEST_FREQS.indexOf(hz) < 0)) return null;
      return { highest: hz || null, falseAlarm: p.f === '1', atMs: timeOf(p) };
    }
    return null;
  }
  /** 結果の種類（着地ページと OG 画像の名前）。反射は中央値の 50 ms の帯、耳は聞こえた一番高い音 */
  function shareKind(test, r) {
    if (test === 'hansha') {
      var band = HANSHA_BANDS[0];
      HANSHA_BANDS.forEach(function (x) { if (r.median >= x) band = x; });
      return String(r.median < 150 ? 100 : band);
    }
    if (test === 'mimi') return String(r.highest || 0);
    throw new Error('unknown test ' + test);
  }
  /** 種類の一覧（着地ページと OG 画像を作る tools/build-share.mjs が使う。それぞれ 12 以内） */
  function shareKinds(test) {
    if (test === 'hansha') return HANSHA_BANDS.map(String);
    if (test === 'mimi') return ['0'].concat(TEST_FREQS.map(String));
    return [];
  }
  /** 種類の見出し（OG 画像と着地ページの題に使う） */
  function shareKindLabel(test, kind) {
    var n = Number(kind);
    if (test === 'hansha') return n === 100 ? '中央値 150 ms 未満' : n === 400 ? '中央値 400 ms 以上' : '中央値 ' + n + '〜' + (n + 49) + ' ms';
    if (test === 'mimi') return n === 0 ? '8,000 Hz から聞こえない' : n.toLocaleString('en-US') + ' Hz まで聞こえた';
    return '';
  }

  // ===== 2条件を比較（反射神経。yorozu-plans Q-2440・D2094） =====
  // 10 回を 1 組にして、組の中で 5 回ずつをランダムに混ぜる。結果を見るのは 10 回ごと、100 回で終わり（見るのは最大 10 回）。
  // 「偶然でもこのくらい差が出る確率」は、同じ値のまま組ごとに並べ替えたとき、中央値の差が今の差以上になる割合（両側）。
  // 終了の線 1%: 10 回とも見ても、違いが無いのに 1% 未満で終わる割合が全体で 5% ほどに収まる値（tests/kurabe.test.js が作り物の実験で確かめる）
  var KURABE_BLOCK = 10, KURABE_MAX = 100, KURABE_LINE = 0.01, KURABE_DRAWS = 9999;
  var KURABE_TOO_SLOW = 3000;   // これより遅い回は、よそ見とみなしてやり直す（5 回のテストも同じ値）
  var KURABE_NAME_MAX = 10, KURABE_DONE_MAX = 50;
  var KURABE_Z = 2.576;         // 1%（両側）に当たる、ばらつきの何倍か（標準正規分布）

  /** 10 回分の順番（0 と 1 が 5 つずつ）をランダムに決める */
  function kurabeOrder(rnd) {
    var o = [0, 0, 0, 0, 0, 1, 1, 1, 1, 1];
    for (var i = o.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), t = o[i]; o[i] = o[j]; o[j] = t; }
    return o;
  }
  /** 種から作る乱数（同じ値なら同じ確率を出すため。開き直しても、受け取った人の画面でも変わらない） */
  function seededRandom(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function trialsSeed(trials) {
    var h = 2166136261;
    trials.forEach(function (t) { h = Math.imul(h ^ (t[1] * 2 + t[0]), 16777619); });
    return h >>> 0;
  }
  function valuesOf(trials, c) { return trials.filter(function (t) { return t[0] === c; }).map(function (t) { return t[1]; }); }

  /**
   * 差と確率。trials は [[0|1, ms], …]（組がそろった 10 の倍数）
   * seed: 並べ替えの種（省けば値から作る）
   * @returns {{n, a, b, d, p, spread}} a・b: 中央値、d = b − a、spread: 引き直した差のばらつき（二乗平均の平方根）
   */
  function kurabeTest(trials, draws, seed) {
    var n = trials.length, half = n / 2;
    var a = median(valuesOf(trials, 0)), b = median(valuesOf(trials, 1)), d = b - a;
    var idx = trials.map(function (_, i) { return i; }).sort(function (x, y) { return trials[x][1] - trials[y][1]; });
    var sorted = idx.map(function (i) { return trials[i][1]; });
    var lab = new Uint8Array(n), lo = Math.floor((half - 1) / 2), hi = Math.floor(half / 2);
    var hit = 0, sq = 0, total = 0;
    function count() {
      var c0 = 0, c1 = 0, s0 = 0, s1 = 0;
      for (var k = 0; k < n; k++) {
        if (lab[idx[k]]) { if (c1 === lo) s1 += sorted[k]; if (c1 === hi) s1 += sorted[k]; c1++; }
        else { if (c0 === lo) s0 += sorted[k]; if (c0 === hi) s0 += sorted[k]; c0++; }
      }
      var e = (s1 - s0) / 2;
      if (Math.abs(e) >= Math.abs(d) - 1e-9) hit++;
      sq += e * e; total++;
    }
    if (n === KURABE_BLOCK) {
      // 1 組だけなら 252 通りを全部数える
      for (var m = 0; m < 1024; m++) {
        var bits = 0;
        for (var q = 0; q < 10; q++) { lab[q] = (m >> q) & 1; bits += lab[q]; }
        if (bits === 5) count();
      }
      return { n: n, a: a, b: b, d: d, p: hit / total, spread: Math.sqrt(sq / total) };
    }
    var rnd = seededRandom(seed === undefined ? trialsSeed(trials) : seed), N = draws || KURABE_DRAWS;
    for (var i = 0; i < n; i++) lab[i] = i % KURABE_BLOCK < 5 ? 0 : 1;
    for (var r = 0; r < N; r++) {
      for (var s = 0; s < n; s += KURABE_BLOCK) {
        for (var u = KURABE_BLOCK - 1; u > 0; u--) { var j = Math.floor(rnd() * (u + 1)), t = lab[s + u]; lab[s + u] = lab[s + j]; lab[s + j] = t; }
      }
      count();
    }
    return { n: n, a: a, b: b, d: d, p: (hit + 1) / (N + 1), spread: Math.sqrt(sq / total) };
  }
  /** 今の差とばらつきが続いたとき、1% 未満になるまでに要る合計の回数（10 の倍数に切り上げ）。差が 0 なら null。ばらつきは回数の平方根に反比例して縮む */
  function kurabeNeed(r) {
    if (!r.d) return null;
    var x = KURABE_Z * r.spread / Math.abs(r.d);
    return Math.max(r.n + KURABE_BLOCK, Math.ceil(r.n * x * x / KURABE_BLOCK) * KURABE_BLOCK);
  }
  /** 10 回ごとの結果の並び */
  function kurabeLooks(trials) {
    var out = [];
    for (var n = KURABE_BLOCK; n <= trials.length; n += KURABE_BLOCK) out.push(kurabeTest(trials.slice(0, n)));
    return out;
  }
  /**
   * 差（b − a）の幅 [下, 上]（ms、整数）。b を同じだけずらして同じ並べ替えの確率を出し、1% 以上になるずれの範囲（0 が入るかどうかは、終了の線と一致する）
   * r は kurabeTest の結果。どれだけずらしても 1% を下回らない側が在れば null（10 回だけの時と、20 回・30 回の一部）
   */
  function kurabeRange(trials, r, draws) {
    var seed = trialsSeed(trials), at = Math.round(r.d);
    function kept(k) { return !k ? !kurabeSettled(r) : kurabeTest(trials.map(function (t) { return [t[0], t[0] ? t[1] - k : t[1]]; }), draws || 1999, seed).p >= KURABE_LINE; }
    function edge(dir) {
      var on = 0, step = Math.max(4, Math.round(r.spread * 2));   // ばらつきの 2 倍あたりから挟んでいく
      while (kept(at + dir * (on + step))) { on += step; step *= 2; if (on > 2000) return null; }
      var off = on + step;
      while (off - on > 1) { var m = (on + off) >> 1; if (kept(at + dir * m)) on = m; else off = m; }
      return at + dir * on;
    }
    var lo = edge(-1), hi = edge(1);
    if (lo === null || hi === null) return null;
    // ばらつきの粗い時に飛び越えた 0 を、終了の線の側に合わせる
    if (!kurabeSettled(r)) return [Math.min(lo, 0), Math.max(hi, 0)];
    return r.d > 0 ? [Math.max(lo, 1), hi] : [lo, Math.min(hi, -1)];
  }
  function kurabeSettled(r) { return !!r && r.p < KURABE_LINE; }
  /** 確率の表示。10% 未満は小数 1 桁で切り捨て（1% の線の上下が、表示でも食い違わない） */
  function kurabePct(p) {
    if (p < 0.001) return '0.1% 未満';
    return p < 0.1 ? (Math.floor(p * 1000 + 1e-9) / 10).toFixed(1) + '%' : Math.round(p * 100) + '%';
  }

  /** 2 つの山の点の位置。1 つ目は横の軸から上へ、2 つ目は下へ積む。遠い値は右の端にまとめる（over が true） */
  function kurabeChart(trials, w, h) {
    var ms = trials.map(function (t) { return t[1]; });
    var lo = 150, hi = 450;
    if (ms.length) {
      lo = Math.floor(Math.min.apply(null, ms) / 50) * 50;
      hi = Math.max(lo + 200, Math.min(Math.ceil((Math.max.apply(null, ms) + 1) / 50) * 50, Math.ceil(median(ms) * 1.7 / 50) * 50));
    }
    var bins = 30, bw = (hi - lo) / bins, stack = [new Array(bins).fill(0), new Array(bins).fill(0)];
    var over = false, mid = h / 2, gap = 11;
    var dots = trials.map(function (t) {
      var k = Math.floor((t[1] - lo) / bw);
      if (k >= bins) { k = bins - 1; over = true; }
      return { c: t[0], k: k, s: stack[t[0]][k]++ };
    });
    var top = Math.max.apply(null, stack[0].concat(stack[1], [1]));
    var size = Math.min(w / bins, (mid - gap - 2) / top);
    dots.forEach(function (o) {
      o.x = (o.k + 0.5) * w / bins;
      o.y = mid + (o.c ? 1 : -1) * (gap + (o.s + 0.5) * size);
    });
    var step = hi - lo > 500 ? 200 : hi - lo > 250 ? 100 : 50, ticks = [];
    for (var v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push({ v: v, x: (v - lo) / (hi - lo) * w });
    return {
      w: w, h: h, mid: mid, gap: gap, r: size * 0.46, dots: dots, ticks: ticks, lo: lo, hi: hi, over: over,
      med: [0, 1].map(function (c) { var m = median(valuesOf(trials, c)); return isFinite(m) ? { v: m, x: Math.min(w, (m - lo) / (hi - lo) * w) } : null; }),
    };
  }

  /** 条件の名前。制御文字と、字の向きを変える記号は落とす */
  function kurabeName(v) {
    return typeof v === 'string' ? Array.from(v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').trim()).slice(0, KURABE_NAME_MAX).join('') : '';
  }
  // 1 回を 3 文字（ms × 2 ＋ どちらか、36 進）にする。保存と URL が同じ形
  function kurabePack(trials) { return trials.map(function (t) { return ('00' + (t[1] * 2 + t[0]).toString(36)).slice(-3); }).join(''); }
  /** 読めない・範囲の外・組の中が 5 回ずつでないなら null。partial なら最後の組は途中でよい */
  function kurabeUnpack(s, partial) {
    if (typeof s !== 'string' || !/^[0-9a-z]*$/.test(s) || s.length % 3 || s.length > KURABE_MAX * 3) return null;
    var out = [];
    for (var i = 0; i < s.length; i += 3) {
      var v = parseInt(s.slice(i, i + 3), 36), ms = v >> 1;
      if (ms < HANSHA_TOO_FAST || ms > KURABE_TOO_SLOW) return null;
      out.push([v & 1, ms]);
    }
    for (var b = 0; b < out.length; b += KURABE_BLOCK) {
      var g = out.slice(b, b + KURABE_BLOCK), ones = valuesOf(g, 1).length;
      if (g.length === KURABE_BLOCK ? ones !== 5 : !partial || ones > 5 || g.length - ones > 5) return null;
    }
    return out;
  }
  function kurabeNormOne(r) {
    if (!r || typeof r !== 'object') return null;
    var x = kurabeName(r.x), y = kurabeName(r.y), at = isoDate(r.at), t = kurabeUnpack(r.v);
    return x && y && x !== y && at && t && t.length ? { at: at, x: x, y: y, v: r.v } : null;
  }
  /** 保存の形 { cur, done }。cur は進行中（order は今の組の順番）、done は終わった実験（古い→新しい） */
  function normKurabe(d) {
    d = d && typeof d === 'object' && !Array.isArray(d) ? d : {};
    var c = d.cur && typeof d.cur === 'object' ? d.cur : null, cur = null;
    if (c) {
      var x = kurabeName(c.x), y = kurabeName(c.y), t = kurabeUnpack(c.v, true);
      var o = Array.isArray(c.order) && c.order.length === KURABE_BLOCK && c.order.every(function (q) { return q === 0 || q === 1; }) && c.order.filter(Boolean).length === 5 ? c.order.slice() : null;
      // 途中の組は、ランダムの順番と済んだ回が合っていること
      if (x && y && x !== y && t && o && t.slice(Math.floor(t.length / KURABE_BLOCK) * KURABE_BLOCK).every(function (q, i) { return q[0] === o[i]; })) cur = { x: x, y: y, v: c.v, order: o };
    }
    return { cur: cur, done: (Array.isArray(d.done) ? d.done : []).map(kurabeNormOne).filter(Boolean).slice(-KURABE_DONE_MAX) };
  }
  /** 実験 → 「#」から始まる文字列（名前 2 つ・全部の回・日時） */
  function kurabeEncode(e, atMs) {
    return withTime(['x=' + encodeURIComponent(e.x), 'y=' + encodeURIComponent(e.y), 'v=' + kurabePack(e.trials)], atMs);
  }
  function kurabeDecode(hash) {
    var p = {};
    String(hash || '').replace(/^#/, '').split('&').forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) p[kv.slice(0, i)] = kv.slice(i + 1); });
    if (!p.v || !p.x || !p.y) return null;
    var x, y;
    try { x = kurabeName(decodeURIComponent(p.x)); y = kurabeName(decodeURIComponent(p.y)); } catch (e) { return null; }
    var t = kurabeUnpack(p.v);
    return x && y && x !== y && t && t.length ? { x: x, y: y, trials: t, atMs: timeOf(p) } : null;
  }

  // --- バックアップファイル（README「ツールを追加するとき」20。決定 D31） ---
  // 形式: { tool, version, exportedAt, data }。data はブラウザに保存しているものと同じ形
  var BACKUP_VERSION = 1;

  /** 書き出すファイル名: <ツール名>-backup-YYYYMMDD.json（日付は端末の時計） */
  function backupFileName(tool, date) {
    var d = date || new Date();
    return tool + '-backup-' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '.json';
  }

  /** 書き出す中身 */
  function buildBackup(tool, data, date) {
    return { tool: tool, version: BACKUP_VERSION, exportedAt: (date || new Date()).toISOString(), data: data };
  }

  /**
   * 読み込んだファイルの文字列を確かめる。中身の正規化は normRecords で行う
   * @returns {{ok: true, data: object} | {ok: false, error: string}} error は画面にそのまま出す文
   */
  function parseBackup(text, tool, requiredKeys) {
    var o;
    try { o = JSON.parse(text); } catch (e) { o = null; }
    if (!o || typeof o !== 'object' || Array.isArray(o) || typeof o.tool !== 'string') {
      return { ok: false, error: 'ファイルを読み取れませんでした。このツールの「ファイルに書き出す」で作った .json ファイルを選んでください。' };
    }
    if (o.tool !== tool) {
      return { ok: false, error: 'ほかのツール（' + o.tool.slice(0, 40) + '）のファイルです。このツールで書き出したファイルを選んでください。' };
    }
    if (o.version !== BACKUP_VERSION) {
      return { ok: false, error: typeof o.version === 'number' && o.version > BACKUP_VERSION
        ? '新しいバージョンのツールで書き出したファイルのため読み込めません。ページを再読み込みしてから、もう一度お試しください。'
        : 'ファイルの形式が正しくないため読み込めません。このツールの「ファイルに書き出す」で保存したファイルを選んでください。' };
    }
    var data = o.data;
    var missing = !data || typeof data !== 'object' || Array.isArray(data) ||
      (requiredKeys || []).some(function (k) { return data[k] === undefined || data[k] === null; });
    if (missing) return { ok: false, error: 'ファイルの内容が不足しているため読み込めません。このツールの「ファイルに書き出す」で保存したファイルを選んでください。' };
    return { ok: true, data: data };
  }

  var api = {
    mean: mean, median: median,
    TONE_GAIN: TONE_GAIN, TONE_MAX_GAIN: TONE_MAX_GAIN, TONE_SECONDS: TONE_SECONDS, TONE_RAMP: TONE_RAMP, CHECK_FREQ: CHECK_FREQ, TEST_FREQS: TEST_FREQS,
    playableFreqs: playableFreqs, mimiPlan: mimiPlan, mimiResult: mimiResult,
    HANSHA_TRIALS: HANSHA_TRIALS, HANSHA_TOO_FAST: HANSHA_TOO_FAST, HANSHA_WAIT_MIN: HANSHA_WAIT_MIN, HANSHA_WAIT_MAX: HANSHA_WAIT_MAX,
    hanshaWait: hanshaWait, hanshaJudge: hanshaJudge, hanshaSummary: hanshaSummary, rulerMs: rulerMs, G: G,
    CARD_W_MM: CARD_W_MM, CARD_H_MM: CARD_H_MM, CSS_PX_PER_MM: CSS_PX_PER_MM, SCALE_MIN: SCALE_MIN, SCALE_MAX: SCALE_MAX,
    pxPerMmFromCard: pxPerMmFromCard, normScale: normScale, mmToPt: mmToPt,
    ROOGAN_SIZES: ROOGAN_SIZES, normNearCm: normNearCm,
    REC_MAX: REC_MAX, normRecords: normRecords, recordChart: recordChart,
    KURABE_BLOCK: KURABE_BLOCK, KURABE_MAX: KURABE_MAX, KURABE_LINE: KURABE_LINE, KURABE_TOO_SLOW: KURABE_TOO_SLOW, KURABE_NAME_MAX: KURABE_NAME_MAX,
    kurabeOrder: kurabeOrder, seededRandom: seededRandom, kurabeTest: kurabeTest, kurabeNeed: kurabeNeed, kurabeRange: kurabeRange, kurabeLooks: kurabeLooks, kurabeSettled: kurabeSettled, kurabePct: kurabePct,
    kurabeChart: kurabeChart, kurabeName: kurabeName, kurabePack: kurabePack, kurabeUnpack: kurabeUnpack, normKurabe: normKurabe, kurabeEncode: kurabeEncode, kurabeDecode: kurabeDecode,
    backupFileName: backupFileName, buildBackup: buildBackup, parseBackup: parseBackup,
    HANSHA_BANDS: HANSHA_BANDS, shareEncode: shareEncode, shareDecode: shareDecode, shareKind: shareKind, shareKinds: shareKinds, shareKindLabel: shareKindLabel,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Calc = api;
})(this);
