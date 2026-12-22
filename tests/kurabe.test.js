// 反射神経テスト「2つをくらべる」（yorozu-plans Q-2440）: くじ・確率・あと何回・保存・URL・画面の決まり
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../calc.js');

const read = (r) => fs.readFileSync(path.join(__dirname, '..', r), 'utf8');
const block = (a, b) => a.map((v) => [0, 200 + v]).concat(b.map((v) => [1, 200 + v]));
// 作り物の反応時間: 正規＋指数（遅い側に裾が長い）。shift は片方だけに足す差
function maker(seed) {
  const rnd = C.seededRandom(seed);
  const nz = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  return (n, shift) => {
    const t = [];
    while (t.length < n) for (const c of C.kurabeOrder(rnd)) t.push([c, Math.round(Math.min(3000, Math.max(100, 210 + 25 * nz() - 35 * Math.log(1 - rnd()) + (c ? shift : 0))))]);
    return t;
  };
}

test('くじ: 10 回の中に 5 回ずつ。どの位置も半々に近い', () => {
  const rnd = C.seededRandom(7), at = new Array(10).fill(0);
  for (let i = 0; i < 20000; i++) {
    const o = C.kurabeOrder(rnd);
    assert.equal(o.reduce((s, x) => s + x, 0), 5);
    o.forEach((x, k) => { at[k] += x; });
  }
  for (const n of at) assert.ok(Math.abs(n / 20000 - 0.5) < 0.015, String(n));
});

test('確率（手で数えた 1）: 1〜5 と 6〜10 に分かれた 10 回 → 252 通りのうち 12 通り', () => {
  // 差が 5 になるのは、真ん中が 3 と 8 のときだけ。片方が {1,2,3} と {4,5,6,7} から 2 つ = 6 通り、逆向きも 6 通り
  const r = C.kurabeTest(block([1, 2, 3, 4, 5], [6, 7, 8, 9, 10]));
  assert.equal(r.a, 203); assert.equal(r.b, 208); assert.equal(r.d, 5);
  assert.ok(Math.abs(r.p - 12 / 252) < 1e-12);
});

test('確率（手で数えた 2）: {1,2,3,4,10} と {5,…,9} → 252 通りのうち 48 通り', () => {
  // 差が 4 以上: 真ん中が (3,8) 6 通り、(3,7) は {4,5,6} から 2 つ × {8,9,10} から 2 つ = 9 通り、(4,8) も 9 通り。計 24、逆向きも 24
  const r = C.kurabeTest(block([1, 2, 3, 4, 10], [5, 6, 7, 8, 9]));
  assert.equal(r.d, 4);
  assert.ok(Math.abs(r.p - 48 / 252) < 1e-12);
});

test('あと何回（手で計算）: 20 回・差 10・ばらつき 10 → 20 × 2.576² = 132.7 → 140 回。差 0 は null', () => {
  assert.equal(C.kurabeNeed({ n: 20, d: -10, spread: 10 }), 140);
  assert.equal(C.kurabeNeed({ n: 20, d: 10, spread: 2 }), 30);
  assert.equal(C.kurabeNeed({ n: 20, d: 0, spread: 10 }), null);
});

test('違いが無い 2 つの実験 10,000 本: 確率 5% 以下は 5%、30% 以下は 30% を超えず、大きく下回らない', () => {
  const make = maker(2440);
  let p5 = 0, p30 = 0, p1 = 0;
  for (let i = 0; i < 10000; i++) {
    const p = C.kurabeTest(make(20, 0), 499).p;
    if (p <= 0.05) p5++;
    if (p <= 0.3) p30++;
    if (p <= 0.01) p1++;
  }
  assert.ok(p5 >= 350 && p5 <= 550, '5%: ' + p5);
  assert.ok(p30 >= 2700 && p30 <= 3140, '30%: ' + p30);
  assert.ok(p1 >= 50 && p1 <= 130, '1%: ' + p1);
});

test('10 回ごとに 100 回まで見続けても、違いが無いのに決着するのは 5% ほどまで', () => {
  const make = maker(11);
  let settled = 0;
  for (let i = 0; i < 1000; i++) {
    const t = make(100, 0);
    for (let n = 10; n <= 100; n += 10) if (C.kurabeSettled(C.kurabeTest(t.slice(0, n), 999))) { settled++; break; }
  }
  assert.ok(settled >= 15 && settled <= 60, String(settled));
});

test('大きな違い（40 ms）が在れば、100 回までに 9 割以上が決着する', () => {
  const make = maker(5);
  let settled = 0;
  for (let i = 0; i < 200; i++) {
    const t = make(100, 40);
    for (let n = 10; n <= 100; n += 10) if (C.kurabeSettled(C.kurabeTest(t.slice(0, n), 999))) { settled++; break; }
  }
  assert.ok(settled >= 180, String(settled));
});

test('同じ値なら同じ確率（開き直しても、受け取った人の画面でも）', () => {
  const t = maker(3)(40, 15);
  assert.equal(C.kurabeTest(t).p, C.kurabeTest(C.kurabeUnpack(C.kurabePack(t))).p);
});

test('確率の表示: 1% の線の上下が表示でも食い違わない', () => {
  assert.equal(C.kurabePct(0.314), '31%');
  assert.equal(C.kurabePct(0.0999), '9.9%');
  assert.equal(C.kurabePct(0.01), '1.0%');
  assert.equal(C.kurabePct(0.00999), '0.9%');
  assert.equal(C.kurabePct(0.0001), '0.1% 未満');
});

test('URL: 名前・全部の回・日時が往復する。壊れた物・5 回ずつでない物・範囲の外は読まない', () => {
  const trials = maker(9)(20, 0), at = Date.parse('2026-12-23T00:00:00Z');
  const h = C.kurabeEncode({ x: 'A&B=#', y: '片目', trials }, at);
  assert.deepEqual(C.kurabeDecode(h), { x: 'A&B=#', y: '片目', trials, atMs: at });
  const v = C.kurabePack(trials);
  for (const bad of ['', '#x=a&y=b', '#x=a&y=b&v=' + v.slice(3), '#x=a&y=b&v=' + '05k'.repeat(10), '#x=%E0%A4%A&y=b&v=' + v, '#x=&y=b&v=' + v, '#x=a&y=b&v=zzz', '#x=a&y=b&v=' + v.repeat(6), '#m=231&a=240&b=198&i=m']) assert.equal(C.kurabeDecode(bad), null, bad.slice(0, 40));
  assert.equal(C.kurabeName('  あいうえおかきくけこさ  '), 'あいうえおかきくけこ');
  assert.equal(C.kurabeName('a\u202eb\nc'), 'abc');
  assert.equal(C.shareDecode('hansha', h), null);   // 5 回の結果とは読み違えない
});

test('保存: 進行中と終わった実験をそろえる。くじの順番と合わない途中・壊れた物は捨てる', () => {
  const full = maker(4)(20, 0), order = [0, 1, 0, 1, 0, 1, 0, 1, 0, 1], at = '2026-12-23T00:00:00.000Z';
  const cur = { x: '右手', y: '左手', v: C.kurabePack(full.concat([[0, 250], [1, 260]])), order };
  assert.deepEqual(C.normKurabe({ cur, done: [] }).cur, cur);
  assert.equal(C.normKurabe({ cur: { ...cur, order: order.slice().reverse() } }).cur, null);
  assert.equal(C.normKurabe({ done: [{ at, x: '右手', y: '左手', v: C.kurabePack(full) }, { at, x: '', y: 'b', v: 'x' }, null] }).done.length, 1);
  assert.deepEqual(C.normKurabe('x'), { cur: null, done: [] });
});

test('図: 1 つ目は軸の上、2 つ目は下。点は枠の中に収まり、重ならない', () => {
  for (const t of [[], [[0, 250]], maker(6)(100, 30), block([1, 2, 3, 4, 5], [6, 7, 8, 9, 2700])]) {
    const c = C.kurabeChart(t, 340, 190);
    for (const d of c.dots) {
      assert.ok(d.x - c.r >= 0 && d.x + c.r <= 340 && d.y - c.r >= 0 && d.y + c.r <= 190);
      assert.ok(d.c ? d.y - c.r >= c.mid + c.gap - 1e-9 : d.y + c.r <= c.mid - c.gap + 1e-9);
    }
    assert.equal(new Set(c.dots.map((d) => d.x + ',' + d.y)).size, t.length);
  }
});

test('画面: 式の名前を出さず、体の事を言い切らず、名前は字としてだけ入れる', () => {
  const s = read('hansha/kurabe.js'), html = read('hansha/index.html');
  assert.doesNotMatch(s, /innerHTML|insertAdjacentHTML/);
  for (const f of [s, html]) assert.doesNotMatch(f, /検定|有意|p 値|速くな|遅くな|升|送る/);
  assert.match(html, /id="k-x"[^>]*value="右手"/);
  assert.match(html, /id="k-y"[^>]*value="左手"/);
  assert.ok(html.indexOf('signal.js') < html.indexOf('./hansha.js') && html.indexOf('./hansha.js') < html.indexOf('kurabe.js'));
});
