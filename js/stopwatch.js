(function () {
  'use strict';

  var KEY = 'lifetool-stopwatch';
  var baseTitle = document.title;
  var displayEl = document.getElementById('clockDisplay');
  var statusEl = document.getElementById('clockStatus');
  var startBtn = document.getElementById('startBtn');
  var lapBtn = document.getElementById('lapBtn');
  var resetBtn = document.getElementById('resetBtn');
  var fullBtn = document.getElementById('fullBtn');
  var copyBtn = document.getElementById('copyBtn');
  var csvBtn = document.getElementById('csvBtn');
  var stageEl = document.getElementById('stopwatchStage');
  var lapBody = document.getElementById('lapBody');
  var lapTable = document.getElementById('lapTable');
  var lapEmpty = document.getElementById('lapEmpty');
  var copyStatus = document.getElementById('copyStatus');

  var accumulated = 0;
  var runStartedAt = 0;
  var running = false;
  var laps = [];

  function pad(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function elapsed() {
    var ms = accumulated;
    if (running) ms += Date.now() - runStartedAt;
    return ms < 0 ? 0 : ms;
  }

  function formatTime(ms) {
    if (ms < 0 || !isFinite(ms)) ms = 0;
    var cs = Math.floor(ms / 10) % 100;
    var totalSeconds = Math.floor(ms / 1000);
    var seconds = totalSeconds % 60;
    var minutes = Math.floor(totalSeconds / 60) % 60;
    var hours = Math.floor(totalSeconds / 3600);
    var clock = (hours > 0 ? hours + ':' : '') + pad(minutes) + ':' + pad(seconds) + '.' + pad(cs);
    return clock;
  }

  function save() {
    var payload = {
      running: running,
      accumulated: accumulated,
      runStartedAt: running ? runStartedAt : 0,
      laps: laps
    };
    try { localStorage.setItem(KEY, JSON.stringify(payload)); } catch (err) { /* private mode */ }
  }

  function load() {
    var raw;
    try { raw = localStorage.getItem(KEY); } catch (err) { return; }
    if (!raw) return;
    var data;
    try { data = JSON.parse(raw); } catch (err) { return; }
    if (!data || typeof data !== 'object') return;
    accumulated = typeof data.accumulated === 'number' && data.accumulated > 0 ? data.accumulated : 0;
    laps = [];
    if (Array.isArray(data.laps)) {
      for (var i = 0; i < data.laps.length; i++) {
        var lap = data.laps[i];
        if (!lap || typeof lap.total !== 'number' || typeof lap.split !== 'number') continue;
        if (lap.total < 0 || lap.split < 0) continue;
        laps.push({ total: lap.total, split: lap.split });
      }
    }
    if (data.running && typeof data.runStartedAt === 'number' && data.runStartedAt > 0) {
      running = true;
      runStartedAt = data.runStartedAt;
    }
  }

  function renderLaps() {
    lapBody.textContent = '';
    var hasLaps = laps.length > 0;
    lapEmpty.hidden = hasLaps;
    lapTable.hidden = !hasLaps;
    copyBtn.disabled = !hasLaps;
    csvBtn.disabled = !hasLaps;
    if (!hasLaps) return;

    var fastest = Infinity;
    var slowest = -Infinity;
    for (var i = 0; i < laps.length; i++) {
      if (laps[i].split < fastest) fastest = laps[i].split;
      if (laps[i].split > slowest) slowest = laps[i].split;
    }
    var mark = laps.length >= 2 && fastest !== slowest;

    for (var index = laps.length - 1; index >= 0; index--) {
      var item = laps[index];
      var row = document.createElement('tr');
      if (mark && item.split === fastest) row.className = 'lap-fast';
      else if (mark && item.split === slowest) row.className = 'lap-slow';
      var values = [String(index + 1), formatTime(item.split), formatTime(item.total)];
      for (var c = 0; c < values.length; c++) {
        var cell = document.createElement('td');
        cell.textContent = values[c];
        if (c === 1) cell.className = 'lap-split';
        row.appendChild(cell);
      }
      lapBody.appendChild(row);
    }
  }

  function render() {
    var ms = elapsed();
    var text = formatTime(ms);
    displayEl.textContent = text;
    if (running) statusEl.textContent = '측정 중';
    else if (ms > 0) statusEl.textContent = '정지';
    else statusEl.textContent = '준비';
    startBtn.textContent = running ? '정지' : '시작';
    startBtn.setAttribute('aria-label', running ? '정지' : '시작');
    lapBtn.disabled = !running;
    stageEl.dataset.running = running ? '1' : '0';
    stageEl.dataset.laps = String(laps.length);
    if (running || ms > 0) document.title = text + ' · 스톱워치 | 생활도구';
    else document.title = baseTitle;
    renderLaps();
  }

  function startStop() {
    if (running) {
      accumulated = elapsed();
      running = false;
      runStartedAt = 0;
    } else {
      runStartedAt = Date.now();
      running = true;
    }
    save();
    render();
  }

  function addLap() {
    if (!running) return;
    var total = elapsed();
    var previous = laps.length ? laps[laps.length - 1].total : 0;
    laps.push({ total: total, split: Math.max(0, total - previous) });
    save();
    render();
  }

  function resetWatch() {
    accumulated = 0;
    runStartedAt = 0;
    running = false;
    laps = [];
    copyStatus.textContent = '';
    try { localStorage.removeItem(KEY); } catch (err) { /* ignore */ }
    render();
  }

  function tableText() {
    var lines = ['랩,구간,누적'];
    for (var i = 0; i < laps.length; i++) {
      lines.push((i + 1) + ',' + formatTime(laps[i].split) + ',' + formatTime(laps[i].total));
    }
    return lines.join('\r\n');
  }

  function copyLaps() {
    if (!laps.length) return;
    var text = tableText();
    var done = function () { copyStatus.textContent = '구간 기록을 복사했습니다.'; };
    var failed = function () { copyStatus.textContent = '복사하지 못했습니다. CSV 저장을 이용해 주세요.'; };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () {
        if (fallbackCopy(text)) done();
        else failed();
      });
      return;
    }
    if (fallbackCopy(text)) done();
    else failed();
  }

  function fallbackCopy(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
    area.remove();
    return ok;
  }

  function downloadCsv() {
    if (!laps.length) return;
    var blob = new Blob(['\uFEFF' + tableText()], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = 'stopwatch-laps.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    copyStatus.textContent = 'CSV 파일을 저장했습니다.';
  }

  load();
  render();

  startBtn.addEventListener('click', startStop);
  lapBtn.addEventListener('click', addLap);
  resetBtn.addEventListener('click', resetWatch);
  copyBtn.addEventListener('click', copyLaps);
  csvBtn.addEventListener('click', downloadCsv);
  fullBtn.addEventListener('click', function () {
    if (!document.fullscreenElement) {
      if (stageEl.requestFullscreen) stageEl.requestFullscreen().catch(function () {});
    } else if (document.exitFullscreen) {
      document.exitFullscreen().catch(function () {});
    }
  });
  document.addEventListener('fullscreenchange', function () {
    var active = document.fullscreenElement === stageEl;
    fullBtn.textContent = active ? '전체화면 종료' : '전체화면';
    fullBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  document.addEventListener('keydown', function (event) {
    var tag = event.target && event.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (event.target && event.target.isContentEditable)) return;
    if (event.code === 'Space') {
      event.preventDefault();
      startStop();
    } else if ((event.key === 'l' || event.key === 'L') && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      addLap();
    } else if ((event.key === 'r' || event.key === 'R') && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      resetWatch();
    }
  });

  window.addEventListener('pagehide', save);

  function tick() {
    if (running) render();
    setTimeout(tick, document.hidden ? 200 : 30);
  }
  tick();
})();
