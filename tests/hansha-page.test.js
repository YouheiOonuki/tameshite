// 5 回のテストの画面（hansha.js）: 遅すぎる回は数えない。開いたままのタブに共有の URL を貼ったら、その結果を開き直す
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Calc = require('../calc.js');
const read = (r) => fs.readFileSync(path.join(__dirname, '..', r), 'utf8');

/** 画面の代わり。どの id にも同じ形の物を返す */
function world(file) {
  const els = {}, listeners = {}, saved = [];
  const el = () => { const e = { textContent: '', innerHTML: '', className: '', value: '', hidden: false, style: {}, dataset: {}, classList: { contains: () => false, toggle() {}, add() {}, remove() {} }, addEventListener() {}, setAttribute() {}, appendChild() {}, querySelector: () => null, querySelectorAll: () => [] }; return e; };
  const $ = (id) => (els[id] ??= el()), location = { hash: '', reloads: 0, reload() { this.reloads++; } };
  const window = { Calc, location, addEventListener(t, f) { (listeners[t] ??= []).push(f); }, HanshaSignal(o) { window.signal = o; return { wait() {}, stop() {} }; } };
  window.Tameshite = { $, store: { get: () => null, set() {} }, records: () => ({ hansha: [], mimi: [] }), recordChart() {}, addRecord: (k, r) => saved.push(r), shareCard() {}, sharedCard() {}, sharedResult: () => null, clearShared() {}, backupSetup() {}, registerSW() {}, fmtDate: () => '' };
  vm.runInNewContext(read(file), { window, location, document: { getElementById: $, createElement: el, addEventListener() {}, querySelectorAll: () => [], body: el() }, navigator: {}, performance, setTimeout, clearTimeout, console, isFinite, Number, Math });
  return { window, location, els, saved, go(h) { location.hash = h; (listeners.hashchange || []).forEach((f) => f({})); } };
}

test('5 回のテスト: 上限は「2条件を比較」と同じ値と同じ字。遅すぎた回は数えず、その回をやり直す', () => {
  const w = world('hansha/hansha.js'), s = w.window.signal, max = Calc.KURABE_TOO_SLOW;
  s.onTap('mouse');
  for (const ms of [300, max + 1, 7000, max, 250, 260, 270]) s.onPress({ kind: 'ok', ms }, 'mouse');
  assert.deepEqual(w.saved.map((r) => [r.median, r.mean]), [[270, Math.round((300 + max + 250 + 260 + 270) / 5)]]);
  s.onTap('mouse'); s.onPress({ kind: 'ok', ms: max + 1 }, 'mouse');
  assert.equal(w.els.stage.className, 'stage bad'); assert.equal(w.els['stage-big'].textContent, '遅すぎました');
  assert.ok(read('hansha/kurabe.js').includes("again('遅すぎました')"));
});

test('開いたままのタブで # を共有の URL に替えたら、開き直す。共有の URL でない # では何もしない', () => {
  const trials = []; for (let i = 0; i < 10; i++) trials.push([i % 2, 250 + i]);
  const five = Calc.shareEncode('hansha', { median: 231, mean: 240, best: 198, input: 'mouse' }, 1790942640000);
  const two = Calc.kurabeEncode({ x: '右手', y: '左手', trials }, 1790942640000);
  assert.ok(Calc.kurabeDecode(two));
  for (const [file, links] of [['hansha/hansha.js', [five, two]], ['mimi/mimi.js', ['#hz=16000&f=1&t=1790942640']]]) {
    const w = world(file);
    for (const h of ['', '#kurabe', '#five', '#m=abc']) w.go(h);
    assert.equal(w.location.reloads, 0, file);
    links.forEach((h, i) => { w.go(h); assert.equal(w.location.reloads, i + 1, file + ' ' + h); });
  }
});
