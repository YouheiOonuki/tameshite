// 使い方の「最終確認日」が constants.js の CHECKED から出ていて、手で書いた控えが無いか（Q-287、Q-349。otasuke の tests/guide-date.test.js と同じ目的）。
// 使い方は日付を HTML に持たず、末尾の script が constants.js の CHECKED を #checked に描く（正は 1 か所。loan-sim の guide-date.test.js と同じ形）。
// なので比べるのは (1) HTML に手書きの日付が無く #checked が空か、(2) script を動かすと CHECKED がそのまま出るか。
// 「最終確認日」を書いたページが増えたら、GUIDES に無いと落ちる。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const K = require('../constants.js');
const GUIDES = ['doutai', 'hansha', 'kioku', 'mimi', 'roogan'].map((d) => d + '/guide.html');

// 「最終確認日」「Last checked」の直後（60 字以内）に手で書いた日付（空の <time datetime=""> は数えない）
function handDates(h) {
  const out = [];
  for (const m of h.matchAll(/(?:最終確認日|Last checked)([\s\S]{0,60})/g)) {
    const s = m[1];
    const t = s.match(/^[^<。.]*<time datetime="([^"]*)">([^<]*)<\/time>/);
    if (t) { if (t[1] || t[2]) out.push(t[0]); continue; }
    const a = s.match(/^[^。<]{0,8}?(\d{4}-\d{2}-\d{2}|\d{4} ?年 ?\d{1,2} ?月 ?\d{1,2} ?日)/);
    if (a) out.push(a[1]);
  }
  return out;
}

// script を動かすための最小の DOM
function runScript(h) {
  const body = [...h.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('Constants.CHECKED'));
  assert.ok(body, 'CHECKED を描く script が無い');
  const byId = {};
  const document = { getElementById: (id) => (byId[id] ||= { textContent: '', dateTime: '' }) };
  const window = {};
  const ctx = vm.createContext({ window, document });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'constants.js'), 'utf8'), Object.assign(ctx, { module: undefined }));
  window.Constants = ctx.Constants; // constants.js は this に Constants を置く（ブラウザでは window）
  vm.runInContext(body, ctx);
  return byId;
}

const pages = [];
(function walk(d) {
  for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
    if (['node_modules', '.git', 'tests', 'tools', '.github'].includes(e.name)) continue;
    const p = d ? `${d}/${e.name}` : e.name;
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.html') && /最終確認日|Last checked/.test(read(p))) pages.push(p);
  }
})('');

test('CHECKED は ISO の日付で、今日より先でない', () => {
  assert.match(K.CHECKED, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(K.CHECKED <= new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10) /* 今日は日本時間で数える（UTC だと 0〜9 時に当日の CHECKED で落ちる） */);
});

test('「最終確認日」を書いたページは全部 GUIDES にある（増えたらここに足す）', () => {
  assert.deepEqual(pages.sort(), [...GUIDES].sort());
});

for (const p of GUIDES) {
  test(`${p} は手書きの日付を持たず、constants.js を読み込んで #checked に CHECKED を出す`, () => {
    const h = read(p);
    assert.deepEqual(handDates(h), []);
    assert.match(h, /最終確認日 <time datetime="" id="checked"><\/time>/);
    assert.match(h, /<script src="\.\.\/constants\.js"><\/script>/);
    const { checked } = runScript(h);
    const [y, m, d] = K.CHECKED.split('-').map(Number);
    assert.equal(checked.dateTime, K.CHECKED);
    assert.equal(checked.textContent, `${y}年${m}月${d}日`);
  });
}
