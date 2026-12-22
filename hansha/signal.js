// ===========================
// 反射神経の合図 — 待つ → 緑 → 押す、の 1 回分。5 回のテスト（hansha.js）と「2つをくらべる」（kurabe.js）が同じ測り方で使う
// 合図の時刻は色を変えた requestAnimationFrame の時刻、押した時刻は pointerdown / keydown の event.timeStamp（どちらも performance.now() と同じ物差し）
// ===========================
(function () {
  'use strict';
  var Calc = window.Calc;

  function now(e) {
    // event.timeStamp は performance.now() と同じ基準の高分解能の時刻（古いブラウザで違う基準なら使わない）
    var p = performance.now();
    return e && e.timeStamp > 0 && e.timeStamp <= p + 1 && p - e.timeStamp < 1000 ? e.timeStamp : p;
  }

  /**
   * o: { stage: 押す枠, active(): 今この枠を使っているか, onTap(input): 測っていない時に押した,
   *      onGo(): 緑にする, onEarly(): 緑の前に押した, onPress(判定 { kind, ms }, input): 緑の後に押した }
   * 返り値: { wait(): 赤の待ちを始める, stop(): やめる }
   */
  window.HanshaSignal = function (o) {
    var phase = 'rest', timer = 0, signalAt = null;   // rest | waiting | go
    function wait() {
      phase = 'waiting'; signalAt = null;
      clearTimeout(timer);
      timer = setTimeout(function () {
        requestAnimationFrame(function (ts) {
          if (phase !== 'waiting') return;
          o.onGo();
          signalAt = ts;
          phase = 'go';
        });
      }, Calc.hanshaWait(Math.random()));
    }
    function stop() { clearTimeout(timer); phase = 'rest'; }
    function press(e, input) {
      var t = now(e);
      if (phase === 'rest') return o.onTap(input);
      var was = phase;
      stop();
      if (was === 'waiting') return o.onEarly();
      o.onPress(Calc.hanshaJudge(signalAt, t), input);
    }
    o.stage.addEventListener('pointerdown', function (e) {
      if (e.button && e.button !== 0) return;
      e.preventDefault();
      press(e, e.pointerType === 'mouse' ? 'mouse' : e.pointerType === 'pen' ? 'pen' : 'touch');
    });
    document.addEventListener('keydown', function (e) {
      if (!o.active() || e.repeat || (e.key !== ' ' && e.key !== 'Enter')) return;
      var tag = (document.activeElement && document.activeElement.tagName) || '';
      if (/INPUT|SELECT|TEXTAREA|BUTTON|SUMMARY|A/.test(tag) && document.activeElement !== o.stage) return;
      e.preventDefault();
      press(e, 'key');
    });
    return { wait: wait, stop: stop };
  };
})();
