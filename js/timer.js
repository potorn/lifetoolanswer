(function () {
  'use strict';

  var KEY = 'lifetool-timer';
  var RING_RADIUS = 52;
  var RING_LENGTH = 2 * Math.PI * RING_RADIUS;
  var baseTitle = document.title;

  var hoursEl = document.getElementById('hours');
  var minutesEl = document.getElementById('minutes');
  var secondsEl = document.getElementById('seconds');
  var displayEl = document.getElementById('clockDisplay');
  var statusEl = document.getElementById('clockStatus');
  var ringEl = document.getElementById('clockRing');
  var barEl = document.getElementById('clockBar');
  var barTrackEl = document.getElementById('clockBarTrack');
  var startBtn = document.getElementById('startBtn');
  var resetBtn = document.getElementById('resetBtn');
  var fullBtn = document.getElementById('fullBtn');
  var soundBtn = document.getElementById('soundToggle');
  var volumeEl = document.getElementById('volume');
  var volumeOut = document.getElementById('volumeOut');
  var notifyEl = document.getElementById('notifyToggle');
  var previewBtn = document.getElementById('previewSound');
  var stageEl = document.getElementById('timerStage');
  var presetsEl = document.getElementById('presets');

  var totalMs = 5 * 60 * 1000;
  var remainingMs = totalMs;
  var endAt = 0;
  var phase = 'idle';
  var soundOn = true;
  var volume = 0.4;
  var notifyOn = false;
  var chimePlayed = false;
  var pendingChime = false;
  var endedAway = false;
  var audioCtx = null;
  var alarmTimer = 0;

  function clampInt(value, min, max) {
    var n = parseInt(value, 10);
    if (!isFinite(n)) return min;
    if (n < min) return min;
    if (n > max) return max;
    return n;
  }

  function pad(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function readInputs() {
    var h = clampInt(hoursEl.value, 0, 99);
    var m = clampInt(minutesEl.value, 0, 59);
    var s = clampInt(secondsEl.value, 0, 59);
    hoursEl.value = String(h);
    minutesEl.value = String(m);
    secondsEl.value = String(s);
    return ((h * 60 + m) * 60 + s) * 1000;
  }

  function formatClock(ms) {
    var whole = ms <= 0 ? 0 : Math.ceil(ms / 1000);
    var h = Math.floor(whole / 3600);
    var m = Math.floor((whole % 3600) / 60);
    var s = whole % 60;
    return pad(h) + ':' + pad(m) + ':' + pad(s);
  }

  function currentRemaining() {
    if (phase === 'running') return Math.max(0, endAt - Date.now());
    return remainingMs;
  }

  function saveSettings() {
    var payload = {
      hours: clampInt(hoursEl.value, 0, 99),
      minutes: clampInt(minutesEl.value, 0, 59),
      seconds: clampInt(secondsEl.value, 0, 59),
      sound: soundOn,
      volume: volume,
      notify: notifyOn,
      phase: phase,
      totalMs: totalMs,
      remainingMs: phase === 'running' ? currentRemaining() : remainingMs,
      endAt: phase === 'running' ? endAt : 0
    };
    try { localStorage.setItem(KEY, JSON.stringify(payload)); } catch (err) { /* private mode */ }
  }

  function loadSettings() {
    var raw;
    try { raw = localStorage.getItem(KEY); } catch (err) { return; }
    if (!raw) return;
    var data;
    try { data = JSON.parse(raw); } catch (err) { return; }
    if (!data || typeof data !== 'object') return;

    soundOn = data.sound !== false;
    volume = typeof data.volume === 'number' ? Math.min(1, Math.max(0, data.volume)) : 0.4;
    notifyOn = data.notify === true;
    hoursEl.value = String(clampInt(data.hours, 0, 99));
    minutesEl.value = String(clampInt(data.minutes, 0, 59));
    secondsEl.value = String(clampInt(data.seconds, 0, 59));
    totalMs = readInputs();
    remainingMs = totalMs;

    if (data.phase === 'running' && typeof data.endAt === 'number' && data.endAt > 0) {
      if (typeof data.totalMs === 'number' && data.totalMs > 0) totalMs = data.totalMs;
      if (data.endAt > Date.now()) {
        phase = 'running';
        endAt = data.endAt;
        remainingMs = endAt - Date.now();
      } else {
        phase = 'done';
        remainingMs = 0;
        endedAway = true;
      }
    } else if (data.phase === 'paused' && typeof data.remainingMs === 'number') {
      phase = 'paused';
      remainingMs = Math.max(0, data.remainingMs);
      if (typeof data.totalMs === 'number' && data.totalMs > 0) totalMs = data.totalMs;
    }
  }

  function setEditingLocked(locked) {
    hoursEl.disabled = locked;
    minutesEl.disabled = locked;
    secondsEl.disabled = locked;
    var presetButtons = presetsEl.querySelectorAll('button');
    for (var i = 0; i < presetButtons.length; i++) presetButtons[i].disabled = locked;
  }

  function render() {
    var remain = currentRemaining();
    if (phase === 'running' && remain <= 0) {
      finish();
      return;
    }
    var shown = phase === 'done' ? 0 : remain;
    var text = formatClock(shown);
    displayEl.textContent = text;
    var progress = totalMs > 0 ? Math.max(0, Math.min(1, shown / totalMs)) : 0;
    ringEl.style.strokeDasharray = String(RING_LENGTH);
    ringEl.style.strokeDashoffset = String(RING_LENGTH * (1 - progress));
    barEl.style.width = (progress * 100) + '%';
    var percent = Math.round(progress * 100);
    barTrackEl.setAttribute('aria-valuenow', String(percent));
    barTrackEl.setAttribute('aria-valuetext', text);
    stageEl.dataset.phase = phase;
    stageEl.dataset.chime = chimePlayed ? 'played' : (pendingChime ? 'pending' : 'idle');

    var status = '준비';
    if (phase === 'running') status = '진행 중';
    else if (phase === 'paused') status = '일시정지';
    else if (phase === 'done') {
      if (endedAway) status = '종료 · 페이지를 닫은 동안 시간이 끝났습니다';
      else if (!soundOn || volume <= 0.001) status = '종료 · 알림음이 꺼져 있습니다';
      else if (chimePlayed) status = '종료 · 띵동 알림음을 재생했습니다';
      else if (pendingChime) status = '종료 · 알림음을 준비하고 있습니다';
      else status = '종료';
    } else if (totalMs <= 0) status = '시간을 입력하세요';
    statusEl.textContent = status;

    if (phase === 'running' || phase === 'paused') document.title = text + ' · 타이머 | 생활도구';
    else if (phase === 'done') document.title = '종료 · 타이머 | 생활도구';
    else document.title = baseTitle;

    if (phase === 'running') {
      startBtn.textContent = '일시정지';
      startBtn.setAttribute('aria-label', '일시정지');
    } else if (phase === 'paused') {
      startBtn.textContent = '계속';
      startBtn.setAttribute('aria-label', '계속');
    } else {
      startBtn.textContent = '시작';
      startBtn.setAttribute('aria-label', '시작');
    }
    setEditingLocked(phase === 'running');
    soundBtn.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
    soundBtn.textContent = soundOn ? '소리 켜짐' : '소리 꺼짐';
    volumeEl.disabled = !soundOn;
    if (document.activeElement !== volumeEl) volumeEl.value = String(Math.round(volume * 100));
    volumeOut.textContent = Math.round(volume * 100) + '%';
    notifyEl.checked = notifyOn;
  }

  function getAudioContext() {
    if (audioCtx) return audioCtx;
    var AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    audioCtx = new AudioCtx();
    return audioCtx;
  }

  function addTone(ctx, destination, freq, start, duration, amount) {
    var sine = ctx.createOscillator();
    var triangle = ctx.createOscillator();
    var sineGain = ctx.createGain();
    var triangleGain = ctx.createGain();
    sine.type = 'sine';
    triangle.type = 'triangle';
    sine.frequency.setValueAtTime(freq, start);
    triangle.frequency.setValueAtTime(freq, start);
    var peak = Math.max(0.0001, amount);
    sineGain.gain.setValueAtTime(0.0001, start);
    sineGain.gain.exponentialRampToValueAtTime(peak, start + 0.03);
    sineGain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    triangleGain.gain.setValueAtTime(0.0001, start);
    triangleGain.gain.exponentialRampToValueAtTime(peak * 0.16, start + 0.045);
    triangleGain.gain.exponentialRampToValueAtTime(0.0001, start + duration * 0.72);
    sine.connect(sineGain).connect(destination);
    triangle.connect(triangleGain).connect(destination);
    sine.start(start);
    triangle.start(start);
    sine.stop(start + duration + 0.03);
    triangle.stop(start + duration + 0.03);
  }

  // Soft doorbell: high note, then lower note, played twice (띵동 띵동).
  function scheduleChime(ctx) {
    var now = ctx.currentTime + 0.02;
    var filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2100, now);
    filter.Q.setValueAtTime(0.5, now);
    var master = ctx.createGain();
    master.gain.setValueAtTime(Math.max(0.0001, Math.min(1, volume)) * 0.2, now);
    master.connect(filter);
    filter.connect(ctx.destination);
    var high = 830;
    var low = 622;
    var pairs = [0, 0.9];
    for (var i = 0; i < pairs.length; i++) {
      addTone(ctx, master, high, now + pairs[i], 0.4, 1);
      addTone(ctx, master, low, now + pairs[i] + 0.32, 0.58, 0.9);
    }
  }

  function playChime() {
    if (!soundOn || volume <= 0.001) {
      pendingChime = false;
      chimePlayed = false;
      return;
    }
    var ctx = getAudioContext();
    if (!ctx) return;
    var run = function () {
      if (ctx.state !== 'running') {
        pendingChime = true;
        stageEl.dataset.chime = 'pending';
        return;
      }
      scheduleChime(ctx);
      chimePlayed = true;
      pendingChime = false;
      render();
    };
    if (ctx.state === 'suspended') {
      pendingChime = true;
      ctx.resume().then(run).catch(function () { pendingChime = true; });
      return;
    }
    run();
  }

  function notifyDone() {
    if (!notifyOn || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    try {
      var notice = new Notification('타이머가 종료되었습니다', {
        body: '설정한 시간이 다 되었습니다.',
        silent: soundOn,
        tag: 'lifetool-timer'
      });
      setTimeout(function () { notice.close(); }, 8000);
    } catch (err) { /* notification blocked */ }
  }

  function finish() {
    if (phase === 'done') return;
    phase = 'done';
    remainingMs = 0;
    endAt = 0;
    clearTimeout(alarmTimer);
    if (!endedAway) playChime();
    notifyDone();
    saveSettings();
    render();
  }

  function armAlarm() {
    clearTimeout(alarmTimer);
    if (phase !== 'running') return;
    var delay = endAt - Date.now();
    if (delay <= 0) {
      finish();
      return;
    }
    alarmTimer = setTimeout(function () {
      if (phase !== 'running') return;
      if (Date.now() >= endAt) finish();
      else armAlarm();
    }, Math.min(delay, 2147483647));
  }

  function warmAudio() {
    var ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(function () {});
  }

  function startOrPause() {
    endedAway = false;
    if (phase === 'running') {
      remainingMs = Math.max(0, endAt - Date.now());
      phase = 'paused';
      endAt = 0;
      clearTimeout(alarmTimer);
      saveSettings();
      render();
      return;
    }
    if (phase === 'paused') {
      if (remainingMs <= 0) {
        finish();
        return;
      }
      endAt = Date.now() + remainingMs;
      phase = 'running';
      chimePlayed = false;
      warmAudio();
      armAlarm();
      saveSettings();
      render();
      return;
    }
    var ms = readInputs();
    totalMs = ms;
    if (ms <= 0) {
      phase = 'idle';
      remainingMs = 0;
      render();
      return;
    }
    remainingMs = ms;
    endAt = Date.now() + ms;
    phase = 'running';
    chimePlayed = false;
    pendingChime = false;
    warmAudio();
    armAlarm();
    saveSettings();
    render();
  }

  function resetTimer() {
    clearTimeout(alarmTimer);
    endedAway = false;
    chimePlayed = false;
    pendingChime = false;
    var ms = readInputs();
    totalMs = ms;
    remainingMs = ms;
    endAt = 0;
    phase = 'idle';
    saveSettings();
    render();
  }

  function applyPreset(minutes) {
    if (phase === 'running') return;
    clearTimeout(alarmTimer);
    hoursEl.value = '0';
    minutesEl.value = String(minutes);
    secondsEl.value = '0';
    totalMs = minutes * 60 * 1000;
    remainingMs = totalMs;
    endAt = 0;
    phase = 'idle';
    endedAway = false;
    chimePlayed = false;
    saveSettings();
    render();
  }

  hoursEl.value = '0';
  minutesEl.value = '5';
  secondsEl.value = '0';
  loadSettings();
  ringEl.style.strokeDasharray = String(RING_LENGTH);
  if (phase === 'running') armAlarm();
  render();

  startBtn.addEventListener('click', startOrPause);
  resetBtn.addEventListener('click', resetTimer);
  presetsEl.addEventListener('click', function (event) {
    var button = event.target.closest('button[data-min]');
    if (!button || button.disabled) return;
    applyPreset(parseInt(button.getAttribute('data-min'), 10));
  });

  function onDurationEdited() {
    if (phase === 'running') return;
    clearTimeout(alarmTimer);
    var ms = readInputs();
    totalMs = ms;
    remainingMs = ms;
    endAt = 0;
    phase = 'idle';
    endedAway = false;
    chimePlayed = false;
    saveSettings();
    render();
  }
  hoursEl.addEventListener('change', onDurationEdited);
  minutesEl.addEventListener('change', onDurationEdited);
  secondsEl.addEventListener('change', onDurationEdited);

  soundBtn.addEventListener('click', function () {
    soundOn = !soundOn;
    saveSettings();
    render();
  });
  volumeEl.addEventListener('input', function () {
    volume = Math.min(1, Math.max(0, Number(volumeEl.value) / 100));
    volumeOut.textContent = Math.round(volume * 100) + '%';
    saveSettings();
  });
  previewBtn.addEventListener('click', function () {
    if (!soundOn || volume <= 0.001) {
      statusEl.textContent = '소리를 켜면 띵동 알림음을 미리 들을 수 있습니다';
      return;
    }
    var ctx = getAudioContext();
    if (!ctx) {
      statusEl.textContent = '이 브라우저는 알림음 재생을 지원하지 않습니다';
      return;
    }
    var go = function () {
      if (ctx.state === 'running') scheduleChime(ctx);
    };
    if (ctx.state === 'suspended') ctx.resume().then(go).catch(function () {});
    else go();
  });
  notifyEl.addEventListener('change', function () {
    notifyOn = notifyEl.checked;
    if (notifyOn && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      Notification.requestPermission().then(function (result) {
        if (result !== 'granted') {
          notifyOn = false;
          notifyEl.checked = false;
          statusEl.textContent = '브라우저가 알림을 허용하지 않았습니다. 주소창의 권한을 확인해 주세요.';
        }
        saveSettings();
      }).catch(function () {
        notifyOn = false;
        notifyEl.checked = false;
        saveSettings();
      });
    }
    saveSettings();
  });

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

  document.addEventListener('visibilitychange', function () {
    if (phase === 'running') {
      saveSettings();
      if (Date.now() >= endAt) finish();
    }
    if (document.visibilityState === 'visible' && pendingChime) playChime();
    render();
  });
  document.addEventListener('pointerdown', function () {
    if (pendingChime) playChime();
  });

  document.addEventListener('keydown', function (event) {
    var tag = event.target && event.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (event.target && event.target.isContentEditable)) return;
    if (event.code === 'Space') {
      event.preventDefault();
      startOrPause();
    } else if ((event.key === 'r' || event.key === 'R') && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      resetTimer();
    }
  });

  window.addEventListener('pagehide', saveSettings);

  function tick() {
    render();
    setTimeout(tick, document.hidden ? 250 : 100);
  }
  tick();
})();
