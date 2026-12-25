// ===========================
// 反射神経テスト（K95） — 合図（緑）からタップまでの時間を 5 回測る。合図と押した時刻の取り方は signal.js
// ===========================
(function () {
  'use strict';
  var Calc = window.Calc, T = window.Tameshite, $ = T.$;
  var stage = $('stage'), big = $('stage-big'), sub = $('stage-sub'), status = $('stage-status');
  var el = { result: $('result'), rsub: $('result-sub'), recTable: $('rec-table'), recState: $('rec-state') };

  var times = [], lastInput = 'touch', running = false;

  function setStage(cls, b, s) {
    stage.className = 'stage' + (cls ? ' ' + cls : '');
    big.textContent = b; sub.textContent = s || '';
  }
  function wait() {
    setStage('wait', '待って…', '緑になったらすぐ押す');
    status.textContent = (times.length + 1) + ' / ' + Calc.HANSHA_TRIALS + ' 回目';
    signal.wait();
  }
  var signal = window.HanshaSignal({
    stage: stage,
    active: function () { return !$('five').hidden; },
    onTap: function () {
      if (!running) { running = true; times = []; T.clearShared(); }
      wait();
    },
    onGo: function () { setStage('go', '今！', ''); },
    onEarly: function () { setStage('bad', 'フライング', 'タップでこの回をやり直し'); },
    onPress: function (j, input) {
      lastInput = input;
      if (j.kind !== 'ok') { setStage('bad', 'フライング', Calc.HANSHA_TOO_FAST + ' ms 未満は数えません。タップでやり直し'); return; }
      if (Math.round(j.ms) > Calc.KURABE_TOO_SLOW) { setStage('bad', '遅すぎました', 'タップでこの回をやり直し'); return; }
      times.push(j.ms);
      if (times.length >= Calc.HANSHA_TRIALS) return finish(j.ms);
      setStage('', Math.round(j.ms) + ' ms', 'タップで次へ（' + times.length + ' / ' + Calc.HANSHA_TRIALS + '）');
    },
  });
  // 「2条件を比較」へ移る時: 待っている途中なら、その回をやり直しにする
  window.HanshaFive = { stop: function () { if (stage.classList.contains('wait') || stage.classList.contains('go')) { signal.stop(); setStage('', 'スタート', 'ここをタップ（キーボードはスペース）'); } } };

  function finish(lastMs) {
    running = false;
    var s = Calc.hanshaSummary(times);
    setStage('', Math.round(lastMs) + ' ms', 'おわり。タップでもう一度');
    status.textContent = '5 回: ' + times.map(function (x) { return Math.round(x); }).join('・') + ' ms';
    el.result.textContent = '中央値 ' + s.median + ' ms';
    el.rsub.textContent = '平均 ' + s.mean + ' ms・最速 ' + s.best + ' ms（' + (lastInput === 'key' ? 'キーボード' : lastInput === 'mouse' ? 'マウス' : 'タッチ') + '）。同じ端末・同じ押し方どうしで比べてください。';
    var rec = { median: s.median, mean: s.mean, best: s.best, input: lastInput };
    T.addRecord('hansha', rec);
    renderRecords();
    T.shareCard({ test: 'hansha', r: rec, result: el.result.textContent, sub: '平均 ' + s.mean + ' ms・最速 ' + s.best + ' ms（' + INPUT_NAME[lastInput] + '）' });
  }
  var INPUT_NAME = { key: 'キーボード', mouse: 'マウス', touch: 'タッチ', pen: 'ペン' };

  // --- 定規の換算 ---
  var rulerIn = $('ruler-cm'), rulerOut = $('ruler-ms');
  rulerIn.addEventListener('input', function () {
    var ms = rulerIn.value === '' ? NaN : Calc.rulerMs(rulerIn.value);
    rulerOut.textContent = isFinite(ms) && Number(rulerIn.value) <= 100 ? '約 ' + Math.round(ms) + ' ms' : '—';
  });
  $('ruler-table').innerHTML = '<tr><th>落ちた長さ</th><th class="num">時間</th></tr>' + [5, 10, 15, 20, 25, 30].map(function (cm) {
    return '<tr><td>' + cm + ' cm</td><td class="num">約 ' + Math.round(Calc.rulerMs(cm)) + ' ms</td></tr>';
  }).join('');

  // --- 記録 ---
  function renderRecords() {
    var list = T.records().hansha.slice().reverse();
    T.recordChart($('rec-chart'), { name: '中央値', dir: 'min', fmt: function (v) { return v + ' ms'; }, values: list.slice().reverse().map(function (r) { return r.median; }) });
    el.recState.textContent = list.length ? list.length + ' 回（最新 中央値 ' + list[0].median + ' ms）' : 'まだありません';
    var name = { key: 'キー', mouse: 'マウス', touch: 'タッチ', pen: 'ペン' };
    el.recTable.innerHTML = list.length ? '<tr><th>日時</th><th class="num">中央値</th><th class="num">最速</th><th>押し方</th></tr>' + list.map(function (r) {
      return '<tr><td>' + T.fmtDate(r.at) + '</td><td class="num">' + r.median + ' ms</td><td class="num">' + r.best + ' ms</td><td>' + name[r.input] + '</td></tr>';
    }).join('') : '';
  }
  // --- 共有の URL（#m=…）で開いたとき: 送った人の結果を出す（記録には入れない） ---
  var shared = T.sharedResult('hansha');
  if (shared) {
    el.result.textContent = '中央値 ' + shared.median + ' ms';
    el.rsub.textContent = '共有された結果です。スタートを押すと、あなたの反応を測ります。';
    T.sharedCard({ test: 'hansha', r: shared, result: el.result.textContent, sub: '平均 ' + shared.mean + ' ms・最速 ' + shared.best + ' ms（' + INPUT_NAME[shared.input] + '）',
      again: function () { stage.scrollIntoView({ block: 'center' }); stage.focus({ preventScroll: true }); } });
  }
  // 開いたままのタブで # だけ替わった時（共有の URL を貼った時）も、開いた時と同じにする。「2条件を比較」の結果も
  window.addEventListener('hashchange', function () { if (Calc.shareDecode('hansha', location.hash) || Calc.kurabeDecode(location.hash)) location.reload(); });
  T.backupSetup({ kind: 'hansha', afterImport: function () { renderRecords(); window.HanshaKurabe.reload(); }, afterClear: renderRecords });
  renderRecords();
  T.registerSW('../sw.js');
})();
