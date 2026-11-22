'use strict';
// 型 A（yorozu-plans D976・Q-1191）: <main> の最初の段落は答えの文。今の最初の段落（「▶ …」のリンク）は字を変えずにその後ろ。
// title・description・h1 は変えない（このテストは見ない。字は行のまま）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const firstP = html => {
  const main = html.slice(html.indexOf('<main'));
  return { main, text: main.match(/<p\b[^>]*>([\s\S]*?)<\/p>/)[1] };
};

const PAGES = [
  ['mimi/guide.html',
    '8,000 Hz から 20,000 Hz までの 10 の高さを低い順に 1 つずつ鳴らし、「聞こえた」と答えた一番高い音が結果です。加齢による聴力の低下は一般に高い音から始まる、と日本耳鼻咽喉科頭頸部外科学会は説明しています。耳に届く音の大きさは端末の音量・スピーカー・イヤホンで変わるため、この画面は結果を年齢には換算しません。',
    '<a href="./">▶ モスキート音テストを使う</a>'],
];

for (const [file, answer, link] of PAGES) {
  test(`型 A: ${file} の最初の段落は答えの文、リンクの段落はその後ろ`, () => {
    const { main, text } = firstP(read(file));
    assert.equal(text, answer);
    assert.ok(main.indexOf(link) > main.indexOf(answer));
  });
}
