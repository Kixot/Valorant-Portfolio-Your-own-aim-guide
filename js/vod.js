(() => {
  'use strict';
  const core = window.KixotVodCore, ink = window.KixotVodDraw, minimap = window.KixotMinimap;
  const $ = id => document.getElementById(id);
  const prefix = 'kixot_vod_v1:', activeKey = 'kixot_vod_active_v1', prefsKey = 'kixot_vod_prefs_v1';
  const confirmAction = text => window.KixotCursor ? window.KixotCursor.withNativeCursor(() => window.confirm(text)) : window.confirm(text);
  const reviews = new Map(), files = new Map(), damaged = new Set();
  const studio = $('studio'), local = $('localPlayer'), seekBar = $('seekBar');
  let current = null, token = 0, objectUrl = null, loaded = false, localDuration = 0;
  let analysisTask = null, foundSoFar = null, tool = 'pointer', panel = null, playAfterTag = false, frameLength = 1 / 30, statusTimer = 0;
  let menu = null, mouseAt = null, swallow = false, quiet = false, pinFrom = null, pinKept = new Set(), pinned = null, justTagged = null, held = null, dragged = false;
  let past = [], future = [], editing = false;
  let boardFor = null, scopeAll = false; const only = new Set();
  const analysisTried = new Set();
  const each = (selector, action) => document.querySelectorAll(selector).forEach(action);
  const message = text => {
    each('[data-vod-status]', node => { node.textContent = text; node.classList.remove('is-old'); });
    clearTimeout(statusTimer); statusTimer = setTimeout(() => $('vodStatus').classList.add('is-old'), 5000);
  };
  const warning = text => { each('[data-vod-storage]', node => { node.textContent = text; }); if (current) message(text); };
  const element = (tag, text, className) => { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; if (className) node.className = className; return node; };
  const icon = name => { const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), use = document.createElementNS('http://www.w3.org/2000/svg', 'use'); svg.setAttribute('class', 'ico'); svg.setAttribute('aria-hidden', 'true'); use.setAttribute('href', '#i-' + name); svg.appendChild(use); return svg; };
  const button = (text, action, className = 'panel-btn') => { const node = element('button', text, className); node.type = 'button'; node.addEventListener('click', action); return node; };
  const iconButton = (name, label, action) => { const node = button(undefined, action, ''); node.title = label; node.setAttribute('aria-label', label); node.appendChild(icon(name)); return node; };
  const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  const name = review => review.source.type === 'youtube' ? 'YouTube ' + review.source.videoId : review.source.name;
  const analytics = (event, params = {}) => window.KixotAnalytics?.track(event, { video_source: current?.source.type, ...params });
  const typing = node => !!node?.closest?.('input:not([type="range"]):not([type="radio"]), textarea, select, [contenteditable="true"]');

  const prefs = { color: 0, size: 2, volume: 60, muted: false, keys: true, map: 'ascent', kit: 'omen', side: 'attack', planted: false, board: true, share: 32 };
  try {
    const saved = JSON.parse(localStorage.getItem(prefsKey) || 'null');
    if (Number.isInteger(saved?.color) && core.COLORS[saved.color]) prefs.color = saved.color;
    if ([1, 2, 3].includes(saved?.size)) prefs.size = saved.size;
    if (Number.isFinite(saved?.volume)) prefs.volume = Math.min(100, Math.max(0, Math.round(saved.volume)));
    prefs.muted = saved?.muted === true; prefs.keys = saved?.keys !== false;
    if (core.MAPS.some(map => map.id === saved?.map)) prefs.map = saved.map; if (typeof saved?.kit === 'string' && Object.hasOwn(core.KITS, saved.kit)) prefs.kit = saved.kit; if (saved?.side === 'defend') prefs.side = 'defend'; prefs.planted = saved?.planted === true; prefs.board = saved?.board !== false; if (Number.isFinite(saved?.share)) prefs.share = Math.min(70, Math.max(20, saved.share));
  } catch { /* Keep the defaults when storage is unavailable or damaged. */ }
  const savePrefs = () => { try { localStorage.setItem(prefsKey, JSON.stringify(prefs)); } catch { /* this visit only */ } };

  try {
    for (let index = 0; index < localStorage.length; index++) {
      const storageKey = localStorage.key(index);
      if (!storageKey?.startsWith(prefix)) continue;
      try {
        const review = core.validateReview(JSON.parse(localStorage.getItem(storageKey)));
        if (storageKey !== prefix + review.key) throw new Error();
        reviews.set(review.key, review);
      } catch { damaged.add(storageKey.slice(prefix.length)); warning('An unreadable save was preserved. Export new work before leaving.'); }
    }
  } catch { warning('Browser storage is unavailable. Reviews stay in this visit. Export before leaving.'); }
  const persist = review => {
    reviews.set(review.key, review);
    try {
      if (damaged.has(review.key)) throw new Error();
      localStorage.setItem(prefix + review.key, JSON.stringify(review));
      return true;
    } catch { warning('This review is kept in this visit. Export before leaving; browser storage could not save it.'); return false; }
  };
  const save = () => { current.updated = new Date().toISOString(); const kept = persist(current); render(); return kept; };
  const newReview = source => ({ version: 1, key: core.key(source), source, updated: new Date().toISOString(), nextRound: 1, rounds: [], mistakes: [], detectedRounds: [], drawings: [] });

  /* ---------- player ---------- */
  const adapter = {
    duration() { return current?.source.type === 'file' ? (Number.isFinite(local.duration) ? local.duration : localDuration) : 0; },
    currentTime() { return loaded && current ? core.time(local.currentTime) : null; },
    seek(value) {
      if (!loaded || core.time(value) === null) { message('Choose the matching video first.'); return false; }
      const duration = adapter.duration();
      if (duration > 0 && value > duration) { message('That timestamp is outside this video.'); return false; }
      jumped(); local.currentTime = value; sync(); return true;
    },
    pause() { try { local.pause(); } catch {} }
  };
  const layer = ink.create({
    canvas: $('inkCanvas'), holder: $('screen'), uid,
    items: () => current?.drawings || [], time: () => adapter.currentTime(), playing: () => loaded && !local.paused,
    shown: group => { $('inkRemove').hidden = !group || !local.paused; },
    begin() { if (!loaded) return false; if (current.drawings.length >= 2000) { message('Drawing limit reached. Clear some first.'); return false; } adapter.pause(); return true; },
    change: (next, time) => changeDrawings(next, time)
  });
  const jumped = () => { layer.jumped(); pinFrom = justTagged = null; pinKept.clear(); };
  // Drawings, mistakes and boards share one undo list. All are replaced, never changed in place.
  const snapshot = time => ({ drawings: current.drawings, mistakes: current.mistakes, boards: current.boards, time });
  const remember = time => { past.push(snapshot(time)); if (past.length > 100) past.shift(); future = []; };
  const changeDrawings = (next, time) => {
    remember(time); current.drawings = next; if (save()) message('Drawing saved at ' + core.stamp(time ?? local.currentTime) + '.'); layer.refresh(true);
  };
  const travel = (from, to) => {
    const step = from.pop(); if (!step || !current) return;
    to.push(snapshot(step.time)); current.drawings = step.drawings; current.mistakes = step.mistakes; current.boards = step.boards;
    // Show the frame that changed, so an undo is never invisible.
    if (loaded && step.time !== undefined && Math.abs(local.currentTime - step.time) > .02) { adapter.pause(); adapter.seek(step.time); }
    save(); layer.refresh(true);
  };
  const togglePlay = () => {
    if (!loaded) return;
    if (local.paused) local.play()?.catch(() => message('Click the video to play.')); else local.pause();
  };
  const skip = amount => { if (loaded) adapter.seek(Math.min(adapter.duration(), Math.max(0, local.currentTime + amount))); };
  const stepFrame = direction => { if (!loaded) return; adapter.pause(); skip(direction * frameLength); };
  const removeShown = () => { const group = layer.visible(); if (!group) { message('Nothing is drawn on this frame.'); return; } changeDrawings(current.drawings.filter(item => !group.items.includes(item)), group.time); message('Drawing removed. Undo brings it back.'); };
  // While a scan runs, the rounds found so far are shown but not saved yet.
  const sortedRounds = () => [...(foundSoFar || current?.detectedRounds || [])].sort((a, b) => a.start - b.start);
  const jumpRound = direction => {
    const time = adapter.currentTime(), list = sortedRounds(); if (time === null || !list.length) return;
    const target = direction > 0 ? list.find(item => item.start > time + .25) : list.filter(item => item.start < time - 1.5).at(-1);
    if (target) adapter.seek(target.start);
  };
  const fit = () => {
    const { clientWidth: width, clientHeight: height } = $('stage'), scale = devicePixelRatio || 1, screen = $('screen').style;
    const ratio = local.videoWidth && local.videoHeight ? local.videoWidth / local.videoHeight : 16 / 9, fitted = Math.max(1, Math.min(width, height * ratio));
    // Whole screen pixels only: a video that sits half a pixel off is drawn blurred.
    const whole = value => Math.floor(value * scale + .01) / scale, w = whole(fitted), h = whole(fitted / ratio);
    screen.width = w + 'px'; screen.height = h + 'px'; screen.left = whole((width - w) / 2) + 'px'; screen.top = whole((height - h) / 2) + 'px';
    layer.refresh(true); renderMarks(); placeMenu();
  };
  /* ---------- the live board ---------- */
  // The match on the map beside the video, moving with it. A silent copy of the video is read ahead of the one on screen.
  let liveOn = false, liveBroken = false;
  const tracker = window.KixotVodTrack.create({ changed: () => { renderFollowed(); if (liveOn) drawLive(); }, failed: () => { liveBroken = true; if (liveOn) { setLive(false); message('This browser stopped the live board.'); } } });
  const liveMap = window.KixotVodLiveMap.create({ jump: time => { jumped(); adapter.seek(time); } });
  const renderFollowed = () => { const long = adapter.duration() || 1; $('trackLive').replaceChildren(...(liveOn ? tracker.ranges() : []).map(([from, to]) => { const node = element('i'); node.style.left = from / long * 100 + '%'; node.style.width = (Math.min(to, long) - from) / long * 100 + '%'; return node; })); };
  const drawLive = () => {
    const time = local.currentTime, story = tracker.story, known = tracker.known(time), there = story && known && time > story.from - 1.5 && time < story.to + 1.5; tracker.look(time); liveMap.stale(!there);
    if (there) { liveMap.draw(story, time); liveMap.say(''); } else liveMap.say(!tracker.map ? 'Looking for the minimap' : known && !tracker.pending ? 'No minimap here' : 'Catching up');
    studio.classList.toggle('is-reading', tracker.on && tracker.share() < 1); besideVideo(there);
  };
  // Paused, the live board is the board itself, with everyone where they are right then. Playing brings it back to life.
  const upright = matchMedia('(max-width: 700px), (max-width: 1000px) and (orientation: portrait)');
  const savedAt = time => { const mistake = current.mistakes.find(item => Math.abs(item.time - time) <= NEAR) || null, moment = (current.boards || []).find(item => Math.abs(item.time - time) <= NEAR) || null; return mistake && (mistake.board || !moment) ? { mistake } : moment ? { moment } : {}; };
  let rested = '';
  const besideVideo = there => {
    if (board.isOpen && !board.beside) return; const time = local.currentTime; if (local.paused && local.seeking) return;
    if (!current || !loaded || !liveOn || !local.paused || !there || upright.matches || tool === 'tag') { if (board.beside) board.close(); return; }
    const { mistake, moment } = savedAt(time), item = mistake || moment, same = board.beside && Math.abs(boardFor.time - (item ? item.time : time)) < .001 && (!item || item.id === boardFor.id) && (item?.board || null) === boardFor.board, key = time + '/' + tracker.version; if (same && (key === rested || boardFor.board)) return;
    rested = key; const state = window.KixotVodLive.at(tracker.story, time), seed = { map: state.map, tokens: window.KixotVodLive.tokens(state) }; if (same) { board.refill(seed); return; }
    if (board.beside) board.close(); const visit = visitOf(mistake, moment, time); $('live').classList.add('is-editing'); board.open({ ...visit, seed, side: true }); $('liveTitle').textContent = 'Edit board';
  };
  const setLive = (next, keep = true) => {
    if (next && (!loaded || !objectUrl)) return; if (next && (liveBroken || !window.KixotVodTrack.able())) { message('This browser cannot run the live board. The board still works.'); return; }
    liveOn = next; studio.classList.toggle('has-live', next); $('liveNow').setAttribute('aria-pressed', String(next)); if (keep) { prefs.board = next; savePrefs(); }
    if (next) { if (!tracker.ready) tracker.load(objectUrl, adapter.duration()); tracker.start(local.currentTime); } else { tracker.stop(); studio.classList.remove('is-reading'); } if (!next && board.beside) board.close(); fit(); renderFollowed(); if (next) { liveMap.lay(); drawLive(); }
  };
  // The bar between the video and the board shares the width between them.
  const WIDE = 32, sizeLive = share => { prefs.share = Math.min(70, Math.max(20, share)); studio.style.setProperty('--share', prefs.share.toFixed(1)); $('liveGrip').setAttribute('aria-valuenow', Math.round(prefs.share)); $('liveSize').setAttribute('aria-pressed', String(prefs.share > 50)); };
  const grip = $('liveGrip'); let pulled = null, pull = 0;
  grip.addEventListener('pointerdown', event => { if (event.button) return; event.preventDefault(); grip.focus({ preventScroll: true }); const rect = $('live').getBoundingClientRect(); pulled = { id: event.pointerId, off: event.clientX - rect.left, right: rect.right }; studio.classList.add('is-sizing'); });
  window.addEventListener('pointermove', event => { if (pulled?.id !== event.pointerId) return; const share = (pulled.right - event.clientX + pulled.off) / studio.clientWidth * 100; cancelAnimationFrame(pull); pull = requestAnimationFrame(() => sizeLive(share)); });
  ['pointerup', 'pointercancel', 'blur'].forEach(type => window.addEventListener(type, () => { if (!pulled) return; pulled = null; studio.classList.remove('is-sizing'); savePrefs(); }));
  grip.addEventListener('dblclick', () => { sizeLive(WIDE); savePrefs(); });
  grip.addEventListener('keydown', event => { const step = { ArrowLeft: 2, ArrowRight: -2 }[event.key]; if (!step) return; event.preventDefault(); sizeLive(prefs.share + step); savePrefs(); });

  let shownRound = null, tickFrame = 0;
  const sync = () => {
    const time = loaded ? local.currentTime : 0, duration = adapter.duration() || 0;
    seekBar.max = duration || 1; seekBar.value = time; seekBar.style.setProperty('--fill', (duration ? time / duration * 100 : 0) + '%');
    seekBar.setAttribute('aria-valuetext', core.stamp(time) + ' of ' + core.stamp(duration));
    const now = core.stamp(time); if ($('timeNow').textContent !== now) $('timeNow').textContent = now;
    layer.refresh(); renderPins(); if (liveOn) drawLive();
    const round = loaded ? sortedRounds().filter(item => item.start <= time + .05).at(-1) : null, id = round && time <= round.end + 40 ? round.id : null;
    if (id !== shownRound) {
      shownRound = id; $('roundNow').textContent = id ? nameRound(round) : '';
      each('#studio [data-round]', node => node.classList.toggle('is-now', node.dataset.round === id));
      if (id && !local.paused) document.querySelector('#detectedRoundList .is-now')?.scrollIntoView({ block: 'nearest' });
    }
  };
  const tick = () => { cancelAnimationFrame(tickFrame); sync(); if (!local.paused) tickFrame = requestAnimationFrame(tick); };
  // The smallest gap between two shown frames is the length of one frame.
  const measure = () => {
    if (!local.requestVideoFrameCallback) return;
    let last = null; const expected = token;
    const next = (_, info) => {
      if (expected !== token) return;
      const gap = last === null ? 0 : info.mediaTime - last; last = info.mediaTime;
      if (gap > .003 && gap < frameLength) frameLength = gap;
      if (!local.paused) local.requestVideoFrameCallback(next);
    };
    local.requestVideoFrameCallback(next);
  };
  const setIcon = (id, iconName, label) => { $(id).replaceChildren(icon(iconName)); $(id).setAttribute('aria-label', label); };
  const syncPlay = () => { setIcon('playToggle', local.paused ? 'play' : 'pause', local.paused ? 'Play' : 'Pause'); tick(); };
  local.addEventListener('play', () => { const saved = justTagged; playAfterTag = false; jumped(); justTagged = saved; syncPlay(); measure(); });
  local.addEventListener('pause', syncPlay);
  ['timeupdate', 'seeked', 'loadeddata'].forEach(event => local.addEventListener(event, () => { if (local.paused) sync(); }));
  local.addEventListener('loadedmetadata', fit);
  local.addEventListener('click', event => {
    quiet = swallow || tool === 'tag';
    if (swallow) swallow = false; else if (tool === 'tag') openMenu({ spot: spotAt(event) }); else togglePlay();
  });
  const applySound = () => {
    local.volume = prefs.volume / 100; local.muted = prefs.muted; const silent = prefs.muted || prefs.volume === 0;
    setIcon('muteToggle', silent ? 'mute' : 'sound', silent ? 'Unmute' : 'Mute'); $('volume').value = silent ? 0 : prefs.volume; $('volume').style.setProperty('--fill', $('volume').value + '%');
  };
  const toggleMute = () => { const silent = prefs.muted || prefs.volume === 0; prefs.muted = !silent; if (silent && !prefs.volume) prefs.volume = 60; applySound(); savePrefs(); };
  const toggleFull = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => message('This browser blocked fullscreen.')); };
  // In fullscreen the video has the whole screen. The tools lie over it and leave
  // after a moment, or while drawing until the pointer goes back to an edge.
  let full = false, awayTimer = 0, panelBefore = null, lastSpot = '';
  const rest = () => {
    if (!full) return;
    if (panel || studio.querySelector('.studio__top:hover, .studio__ink:hover, .studio__rail:hover, .studio__bar:hover')) { wake(); return; }
    studio.classList.add('is-away');
  };
  const wake = (stay = 2000) => { studio.classList.remove('is-away'); clearTimeout(awayTimer); if (full) awayTimer = setTimeout(rest, stay); };
  document.addEventListener('fullscreenchange', () => {
    const next = !!document.fullscreenElement && !studio.hidden; if (next === full) return;
    full = next; studio.classList.toggle('is-full', full);
    if (full) { panelBefore = panel; setPanel(null); } else if (!panel && !studio.hidden) setPanel(panelBefore);
    fit(); wake();
  });
  studio.addEventListener('pointermove', event => {
    const spot = event.clientX + ',' + event.clientY; if (!full || spot === lastSpot) return; lastSpot = spot;
    const edge = event.clientX < 100 || event.clientY < 70 || event.clientY > innerHeight - 120;
    if (tool === 'pointer' ? true : edge && !event.buttons) wake();
  });
  studio.addEventListener('pointerdown', event => { if (!full) return; if (event.target === $('inkCanvas')) { clearTimeout(awayTimer); rest(); } else wake(); });
  local.addEventListener('dblclick', () => { if (!quiet) toggleFull(); });

  /* ---------- toolbar and panel ---------- */
  const setTool = next => {
    if (tool === 'tag' && next !== 'tag' && !menu) { if (next === 'pointer') carryOn(); else playAfterTag = false; }
    tool = next; const inking = next !== 'pointer' && next !== 'tag'; layer.setTool(inking ? next : 'pointer');
    $('tagMistake').setAttribute('aria-pressed', String(next === 'tag')); $('tagHint').hidden = next !== 'tag'; studio.classList.toggle('is-tagging', next === 'tag');
    each('[data-tool]', node => node.setAttribute('aria-pressed', String(node.dataset.tool === next)));
    $('inkBar').hidden = !inking; studio.classList.toggle('is-inking', inking);
  };
  const setPanel = next => {
    panel = next;
    each('[data-panel]', node => node.setAttribute('aria-expanded', String(node.dataset.panel === next)));
    each('#studioPanel > .panel', node => { node.hidden = node.id !== 'panel-' + next; node.scrollTop = 0; });
    $('studioPanel').hidden = !next; studio.classList.toggle('has-panel', !!next); fit();
  };
  const syncInk = () => {
    layer.setStyle(prefs); $('inkSizes').style.setProperty('--ink', core.COLORS[prefs.color]);
    [...$('inkColors').children].forEach((node, index) => node.setAttribute('aria-pressed', String(index === prefs.color)));
    [...$('inkSizes').children].forEach((node, index) => node.setAttribute('aria-pressed', String(index + 1 === prefs.size)));
  };
  const inkButtons = (colors, sizes, changed) => {
    const add = (host, label, pick) => { const node = button(undefined, () => { pick(); changed(); }, 'ink-btn'), dot = element('i'); node.title = label; node.setAttribute('aria-label', label); node.appendChild(dot); host.appendChild(node); return dot; };
    ['White', 'Red', 'Yellow', 'Green', 'Blue'].forEach((label, index) => add(colors, label, () => { prefs.color = index; }).style.setProperty('--ink', core.COLORS[index]));
    ['Thin', 'Medium', 'Thick'].forEach((label, index) => { add(sizes, label, () => { prefs.size = index + 1; }).style.height = 2 + index * 2.5 + 'px'; });
  };
  inkButtons($('inkColors'), $('inkSizes'), () => { syncInk(); savePrefs(); });

  const outside = [...document.querySelectorAll('body > header, body > main, body > footer')];
  const openStudio = () => {
    if (!studio.hidden) return;
    studio.hidden = false; document.documentElement.classList.add('vod-open'); outside.forEach(node => { node.inert = true; });
    setTool('pointer'); setPanel(innerHeight < 480 && innerWidth > 700 ? null : 'rounds'); studio.focus({ preventScroll: true });
  };
  const closeStudio = () => {
    token++; cleanPlayer(); current = null;
    try { sessionStorage.removeItem(activeKey); } catch {}
    if (document.fullscreenElement) document.exitFullscreen();
    studio.hidden = true; document.documentElement.classList.remove('vod-open'); outside.forEach(node => { node.inert = false; });
    render(); message(''); $('localFile').focus({ preventScroll: true });
  };
  const syncControls = () => {
    ['tagMistake', 'boardNow', 'liveNow', 'playToggle', 'back5', 'next5', 'frameBack', 'frameNext', 'seekBar', 'saveFrame', 'inkSave'].forEach(id => { $(id).disabled = !loaded; });
    each('[data-tool]:not([data-tool="pointer"])', node => { node.disabled = !loaded; });
    const rounds = !!sortedRounds().length; $('prevRound').disabled = $('nextRound').disabled = !loaded || !rounds;
    $('inkUndo').disabled = !past.length; $('inkRedo').disabled = !future.length;
    $('cancelRoundAnalysis').hidden = !analysisTask; $('scanAgain').hidden = !loaded || !!analysisTask; $('scanBar').hidden = !analysisTask;
    $('hudOptions').hidden = !loaded; $('activeVideo').textContent = current ? name(current) : ''; $('activeVideo').title = $('activeVideo').textContent;
    $('timeAll').textContent = core.stamp(adapter.duration() || 0);
  };
  const empty = (text, choose) => { $('playerEmpty').hidden = false; $('emptyText').textContent = text; $('emptyChoose').hidden = !choose; };
  const success = expected => {
    if (expected !== token || loaded || !current) return;
    loaded = true; $('playerEmpty').hidden = true; local.hidden = false; local.playbackRate = Number($('speed').value);
    persist(current); render(); fit(); sync(); message('Video ready.'); analytics('video_loaded');  if (prefs.board) setLive(true, false); else if (!liveBroken) setTimeout(() => { if (expected === token && loaded) tracker.warm(); }, 1500);
    startAnalysis(true);
  };
  const cleanPlayer = () => {
    stopAnalysis(true); setLive(false, false); tracker.drop(); liveMap.wipe();
    loaded = false; adapter.pause(); layer.reset(); past = []; future = []; frameLength = 1 / 30; shownRound = null; playAfterTag = false; editing = false; closeMenu(); pinFrom = justTagged = null; pinKept.clear();
    localDuration = 0; local.onloadedmetadata = null; local.onloadeddata = null; local.onseeked = null; local.onerror = null;
    local.removeAttribute('src'); local.load(); local.hidden = true; $('roundNow').textContent = '';
    if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
    $('manualShare').hidden = true; $('hudOptions').open = false; $('hudPreview').hidden = true; $('roundAnalysisStatus').textContent = ''; $('scanBar').firstElementChild.style.width = '0';
  };
  const select = async (source, file) => {
    if (!reviews.has(core.key(source)) && reviews.size >= 200) { message('Saved review limit reached. Export and delete a review first.'); return; }
    const expected = ++token, wanted = !studio.hidden && !loaded && current && file && current.key !== core.key(source); cleanPlayer();
    current = reviews.get(core.key(source)) || newReview(source);
    try { sessionStorage.setItem(activeKey, current.key); } catch {}
    persist(current); openStudio(); setTool('pointer'); render(); sync();
    if (source.type !== 'file') { empty('This review came from a YouTube link. Its notes are kept, but only your own recordings can be played now.'); setPanel('tags'); return; }
    window.KixotHudSettings.select(current.key);
    const selected = file || files.get(current.key);
    if (!selected) { empty('Choose ' + source.name + ' again to watch it. Your tags are all here.', true); setPanel('tags'); return; }
    files.set(current.key, selected); empty('Loading your video.');
    const ready = () => {
      if (expected !== token) return;
      if (Number.isFinite(local.duration)) { localDuration = local.duration; success(expected); return; }
      // WebM screen recordings can omit duration metadata. Seek to the end once
      // without playing, then restore the initial frame and retain that duration.
      local.onloadeddata = null; local.onloadedmetadata = null;
      local.onseeked = () => {
        if (expected !== token) return;
        localDuration = Number.isFinite(local.duration) ? local.duration : local.currentTime;
        local.onseeked = () => { local.onseeked = null; success(expected); };
        local.currentTime = 0;
      };
      local.currentTime = 1e10;
    };
    local.onloadeddata = ready;
    local.onloadedmetadata = ready;
    local.onerror = () => { if (expected === token) { loaded = false; stopAnalysis(); syncControls(); local.hidden = true; empty('This file could not play. Try an MP4 or WebM supported by your browser.', true); } };
    try { objectUrl = URL.createObjectURL(selected); local.src = objectUrl; lastMap = ''; crewSeen = []; }
    catch { empty('This browser could not open the file. Choose it again or try another browser.', true); return; }
    message(wanted ? 'That is a different file, so it opened as its own review.' : 'Loading your video.');
  };
  const chooseFile = file => {
    if (!file) return;
    if (!file.type.startsWith('video/') && !/\.(mp4|webm|ogv|mov|m4v)$/i.test(file.name)) { message('Choose a video file.'); return; }
    select({ type: 'file', name: file.name, size: file.size, lastModified: file.lastModified }, file);
  };

  /* ---------- lists ---------- */
  const withinVideo = value => { const duration = adapter.duration(); return !(loaded && duration > 0 && value > duration); };
  const field = (label, control) => { const node = element('label', label); node.appendChild(control); return node; };
  const input = value => { const node = element('input'); node.type = 'text'; node.value = value; node.required = true; return node; };
  const editForm = (host, fields, apply) => {
    const form = element('form', undefined, 'row-edit'), actions = element('div'), submit = element('button', 'Save', 'panel-btn panel-btn--solid'); submit.type = 'submit'; editing = true;
    const close = () => { editing = false; render(); };
    actions.append(submit, button('Cancel', close)); form.append(...fields, actions);
    form.addEventListener('submit', event => { event.preventDefault(); if (apply() === false) return; editing = false; save(); message('Updated.'); });
    form.addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); close(); } });
    host.replaceChildren(form); form.querySelector('input').focus();
  };
  const readTime = control => {
    const value = core.time(control.value);
    if (value === null) { message('Use seconds or mm:ss, up to 24 hours.'); return null; }
    if (!withinVideo(value)) { message('That timestamp is outside this video.'); return null; }
    return value;
  };
  const clock = value => { const whole = core.stamp(value), part = Math.round((value - Math.floor(value)) * 1000); return part && part < 1000 ? whole + '.' + String(part).padStart(3, '0') : whole; };
  const roundOf = time => core.roundAt(current?.detectedRounds, time), nameRound = (round, short) => core.roundName(current.detectedRounds, round, short);
  const tagsBetween = (start, end) => [...current.mistakes, ...current.rounds].filter(item => item.time >= start && item.time < end).length;
  const renderDetectedRounds = () => {
    const host = $('detectedRoundList'), list = sortedRounds(); host.replaceChildren(); shownRound = null;
    if (!list.length) { if (!analysisTask) host.appendChild(element('li', 'No rounds found yet.', 'panel-empty')); return; }
    const maps = new Set(list.map(item => item.map)).size > 1; let map = null;
    list.forEach((item, index) => {
      if (maps && item.map !== map) { map = item.map; const head = element('li', undefined, 'map-name'), count = list.filter(other => other.map === map).length; head.append(element('b', 'Map ' + map), element('span', count + (count === 1 ? ' round' : ' rounds'))); host.appendChild(head); }
      const row = element('li'), line = element('div', undefined, 'row'), tools = element('div', undefined, 'row__tools'); row.dataset.round = item.id;
      const go = button(undefined, () => adapter.seek(item.start), 'row__go'), count = tagsBetween(item.start, list[index + 1]?.start ?? Infinity);
      go.append(element('b', String(item.round)), element('time', core.stamp(item.start)), element('small', count ? count + (count === 1 ? ' tag' : ' tags') : ''));
      go.title = nameRound(item) + ', ' + core.stamp(item.start) + ' to ' + core.stamp(item.end) + '. ' + item.evidence; go.setAttribute('aria-label', 'Jump to ' + nameRound(item).toLowerCase() + ' at ' + core.stamp(item.start));
      if (!foundSoFar) tools.append(iconButton('pen', 'Edit round ' + item.round, () => {
        const start = input(clock(item.start)), end = input(clock(item.end));
        editForm(row, [field('Round ' + item.round + ' starts', start), field('Ends', end)], () => {
          const first = readTime(start), last = first === null ? null : readTime(end); if (last === null) return false;
          if (first >= last) { message('Enter a start before the end.'); return false; }
          item.start = first; item.end = last; item.confirmed = true;
        });
      }), iconButton('trash', 'Delete round ' + item.round, () => { current.detectedRounds.splice(current.detectedRounds.indexOf(item), 1); save(); message('Round deleted.'); }));
      line.append(go, tools); row.appendChild(line); host.appendChild(row);
    });
  };
  // Mistakes and drawings share one list, in the order they happen, with any points saved
  // in older reviews.
  const entries = () => [
    ...current.mistakes.map(item => ({ kind: 'mistake', icon: 'flag', time: item.time, title: item.type, note: item.note, item })),
    ...current.rounds.map(item => ({ kind: 'point', icon: 'point', time: item.time, title: item.label, item })),
    ...ink.groups(current.drawings).map(group => ({ kind: 'drawing', icon: 'pen', time: group.time, title: 'Drawing', items: group.items }))
  ].sort((a, b) => a.time - b.time);
  const jumpTo = time => { adapter.pause(); return adapter.seek(time); };
  const remove = entry => {
    if (entry.kind === 'drawing') { changeDrawings(current.drawings.filter(item => !entry.items.includes(item)), entry.time); message('Drawing deleted. Undo brings it back.'); return; }
    if (entry.kind === 'mistake') { removeTag(entry.item); return; }
    if (entry.kind === 'board') { remember(entry.time); current.boards = current.boards.filter(item => item.id !== entry.item.id); save(); message('Strategy deleted. Undo brings it back.'); return; }
    current.rounds.splice(current.rounds.indexOf(entry.item), 1); save(); message('Deleted.');
  };
  const editTag = (entry, row) => {
    const time = input(clock(entry.time)), { item } = entry;
    if (entry.kind === 'point') {
      const label = input(item.label); label.maxLength = 60;
      editForm(row, [field('Time', time), field('Point', label)], () => { const value = readTime(time); if (value === null || !label.value.trim()) return false; item.time = value; item.label = label.value.trim(); });
      return;
    }
    const own = isOwn(item.type), type = own ? input(item.type) : element('select'), note = element('textarea'); if (own) type.maxLength = 120; else { core.TYPES.forEach(value => type.appendChild(new Option(value, value))); type.value = item.type; } note.value = item.note; note.maxLength = 1000; note.rows = 2;
    editForm(row, [field('Time', time), field('Mistake', type), field('Note', note)], () => { const value = readTime(time); if (value === null || !type.value.trim()) return false; changeTag(item, { time: value, type: flat(type.value), note: note.value }); });
  };
  const ICONS = ['crosshair', 'peek', 'trade', 'rotate', 'utility', 'commit', 'economy', 'info'], iconOf = type => { const index = core.TYPES.indexOf(type); return index < 0 ? 'flag' : 'm-' + ICONS[index]; };
  // The chips narrow the list to the mistakes picked. Nothing picked shows everything.
  const renderFilters = () => {
    const host = $('tagFilters'), counts = core.counts(current.mistakes).filter(([, count]) => count); host.hidden = counts.length < 2; [...only].forEach(type => { if (!counts.some(([name]) => name === type)) only.delete(type); }); if (host.hidden) only.clear();
    const chip = (text, count, on, action) => { const node = button(undefined, () => { action(); renderTags(); }, 'chip'); node.append(element('span', text), element('small', String(count))); node.setAttribute('aria-pressed', String(on)); return node; };
    host.replaceChildren(chip('All', entries().length, !only.size, () => only.clear()), ...counts.map(([type, count]) => chip(type, count, only.has(type), () => { if (!only.delete(type)) only.add(type); })));
  };
  const renderTags = () => {
    renderFilters(); const host = $('tagList'), list = entries().filter(entry => !only.size || (entry.kind === 'mistake' && only.has(entry.title))); host.replaceChildren();
    if (!list.length) { host.appendChild(element('li', matchMedia('(hover: none)').matches ? 'Nothing tagged yet. Tap mistake, then the spot on the video.' : 'Nothing tagged yet. Right-click the video to tag a mistake.', 'panel-empty')); return; }
    list.forEach(entry => {
      const row = element('li'), line = element('div', undefined, 'row'), tools = element('div', undefined, 'row__tools'), what = entry.title + ' at ' + core.stamp(entry.time); row.dataset.kind = entry.kind;
      const go = button(undefined, () => jumpTo(entry.time), 'row__go'), round = roundOf(entry.time), where = element('span', undefined, 'row__where'); if (round) { const pill = element('em', nameRound(round, true)); pill.title = nameRound(round); where.append(pill); } where.append(element('time', core.stamp(entry.time)));
      go.append(icon(entry.kind === 'mistake' ? iconOf(entry.title) : entry.icon), element('b', entry.title), where); go.setAttribute('aria-label', 'Jump to ' + what + (round ? ', ' + nameRound(round).toLowerCase() : ''));
      if (entry.kind === 'mistake') { const node = iconButton('board', (entry.item.board ? 'Open the board for ' : 'Make a board for ') + what, () => openBoard({ mistake: entry.item })); node.classList.toggle('has-board', !!entry.item.board); tools.append(node); }
      if (entry.kind === 'mistake' || entry.kind === 'point') tools.append(iconButton('pen', 'Edit ' + what, () => editTag(entry, row)));
      tools.append(iconButton('trash', 'Delete ' + what, () => remove(entry))); line.append(go, tools); row.appendChild(line);
      if (entry.note) row.appendChild(element('p', entry.note, 'row__note'));
      host.appendChild(row);
    });
  };
  // Strategies are boards that stand on their own. They have a list of their own, apart from the tags.
  const renderStrategies = () => {
    const host = $('strategyList'), list = [...(current.boards || [])].sort((a, b) => a.time - b.time); host.replaceChildren(); if (!list.length) { host.appendChild(element('li', 'No strategies yet. Pause, set up the board and give it a name.', 'panel-empty')); return; }
    for (const item of list) {
      const row = element('li'), line = element('div', undefined, 'row'), tools = element('div', undefined, 'row__tools'), name = core.strategyName(item), round = roundOf(item.time), where = element('span', undefined, 'row__where'), go = button(undefined, () => openBoard({ moment: item }), 'row__go');
      if (round) { const pill = element('em', nameRound(round, true)); pill.title = nameRound(round); where.append(pill); } where.append(element('time', core.stamp(item.time))); if (item.name) where.append(element('span', core.MAPS.find(map => map.id === item.board.map)?.name || '')); go.append(icon('board'), element('b', name), where); go.setAttribute('aria-label', 'Open ' + name + ' at ' + core.stamp(item.time));
      const rename = () => { const label = input(item.name || ''); label.maxLength = 60; label.placeholder = name; editForm(row, [field('Name', label)], () => { nameStrategy(item.id, label.value); }); };
      tools.append(iconButton('pen', 'Rename ' + name, rename), iconButton('trash', 'Delete ' + name, () => remove({ kind: 'board', time: item.time, item }))); line.append(go, tools); row.append(line); host.append(row);
    }
  };
  const nameStrategy = (id, text) => { const name = flat(text).slice(0, 60); current.boards = (current.boards || []).map(item => { if (item.id !== id) return item; const { name: old, ...rest } = item; return name ? { ...rest, name } : rest; }); if (boardFor && (boardFor.id === id || boardFor.copy === id)) { boardFor.name = name; names.forEach(node => { node.value = name; }); } return name; };
  const renderCounts = () => {
    const all = core.totals([...reviews.values()]), [top] = all.counts; $('mostMade').hidden = !top;
    if (top) { $('mostMade').querySelector('b').textContent = top[0]; $('mostMade').querySelector('p').textContent = top[1] + (top[1] === 1 ? ' time' : ' times') + ' in ' + all.reviews + (all.reviews === 1 ? ' review' : ' reviews'); }
    $('countScope').hidden = reviews.size < 2; if (reviews.size < 2) scopeAll = false; [...$('countScope').children].forEach(node => node.setAttribute('aria-pressed', String((node.dataset.scope === 'all') === scopeAll)));
    const counts = scopeAll ? all.counts : core.counts(current.mistakes).filter(([, count]) => count).sort((a, b) => b[1] - a[1]);
    $('mistakeCounts').replaceChildren(...counts.map(([type, count]) => { const row = element('li'), bar = element('i'); bar.style.setProperty('--share', count / counts[0][1] * 100 + '%'); row.append(element('span', type), element('span', String(count)), bar); return row; }));
    if (!counts.length) $('mistakeCounts').appendChild(element('li', 'No mistakes tagged yet.', 'panel-empty'));
  };
  const renderMarks = () => {
    const host = $('trackMarks'), duration = adapter.duration(); host.replaceChildren(); if (!current || !(duration > 0)) return;
    const width = host.clientWidth; let lastNumber = -99;
    const mark = (time, className, label, action) => { const node = button(undefined, action, 'mark ' + className); node.style.left = Math.min(100, time / duration * 100) + '%'; node.title = label; node.tabIndex = -1; host.appendChild(node); return node; };
    const several = new Set(current.detectedRounds.map(item => item.map)).size > 1; let onMap = null;
    sortedRounds().forEach(item => {
      const opens = several && item.map !== onMap; onMap = item.map; const node = mark(item.start, 'mark--round', nameRound(item) + ', ' + core.stamp(item.start), () => adapter.seek(item.start)), x = item.start / duration * width;
      node.textContent = item.round; node.dataset.round = item.id; if (opens) { node.classList.add('mark--map'); node.textContent = 'Map ' + item.map; lastNumber = x + 14; } else if (x - lastNumber < 17) node.classList.add('is-bare'); else lastNumber = x;
      node.classList.toggle('is-now', item.id === shownRound);
    });
    (current.boards || []).forEach(item => mark(item.time, 'mark--tag mark--board', core.strategyName(item) + ', ' + core.stamp(item.time), () => jumpTo(item.time)));
    entries().forEach(entry => mark(entry.time, 'mark--tag mark--' + entry.kind, entry.title + ', ' + core.stamp(entry.time), () => jumpTo(entry.time)));
  };
  const renderSaved = () => {
    const list = [...reviews.values()].sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated)); $('vodSaved').hidden = !list.length;
    $('savedReviews').replaceChildren(...list.map(review => {
      const row = element('li', undefined, 'vod-saved-row'), open = button(undefined, () => select(review.source), 'vod-open-review'), parts = [[review.detectedRounds.length, 'round'], [review.mistakes.length, 'mistake'], [review.mistakes.filter(item => item.board).length , 'board'], [review.boards?.length || 0, 'strategy', 'strategies'], [review.rounds.length, 'point'], [ink.groups(review.drawings).length, 'drawing']];
      const tile = element('span', undefined, 'vod-open-review__tile'); tile.append(icon('film'));
      open.append(tile, element('span', name(review)), element('small', parts.filter(([count]) => count).map(([count, word, many = word + 's']) => count + ' ' + (count === 1 ? word : many)).join(', ') || 'no tags yet'));
      row.append(open, element('span', new Date(review.updated).toLocaleDateString(), 'vod-saved-date'), button('Delete', () => deleteSaved(review), 'rbtn vod-mini')); return row;
    }));
  };
  const render = () => {
    syncControls();
    pinned = null; if (!current) { renderPins(); renderSaved(); return; }
    // An open edit form survives anything that redraws the lists behind it.
    if (!editing) { renderDetectedRounds(); renderTags(); renderStrategies(); }
    renderCounts(); renderMarks(); sync();
  };

  /* ---------- round detection ---------- */
  const railLabel = text => { const node = document.querySelector('[data-panel="rounds"] span'); if (node.textContent !== text) node.textContent = text; };
  const stopAnalysis = retry => { if (analysisTask && retry) analysisTried.delete(current?.key); analysisTask?.abort(); analysisTask = foundSoFar = null; railLabel('rounds'); };
  // Rounds saved by the earlier scan, which skipped any round with an unclear reading.
  const outdated = list => list.some(item => item.evidence.startsWith('Observed buy-to-live'));
  const startAnalysis = async automatic => {
    if (!loaded || !current || analysisTask || current.source.type !== 'file') return;
    const key = current.key, expected = token;
    if (automatic && ((current.detectedRounds.length && !outdated(current.detectedRounds)) || analysisTried.has(key))) return;
    if (!automatic && current.detectedRounds.length && !confirmAction('Replace the detected round timestamps? Your tags and drawings stay saved.')) return;
    analysisTried.add(key); $('hudOptions').open = false;
    const task = new AbortController(); analysisTask = task; syncControls(); if (!editing) renderDetectedRounds();
    const started = performance.now(), bar = $('scanBar').firstElementChild; bar.style.width = '0';
    let phase = 'Getting ready to find your rounds.', finishAt = null, estimating = false;
    const updateElapsed = () => {
      if (analysisTask !== task || task.signal.aborted || expected !== token || current?.key !== key) return;
      // The ETA counts down every second between progress reports.
      const left = finishAt !== null ? Math.ceil((finishAt - performance.now()) / 1000) : null;
      const eta = left !== null ? (left > 0 ? ' ETA ' + core.stamp(left) + '.' : ' Finishing up.') : estimating ? ' Working out the ETA.' : '';
      $('roundAnalysisStatus').textContent = phase + eta + ' ' + core.stamp(Math.floor((performance.now() - started) / 1000)) + ' elapsed.';
    };
    const setPhase = text => { phase = text; updateElapsed(); };
    const elapsedTimer = setInterval(updateElapsed, 1000);
    task.signal.addEventListener('abort', () => clearInterval(elapsedTimer), { once: true });
    try {
      updateElapsed();
      const duration = adapter.duration();
      if (!Number.isFinite(duration) || duration <= 0) throw new Error('This recording has no length yet. Wait a moment, then scan again.');
      let scanStarted = null;
      const rounds = await window.KixotHudAnalysis.scan({ src: objectUrl, duration, boxes: window.KixotHudSettings.getBoxes(), signal: task.signal, busy: () => !local.paused || tracker.on,
        partial: rounds => { if (analysisTask !== task || !rounds.length || current.detectedRounds.length) return; foundSoFar = core.validateDetectedRounds(rounds); if (!editing) renderDetectedRounds(); renderMarks(); syncControls(); sync(); },
        progress: fraction => {
          if (analysisTask !== task) return;
          if (scanStarted === null) scanStarted = performance.now();
          const elapsed = (performance.now() - scanStarted) / 1000, percent = Math.round(fraction * 100) + '%';
          estimating = true; bar.style.width = percent; railLabel(percent);
          if (fraction > 0 && fraction < 1 && elapsed >= 2) finishAt = performance.now() + elapsed * (1 - fraction) / fraction * 1000;
          setPhase('Finding your rounds: ' + percent + '.');
        } });
      if (expected !== token || current?.key !== key || task.signal.aborted) return;
      const validated = core.validateDetectedRounds(rounds), before = current.detectedRounds; analysisTask = foundSoFar = null;
      if (validated.length && !(automatic && before.length > validated.length)) {
        // A time you fixed by hand beats a scanned one.
        current.detectedRounds = automatic ? validated.map(item => { const mine = before.find(other => other.confirmed && other.map === item.map && other.round === item.round); return mine ? { ...item, start: mine.start, end: mine.end, confirmed: true } : item; }) : validated; save();
      }
      const missed = validated.flatMap((item, index) => { const last = validated[index - 1]; return last && last.map === item.map ? Array.from({ length: Math.max(0, item.round - last.round - 1) }, (_, i) => core.roundName(validated, { map: item.map, round: last.round + 1 + i }).toLowerCase()) : []; }), maps = new Set(validated.map(item => item.map)).size;
      $('roundAnalysisStatus').textContent = validated.length ? validated.length + (validated.length === 1 ? ' round' : ' rounds') + (maps > 1 ? ' on ' + maps + ' maps' : '') + ' found.' + (missed.length ? ' Could not read ' + missed.join('; ') + '.' : '') + ' Click one to jump to it, or fix its time with the pencil.' : 'No rounds found. If this video has rounds, adjust the HUD boxes below, then scan again.';
    } catch (error) {
      if (expected === token && error.name !== 'AbortError') $('roundAnalysisStatus').textContent = error.message;
    } finally {
      clearInterval(elapsedTimer);
      if (analysisTask === task) analysisTask = foundSoFar = null;
      if (!analysisTask) railLabel('rounds');
      if (current && !editing) renderDetectedRounds();
      syncControls(); if (current) { renderMarks(); sync(); }
    }
  };

  /* ---------- tagging on the video ---------- */
  const tagMenu = $('tagMenu'), tagNote = $('tagNote'), NEAR = .02, FLASH = 1.4;
  const flat = note => note.replace(/\s+/g, ' ').trim();
  // A mistake can be one of the list or the player's own words.
  const isOwn = type => !core.TYPES.includes(type);
  const ownMistake = words => {
    const type = flat(words), known = core.TYPES.find(other => other.toLowerCase() === type.toLowerCase());
    return known ? { type: known, note: '' } : type.length <= 120 ? { type, note: '' } : { type: type.slice(0, 117) + '...', note: type };
  };
  const spotAt = ({ clientX, clientY }) => {
    const rect = $('screen').getBoundingClientRect(), unit = share => Math.round(Math.min(1, Math.max(0, share)) * 10000);
    return [unit((clientX - rect.left) / rect.width), unit((clientY - rect.top) / rect.height)];
  };
  // Tagging holds the video and lets it carry on afterwards if it was playing.
  const holdVideo = () => { playAfterTag = playAfterTag || !local.paused; adapter.pause(); };
  const carryOn = () => { const play = playAfterTag && loaded; playAfterTag = false; if (play) local.play()?.catch(() => {}); };
  const amendTag = (item, next) => { current.mistakes = current.mistakes.map(other => other.id === item.id ? { ...other, ...next } : other); };
  const changeTag = (item, next) => { remember(next.time ?? item.time); amendTag(item, next); };
  const removeTag = item => { remember(item.time); current.mistakes = current.mistakes.filter(other => other.id !== item.id); if (save()) message('Tag deleted. Undo brings it back.'); };

  // Like a drawing, a tag belongs to its own frame. It flashes as the video plays past,
  // and once more right after it is saved.
  const shownTags = () => {
    const time = adapter.currentTime(); if (time === null) return [];
    const tags = current.mistakes.filter(item => item.x !== undefined);
    if (local.paused) { pinFrom = null; return tags.filter(item => Math.abs(item.time - time) <= NEAR || pinKept.has(item.id)); }
    if (pinFrom === null) pinFrom = time;
    const list = tags.filter(item => (item.time >= pinFrom - NEAR || item.id === justTagged) && item.time <= time + NEAR && time < item.time + FLASH);
    pinKept = new Set(list.map(item => item.id)); return list;
  };
  const placePin = (node, x, y) => {
    node.style.left = x / 100 + '%'; node.style.top = y / 100 + '%';
    node.classList.toggle('is-left', x > 6800); node.classList.toggle('is-high', y < 1200); node.classList.toggle('is-low', y > 8800); return node;
  };
  const renderPins = () => {
    const list = shownTags(), fresh = menu && !menu.item && menu.spot, host = $('tagPins'), signature = list.map(item => item.id).join() + '|' + (fresh ? 'new' : menu?.item?.id || '');
    if (signature !== pinned) {
      pinned = signature;
      host.replaceChildren(...list.map(item => {
        const node = placePin(button(undefined, () => openMenu({ item }), 'pin'), item.x, item.y), label = element('span', item.type); node.dataset.id = item.id; node.append(element('i'), label);
        if (item.note) label.appendChild(element('small', item.note)); node.classList.toggle('is-open', menu?.item?.id === item.id); node.setAttribute('aria-label', 'Change ' + item.type + ' at ' + core.stamp(item.time)); return node;
      }));
      if (fresh) { const node = placePin(element('div', undefined, 'pin'), ...fresh); node.appendChild(element('i')); host.appendChild(node); }
    }
    if (loaded) list.forEach((item, index) => { host.children[index].style.opacity = local.paused ? 1 : Math.min(1, Math.max(0, (item.time + FLASH - local.currentTime) / .3)); });
  };

  // The menu opens beside the spot, and under it where there is no room beside it.
  const placeMenu = () => {
    if (!menu) return;
    const area = $('screen').getBoundingClientRect(), { offsetWidth: w, offsetHeight: h } = tagMenu, [u, v] = menu.spot || [5000, 5000], gap = 24, edge = 8;
    const x = area.left + u / 10000 * area.width, y = area.top + v / 10000 * area.height, right = x + gap + w <= innerWidth - edge, left = x - gap - w >= edge;
    const beside = menu.spot && (right || left), at = menu.put || (beside ? [right ? x + gap : x - gap - w, y - 28] : [x - w / 2, menu.spot ? y + gap : y - h / 2]);
    tagMenu.style.left = Math.max(edge, Math.min(innerWidth - w - edge, at[0])) + 'px'; tagMenu.style.top = Math.max(edge, Math.min(innerHeight - h - edge, at[1])) + 'px';
  };
  const syncMenu = () => { $('tagSave').disabled = (!menu?.item || isOwn(menu.item.type)) && !tagNote.value.trim(); };
  const fillMenu = () => {
    const { item, made } = menu;
    const round = roundOf(menu.time); $('tagWhen').textContent = (round ? nameRound(round) + ', ' : 'Mistake at ') + core.stamp(menu.time); $('tagDelete').hidden = !item;
    $('tagBoard').hidden = !item; if (item) $('tagBoard').lastChild.textContent = item.board ? 'Open board' : 'Board';
    tagNote.placeholder = !item || isOwn(item.type) ? 'or type your own' : 'add a note (optional)';
    [...$('tagTypes').children].forEach((node, index) => node.setAttribute('aria-pressed', String(core.TYPES[index] === item?.type)));
    syncMenu(); renderPins();
  };
  const openMenu = ({ spot = null, item = null } = {}) => {
    if (!loaded || !current) return;
    if (menu?.item) { saveTyped(); item = item && current.mistakes.find(other => other.id === item.id); }
    const moved = menu && !item; holdVideo();
    menu = { item, spot: item ? [item.x, item.y] : spot, time: item ? item.time : adapter.currentTime(), at: performance.now() };
    if (tool === 'tag') setTool('pointer');
    if (!moved) tagNote.value = !item ? '' : isOwn(item.type) ? item.type : flat(item.note);
    tagMenu.hidden = false; fillMenu(); placeMenu(); tagMenu.focus({ preventScroll: true });
  };
  const closeMenu = () => {
    if (!menu) return;
    menu = null; tagMenu.hidden = true; tagNote.value = ''; renderPins(); wake(); studio.focus({ preventScroll: true }); carryOn();
  };
  // With a type picked, typed words are its note. Without one, the words are the mistake.
  // Picking saves at once and leaves the box open for a note, all as one undo step.
  const saveTag = picked => {
    if (!menu || !current || !loaded) return;
    const { item, spot, time } = menu, typed = tagNote.value.trim(), own = !item || isOwn(item.type);
    let type = picked, note = typed;
    if (!picked && own) { ({ type, note } = ownMistake(typed)); note = note || item?.note || ''; }
    else if (item) { type = picked || item.type; if (own) note = item.note || typed; else if (typed === flat(item.note)) note = item.note; }
    if (item) {
      if (type !== item.type || note !== item.note) { (menu.made ? amendTag : changeTag)(item, { type, note }); if (save()) message('Tag updated.'); }
    } else {
      if (current.mistakes.length >= 5000) { message('Tag limit reached. Export this review first.'); return; }
      remember(time); justTagged = uid(); current.mistakes = [...current.mistakes, { id: justTagged, time, type, note, ...(spot ? { x: spot[0], y: spot[1] } : {}) }];
      menu.item = { id: justTagged };
      // Your own words stay on this device: statistics only say that it was a custom one.
      if (save()) message((isOwn(type) ? 'Mistake' : type) + ' tagged at ' + core.stamp(time) + '.'); analytics('mistake_tag_added', { mistake_type: isOwn(type) ? 'custom' : type.toLowerCase().replaceAll(' ', '_') });
    }
    if (!picked) { closeMenu(); return; }
    menu.item = current.mistakes.find(other => other.id === menu.item.id); menu.made = true; tagNote.value = flat(menu.item.note); fillMenu();
    // On a phone the keyboard waits until the note is tapped.
    if (!matchMedia('(hover: none)').matches) { tagNote.focus({ preventScroll: true }); tagNote.setSelectionRange(tagNote.value.length, tagNote.value.length); }
  };
  // Clicking away keeps typed words too. The x and Esc undo nothing that was already picked.
  const saveTyped = () => { if (tagNote.value.trim() || (menu?.item && !isOwn(menu.item.type))) saveTag(); else closeMenu(); };
  const leaveMenu = () => { if (menu?.made) saveTyped(); else closeMenu(); };
  core.TYPES.forEach((type, index) => {
    const node = button(undefined, () => saveTag(type), 'tag-type'), number = element('kbd', String(index + 1)); number.setAttribute('aria-hidden', 'true'); node.append(icon(iconOf(type)), element('span', type), number); $('tagTypes').appendChild(node);
  });
  // The box can be dragged by any part of it, and a tag by its marker or its words.
  // A few pixels of slack keep an ordinary click a click.
  const dragging = (node, start, move, end) => {
    node.addEventListener('pointerdown', event => {
      dragged = false; if (event.button !== 0 || held) return;
      const from = start(event); if (from) held = { id: event.pointerId, x: event.clientX, y: event.clientY, from, node, move, end };
    });
    // Only the click that ends a drag is dropped. Enter also arrives as a click, with no detail.
    node.addEventListener('click', event => { if (dragged && event.detail) { event.preventDefault(); event.stopPropagation(); } }, true);
    // After a finger drag, browsers can skip the click of the next tap, so a tap counts when the finger lifts.
    node.addEventListener('touchend', event => {
      const target = event.target.closest('button'), { clientX, clientY } = event.changedTouches[0];
      if (dragged || !target || !event.cancelable || event.touches.length || document.elementFromPoint(clientX, clientY)?.closest('button') !== target) return;
      event.preventDefault(); target.click();
    });
  };
  // Followed across the whole page: a quick flick leaves a small marker before its first move arrives.
  document.addEventListener('pointermove', event => {
    if (held?.id !== event.pointerId) return; const dx = event.clientX - held.x, dy = event.clientY - held.y;
    if (!dragged) { if (Math.hypot(dx, dy) < 5) return; dragged = true; held.node.setPointerCapture(event.pointerId); held.node.classList.add('is-held'); }
    held.move(held.from, dx, dy);
  });
  ['pointerup', 'pointercancel'].forEach(name => document.addEventListener(name, event => {
    if (held?.id !== event.pointerId) return; const { from, node, end } = held; held = null; node.classList.remove('is-held'); if (dragged) end(from);
  }));
  // The open box and its marker are one thing: dragging either moves both.
  const pinOf = item => item ? $('tagPins').querySelector('[data-id="' + item.id + '"]') : $('tagPins').querySelector('.pin:not([data-id])');
  const grabTag = (node, item) => {
    const rect = tagMenu.getBoundingClientRect(), box = menu && item?.id === menu.item?.id ? [rect.left, rect.top] : null, spot = item ? (item.x === undefined ? null : [item.x, item.y]) : menu?.spot || null;
    if (!menu) holdVideo(); return { node, item, box, spot, now: null };
  };
  const moveTag = (held, dx, dy) => {
    if (held.spot) {
      const { width, height } = $('screen').getBoundingClientRect(), shift = (value, share) => Math.round(Math.min(10000, Math.max(0, value + share * 10000)));
      held.now = [shift(held.spot[0], dx / width), shift(held.spot[1], dy / height)]; if (held.node) placePin(held.node, ...held.now);
    }
    if (held.box && menu) { menu.put = [held.box[0] + dx, held.box[1] + dy]; if (held.now) menu.spot = held.now; placeMenu(); }
  };
  const dropTag = ({ item, now }) => {
    if (item && now) {
      (menu?.made ? amendTag : changeTag)(item, { x: now[0], y: now[1] }); if (menu?.item?.id === item.id) menu.item = current.mistakes.find(other => other.id === item.id);
      if (save()) message('Tag moved.');
    }
    if (!menu) carryOn();
  };
  dragging(tagMenu, event => event.target === tagNote || !menu ? null : grabTag(pinOf(menu.item), menu.item), moveTag, dropTag);
  dragging($('tagPins'), event => { const node = event.target.closest('.pin'); return node && grabTag(node, current.mistakes.find(other => other.id === node.dataset.id) || null); }, moveTag, dropTag);
  tagMenu.querySelector('.tag-menu__head').addEventListener('mousedown', event => event.preventDefault());
  tagNote.addEventListener('input', syncMenu);
  $('tagNoteForm').addEventListener('submit', event => { event.preventDefault(); if (!$('tagSave').disabled) saveTyped(); });
  $('tagDelete').addEventListener('click', () => { const item = menu?.item; closeMenu(); if (item) removeTag(item); });
  tagMenu.addEventListener('keydown', event => {
    // The video's own keys rest while the menu is open.
    event.stopPropagation(); const { key } = event;
    if (key === 'Escape') { event.preventDefault(); leaveMenu(); return; }
    if (key === 'Tab') {
      const stops = [...tagMenu.querySelectorAll('button, input')].filter(node => !node.disabled && !node.hidden), last = event.shiftKey ? stops[0] : stops.at(-1);
      if (document.activeElement === last || (event.shiftKey && document.activeElement === tagMenu)) { event.preventDefault(); (event.shiftKey ? stops.at(-1) : stops[0]).focus(); }
      return;
    }
    if (event.target === tagNote || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    if (/^[1-8]$/.test(key)) { event.preventDefault(); saveTag(core.TYPES[key - 1]); return; }
    // Typing goes straight into the note.
    if (key.length === 1 && key !== ' ') tagNote.focus();
  });
  studio.addEventListener('pointerdown', event => {
    swallow = false;
    if (!menu || tagMenu.contains(event.target) || event.target.closest('.pin') || (event.button === 2 && $('screen').contains(event.target))) return;
    // Clicking away closes the menu and nothing else. A quick second click is only a double-click.
    swallow = event.target === local; if (performance.now() - menu.at > 350) saveTyped();
  }, true);
  $('screen').addEventListener('pointermove', event => { mouseAt = event.pointerType === 'touch' ? null : { clientX: event.clientX, clientY: event.clientY }; });
  $('screen').addEventListener('pointerleave', () => { mouseAt = null; });
  $('screen').addEventListener('contextmenu', event => {
    if (!loaded || !$('hudPreview').hidden || typing(event.target)) return;
    event.preventDefault(); if (event.buttons & 1) return;
    const id = event.target.closest('.pin')?.dataset.id, item = id && current.mistakes.find(other => other.id === id);
    openMenu(item ? { item } : { spot: spotAt(event) });
  });
  const openTag = () => openMenu({ spot: mouseAt && spotAt(mouseAt) });
  // From the toolbar: the video stops at once, then a click on it says where. A key press has no spot to give.
  $('tagMistake').addEventListener('click', event => {
    if (!event.detail) { openMenu(); return; }
    if (tool === 'tag') { setTool('pointer'); return; }
    setTool('tag'); holdVideo();
  });

  /* ---------- the board ---------- */
  // Everyone is read from the minimap of the very frame the board belongs to, and that minimap becomes its map.
  let lastMap = '', crewSeen = []; // Four frames right around the moment settle who is where. The rest is for whoever is still covered, or for a hidden minimap.
  const AROUND = [-.12, .12, -.3, .3], NEARBY = [.6, -.6, 1, -1, 1.7, -1.7, 2.6, -2.6, 4, -4, 6, -6, 9, -9];
  const showFrame = async time => { if (Math.abs(local.currentTime - time) < .001 && !local.seeking) return; await new Promise(done => { const stop = setTimeout(done, 4000); local.addEventListener('seeked', () => { clearTimeout(stop); requestAnimationFrame(() => requestAnimationFrame(done)); }, { once: true }); adapter.seek(time); }); };
  // The reading runs in a worker. Without one it runs here, as it is only a second or two.
  let reader = null, stuck = false, asked = 0; const waiting = new Map(), readerFor = () => {
    if (stuck) return null; if (reader || typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return reader; reader = new Worker('js/vod-reader.js');
    reader.addEventListener('message', ({ data: { id, found, failed } }) => { const wait = waiting.get(id); waiting.delete(id); if (failed) wait?.fail(new Error(failed)); else wait?.done(found); });
    reader.addEventListener('error', () => { const all = [...waiting.values()]; waiting.clear(); reader?.terminate(); reader = null; all.forEach(wait => wait.fail(new Error('reader'))); }); return reader;
  };
  const askReader = (message, moved = []) => new Promise((done, fail) => { const id = ++asked; waiting.set(id, { done, fail }); reader.postMessage({ id, ...message }, moved); });
  // `early` gets the reading of the moment itself, while covered teammates are still looked for around it.
  const captureMinimap = async (hint = '', early) => {
    let away = null;
    if (!loaded || !boardFor) return null; const { time } = boardFor, visit = boardFor, base = 'assets/valorant/board/';
    try {
      away = readerFor(); const pictures = away || await minimap.load(base, core.MAPS.filter(map => !map.own).map(map => map.id), core.AGENTS.map(agent => agent.id)); if (!pictures) return null;
      const canvas = element('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true }), spans = Object.fromEntries(core.MAPS.filter(map => map.span).map(map => [map.id, map.span]));
      const readAt = async at => {
        await showFrame(at); const { videoWidth: width, videoHeight: height } = local; if (!width || local.readyState < 2 || boardFor !== visit) return null;
        const grab = (place, size) => { canvas.width = canvas.height = size; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(local, (place.x - place.w) * width, (place.y - place.h) * height, place.w * 2 * width, place.h * 2 * height, 0, 0, size, size); return ctx.getImageData(0, 0, size, size).data; };
        const hints = [hint, lastMap].filter(Boolean); let found; if (away) { const frame = await createImageBitmap(local); found = await askReader({ frame, hints, team: crewSeen }, [frame]); } else found = await minimap.scene({ grab, width, height, pictures, spans, kits: core.KITS, hints, team: crewSeen, marks: agents => minimap.loadMarks(base, agents) });
        if (found?.map) { if (found.map !== lastMap) crewSeen = []; lastMap = found.map; crewSeen = [...new Set([...crewSeen, ...found.alive.team])].slice(-8); } return found?.map ? found : null;
      };
      const lasts = adapter.duration() - .1, inside = at => at >= 0 && at <= lasts; let found = await readAt(time), off = 0;
      for (const step of NEARBY) { if (found || boardFor !== visit) break; if (inside(time + step)) { found = await readAt(time + step); off = step; } }
      if (!found || boardFor !== visit) return null; const frames = [{ found, off: 0 }]; early?.({ ...minimap.blend(frames), off });
      const more = async step => { const at = time + off + step; if (boardFor !== visit || !inside(at)) return; const other = await readAt(at); if (other?.map === found.map) frames.push({ found: other, off: step }); };
      for (const step of AROUND) await more(step); let best = minimap.blend(frames);
      // Whoever is still covered is usually in the open a moment earlier or later.
      for (const step of NEARBY) { if (!best.hidden.length || Math.abs(step) > 2 || boardFor !== visit) break; await more(step); best = minimap.blend(frames); }
      if (boardFor === visit) await showFrame(time); return { ...best, off };
    } catch { if (!away || stuck) return null; stuck = true; reader?.terminate(); reader = null; return captureMinimap(hint, early); }
  };
  const board = window.KixotVodBoard.create({ uid, prefs, savePrefs, inkButtons, capture: captureMinimap, held: () => document.activeElement === $('liveName'), play: () => togglePlay(),
    // The whole visit to the board is one undo step in the review. Inside it, every change can be undone.
    change: next => {
      const { kind, id, time } = boardFor; if (!boardFor.kept) { boardFor.kept = true; remember(time); }
      if (kind === 'mistake') current.mistakes = current.mistakes.map(item => { if (item.id !== id) return item; const { board: old, ...rest } = item; return next ? { ...rest, board: next } : rest; });
      else { const others = (current.boards || []).filter(item => item.id !== id); if (next && others.length >= 500) return; current.boards = next ? [...others, { id, time, ...(boardFor.name ? { name: boardFor.name } : {}), board: next }] : others; }
      boardFor.board = next; current.updated = new Date().toISOString(); persist(current); if (board.beside) render();
    },
    closed(beside) {
      if (beside) { const kept = boardFor?.kept; boardFor = null; $('live').classList.remove('is-editing'); $('liveTitle').textContent = 'Live board'; if (kept) render(); return; }
      if (liveOn) tracker.start(local.currentTime); [...studio.children].forEach(node => { node.inert = false; }); boardFor = null; syncInk(); render(); layer.refresh(true); wake(); studio.focus({ preventScroll: true }); if (liveOn) drawLive(); }
  });
  const visitOf = (mistake, moment, now) => {
    const item = mistake || moment, time = item ? item.time : now, round = roundOf(time), title = mistake ? mistake.type : 'Board', id = item?.id || uid(); boardFor = { kind: mistake ? 'mistake' : 'moment', id, time, kept: false, board: item?.board || null, name: moment?.name || '' };
    for (const node of names) { node.value = boardFor.name; node.placeholder = mistake ? 'Save as a strategy' : 'Name this strategy'; }
    return { saved: boardFor.board, title, detail: (round ? nameRound(round) + ', ' : '') + core.stamp(time), round: ((round ? nameRound(round, true) + ' ' : '') + title).slice(0, 28), id: ('vod' + id.replace(/[^A-Za-z0-9]/g, '')).slice(0, 24) };
  };
  // Naming a board keeps it as a strategy. A board that belongs to a mistake stays there, and a copy of it becomes the strategy.
  const names = [$('boardName'), $('liveName')]; names.forEach(node => {
    node.addEventListener('keydown', event => { event.stopPropagation(); if (event.key === 'Enter') { event.preventDefault(); node.blur(); } else if (event.key === 'Escape') { event.preventDefault(); node.value = boardFor?.name || ''; node.blur(); } });
    node.addEventListener('change', () => {
      if (!boardFor || !current) return; const name = flat(node.value).slice(0, 60); if (name === boardFor.name) return; const before = boardFor.name; boardFor.name = name; names.forEach(other => { other.value = name; });
      if (boardFor.kind === 'mistake') {
        const { now } = board, known = (current.boards || []).some(item => item.id === boardFor.copy); if (!known) { if (!name || !now?.tokens.length || (current.boards || []).length >= 500) { boardFor.name = before; return; } remember(boardFor.time); boardFor.copy = uid(); current.boards = [...(current.boards || []), { id: boardFor.copy, time: boardFor.time, name, board: board.copy() }]; } else nameStrategy(boardFor.copy, name);
      } else if (boardFor.board) nameStrategy(boardFor.id, name); else if (!name || !board.keep()) { boardFor.name = before; names.forEach(other => { other.value = before; }); if (name) board.say('Put someone on the map first.'); return; }
      current.updated = new Date().toISOString(); persist(current); render(); const say = name ? 'Saved in my strategies.' : 'Name removed.'; if (board.beside) message(say); else board.say(say);
    });
  });
  const openBoard = ({ mistake = null, moment = null } = {}) => {
    if (!current || (board.isOpen && !board.beside)) return; if (!mistake && !moment && !loaded) return; playAfterTag = false; adapter.pause(); if (menu) closeMenu(); playAfterTag = false; setTool('pointer');
    const now = adapter.currentTime(); if (!mistake && !moment) ({ mistake = null, moment = null } = savedAt(now));
    // What the live board already knows about this moment does not have to be read again.
    const time = (mistake || moment)?.time ?? now, seed = board.beside && Math.abs(boardFor.time - time) < .001 ? board.now : null; if (board.beside) board.close(); const visit = visitOf(mistake, moment, now); if (loaded && Math.abs(local.currentTime - time) > .001) adapter.seek(time); tracker.stop();
    [...studio.children].forEach(node => { if (node.id !== 'board') node.inert = true; });
    board.open({ ...visit, seed });
  };
  $('boardNow').addEventListener('click', () => openBoard());
  $('liveNow').addEventListener('click', () => setLive(!liveOn)); $('liveClose').addEventListener('click', () => setLive(false)); $('liveEdit').addEventListener('click', () => openBoard()); $('liveSize').addEventListener('click', () => { sizeLive(prefs.share > 50 ? WIDE : 60); savePrefs(); }); sizeLive(prefs.share);
  $('tagBoard').addEventListener('click', () => { const id = menu?.item?.id; if (!id) return; saveTyped(); const mistake = current.mistakes.find(item => item.id === id); if (mistake) openBoard({ mistake }); });
  $('countScope').addEventListener('click', event => { const scope = event.target.closest('button')?.dataset.scope; if (scope) { scopeAll = scope === 'all'; renderCounts(); } });

  /* ---------- saving out ---------- */
  const deleteSaved = review => {
    if (!confirmAction('Delete this saved review with all its tags and drawings?')) return;
    try { localStorage.removeItem(prefix + review.key); damaged.delete(review.key); } catch { warning('Removed from this visit only. Browser storage could not delete the saved copy.'); }
    reviews.delete(review.key);
    if (current?.key === review.key) closeStudio();
    render(); message('Review deleted.');
  };
  const downloadBlob = (blob, fileName) => {
    const url = URL.createObjectURL(blob), link = element('a'); link.href = url; link.download = fileName; document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const download = (data, source) => {
    try { downloadBlob(new Blob([data], { type: 'text/plain' }), 'kixot-notes.txt'); message('Notes exported.'); window.KixotAnalytics?.track('review_exported', source ? { video_source: source } : {}); }
    catch { message('Export failed. Try copying the notes.'); }
  };
  const saveFrame = () => {
    if (!loaded) return;
    try {
      const canvas = element('canvas'), ctx = canvas.getContext('2d'); canvas.width = local.videoWidth; canvas.height = local.videoHeight;
      ctx.drawImage(local, 0, 0, canvas.width, canvas.height); layer.frame(ctx, canvas.width, canvas.height, shownTags().map(item => { const text = item.type + (item.note ? ': ' + flat(item.note) : ''); return { x: item.x, y: item.y, text: text.length > 70 ? text.slice(0, 67) + '...' : text }; }));
      const at = core.stamp(local.currentTime).replaceAll(':', '-');
      canvas.toBlob(blob => { if (!blob) { message('This frame could not be saved.'); return; } downloadBlob(blob, 'kixot-frame-' + at + '.png'); message('Frame saved.'); }, 'image/png');
    } catch { message('This frame could not be saved.'); }
  };

  /* ---------- wiring ---------- */
  $('localFile').addEventListener('change', () => { const file = $('localFile').files?.[0]; chooseFile(file); $('localFile').value = ''; });
  $('emptyChoose').addEventListener('click', () => $('localFile').click());
  let dragDepth = 0;
  const carriesFile = event => [...(event.dataTransfer?.types || [])].includes('Files');
  // The dots light up around the pointer.
  $('vodDrop').addEventListener('pointermove', event => { const box = event.currentTarget.getBoundingClientRect(); event.currentTarget.style.setProperty('--x', event.clientX - box.left + 'px'); event.currentTarget.style.setProperty('--y', event.clientY - box.top + 'px'); });
  document.addEventListener('dragenter', event => { if (carriesFile(event)) { dragDepth++; $('vodDrop').classList.add('is-over'); } });
  document.addEventListener('dragleave', event => { if (carriesFile(event) && --dragDepth <= 0) { dragDepth = 0; $('vodDrop').classList.remove('is-over'); } });
  document.addEventListener('dragover', event => { if (carriesFile(event)) event.preventDefault(); });
  document.addEventListener('drop', event => { if (!carriesFile(event)) return; event.preventDefault(); dragDepth = 0; $('vodDrop').classList.remove('is-over'); chooseFile(event.dataTransfer.files[0]); });
  each('[data-tool]', node => node.addEventListener('click', () => setTool(node.dataset.tool)));
  each('[data-panel]', node => node.addEventListener('click', () => setPanel(panel === node.dataset.panel ? null : node.dataset.panel)));
  const clicks = {
    closeStudio, tagClose: leaveMenu, playToggle: togglePlay, back5: () => skip(-5), next5: () => skip(5), frameBack: () => stepFrame(-1), frameNext: () => stepFrame(1),
    prevRound: () => jumpRound(-1), nextRound: () => jumpRound(1), muteToggle: toggleMute, fullToggle: toggleFull, inkUndo: () => travel(past, future), inkRedo: () => travel(future, past), inkSave: saveFrame, saveFrame,
    inkClear: removeShown, inkRemove: removeShown,
    cancelRoundAnalysis: () => {
      const found = foundSoFar; stopAnalysis(); if (found?.length && !current.detectedRounds.length) { current.detectedRounds = found; save(); }
      render(); $('roundAnalysisStatus').textContent = 'Stopped looking for rounds.';
    }, scanAgain: () => startAnalysis(false),
    exportReviewText: () => { if (current) download(core.reviewText(current), current.source.type); }, deleteReview: () => { if (current) deleteSaved(current); }, closeShare: () => { $('manualShare').hidden = true; },
    exportAllReviews: () => download([...reviews.values()].sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated)).map(review => core.reviewText(review)).join('\n\n' + '='.repeat(40) + '\n\n'))
  };
  for (const [id, action] of Object.entries(clicks)) $(id).addEventListener('click', () => action());
  $('shareReview').addEventListener('click', async () => {
    if (!current) return;
    const text = core.reviewText(current), source = current.source.type;
    try { await navigator.clipboard.writeText(text); message('Notes copied.'); window.KixotAnalytics?.track('review_exported', { video_source: source }); }
    catch { $('manualShare').hidden = false; $('shareText').value = text; $('shareText').focus(); $('shareText').select(); message('Select and copy your notes.'); }
  });
  seekBar.addEventListener('input', () => { if (loaded) { jumped(); local.currentTime = Number(seekBar.value); sync(); } });
  $('volume').addEventListener('input', () => { prefs.volume = Number($('volume').value); prefs.muted = false; applySound(); });
  $('volume').addEventListener('change', savePrefs);
  $('speed').addEventListener('change', () => { local.playbackRate = Number($('speed').value); $('speed').blur(); });
  $('hudOptions').addEventListener('toggle', () => { $('hudPreview').hidden = !$('hudOptions').open || !loaded; if ($('hudOptions').open) setTool('pointer'); });
  $('keys').open = prefs.keys; $('keys').addEventListener('toggle', () => { prefs.keys = $('keys').open; savePrefs(); });
  $('fullToggle').hidden = !document.fullscreenEnabled;
  new ResizeObserver(() => { if (!studio.hidden) fit(); }).observe($('stage'));

  const toolKeys = { v: 'pointer', p: 'pen', l: 'line', b: 'box', w: 'text', e: 'eraser' };
  const keys = { t: openTag, k: () => openBoard(), g: () => setLive(!liveOn), m: toggleMute, f: toggleFull, ',': () => stepFrame(-1), '.': () => stepFrame(1), '[': () => jumpRound(-1), ']': () => jumpRound(1) };
  document.addEventListener('keydown', event => {
    if (studio.hidden || (board.isOpen && !board.beside) || event.defaultPrevented || typing(event.target)) return;
    const key = event.key.toLowerCase(), run = action => { event.preventDefault(); action(); }; if (full) wake(1500);
    if (event.ctrlKey || event.metaKey) {
      if (event.altKey) return;
      if (key === 'z') run(() => event.shiftKey ? travel(future, past) : travel(past, future)); else if (key === 'y') run(() => travel(future, past));
      return;
    }
    if (event.altKey) return;
    if (event.code === 'Space') { if (event.target.closest?.('button, a, summary, [type="radio"]')) return; run(() => { if (!event.repeat) togglePlay(); }); return; }
    if ((key === 'delete' || key === 'backspace') && layer.visible()) { run(removeShown); return; }
    if (key === 'escape') { if (tool !== 'pointer') run(() => setTool('pointer')); return; }
    if ((key === 'arrowleft' || key === 'arrowright') && event.target.id !== 'volume' && event.target.type !== 'radio') { run(() => skip((key === 'arrowleft' ? -1 : 1) * (event.shiftKey ? 1 : 5))); return; }
    if (event.repeat && ![',', '.'].includes(key)) return;
    if (toolKeys[key]) { if (loaded) run(() => setTool(toolKeys[key])); return; }
    if (keys[key]) run(keys[key]);
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) adapter.pause(); });
  window.addEventListener('pagehide', () => { stopAnalysis(true); adapter.pause(); if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; } });
  window.addEventListener('pageshow', event => { if (event.persisted && current?.source.type === 'file') select(current.source); });
  syncInk(); applySound(); render();
  try { const saved = sessionStorage.getItem(activeKey); if (saved && reviews.has(saved)) select(reviews.get(saved).source); } catch {}
})();
