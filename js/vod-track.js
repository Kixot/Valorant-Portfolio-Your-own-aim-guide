// Follows a whole match for the live board. A second, silent copy of the video runs ahead of the one on screen, and
// several workers read its minimap five times a second. What they find is kept, so going back costs nothing.
(() => {
  'use strict';
  const CHUNK = 8, BEHIND = 3, minimap = window.KixotMinimap;
  const able = () => typeof Worker === 'function' && typeof OffscreenCanvas === 'function' && typeof createImageBitmap === 'function' && 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
  const create = ({ changed = () => {}, failed = () => {} } = {}) => {
    const lanes = [], count = Math.max(1, Math.min(6, Math.floor((navigator.hardwareConcurrency || 4) / 2) - 1)); // A small processor looks half as often, so it still keeps ahead of the video.
    const STEP = count < 3 ? .4 : .2, LONG = STEP * CHUNK; let video = null, on = false, duration = 0, place = null, map = '', team = [], head = 0, visit = 0;
    let done = new Map(), busy = new Map(), astray = 0, current = -1, taken = -1, waiting = 0, seeking = false, asked = 0, story = null, wove = null, weaving = false, stale = false, spare = null, told = 0;
    let votes = {}, knew = new Map();
    const sheet = document.createElement('canvas'), pen = sheet.getContext('2d', { alpha: false }); sheet.width = minimap.PACK.w; sheet.height = minimap.PACK.h;
    const worker = () => {
      const node = new Worker('js/vod-reader.js'), wait = new Map(); node.addEventListener('message', ({ data: { id, found, failed: error } }) => { const answer = wait.get(id); wait.delete(id); answer?.(error ? null : found); });
      node.addEventListener('error', event => { event.preventDefault(); stop(); failed(); }); return { node, wait, line: [], chunk: -1, get load() { return wait.size + this.line.length; }, get left() { return wait.size + this.line.filter(item => item.chunk === this.chunk).length; }, ask: (message, moved = []) => new Promise(answer => { const id = ++asked; wait.set(id, answer); node.postMessage({ id, ...message }, moved); }) };
    };
    // A worker gets its readings one after the other. What belongs to the moment on screen goes in front of what is only read ahead,
    // but never into the middle of a stretch, since every reading starts from the one before it.
    const pump = lane => { while (lane.wait.size < 2 && lane.line.length) { const item = lane.line.shift(); lane.chunk = item.chunk; item.run().then(() => pump(lane)); } };
    const enlist = (lane, item) => { const { line } = lane, same = line.findLastIndex(other => other.chunk === item.chunk); let at = line.length; if (same >= 0) at = same + 1; else if (item.chunk === lane.chunk) at = 0; else if (item.soon) { const rest = line.findIndex(other => other.chunk !== lane.chunk); if (rest >= 0) at = rest; } line.splice(at, 0, item); pump(lane); };
    // Utility is named after the people on the team. After a jump only those still alive are known, so what a dead teammate left behind
    // has no name yet. Once they have been seen alive, that stretch is read again. Until then the first reading stays.
    const lacks = i => { const old = knew.get(i); return !!old && old.times < 3 && old.map === map && Object.keys(votes).some(id => votes[id] > 2 && !old.team.includes(id)); }, ready = i => done.has(i) && !lacks(i);
    const last = () => Math.max(0, Math.ceil(duration / LONG) - 1), chunkOf = time => Math.max(0, Math.min(last(), Math.floor(time / LONG + 1e-6)));
    // What to read next: the moment on screen, then the next seconds, then what is worth a second look, then the rest up to the end, then whatever was skipped before it.
    const free = i => !done.has(i) && !busy.has(i), next = () => {
      if (wanted()) return chunkOf(head); const from = chunkOf(Math.max(0, head - BEHIND)), soon = chunkOf(head + 10); for (let i = from; i <= soon; i++) if (free(i)) return i;
      for (let i = chunkOf(head - 26); i <= chunkOf(head + 18); i++) if (lacks(i) && !busy.has(i)) return i; for (let i = soon; i <= last(); i++) if (free(i)) return i; for (let i = from - 1; i >= 0; i--) if (free(i)) return i; return -1;
    };
    const wanted = () => { const chunk = chunkOf(head); return !done.has(chunk) && !busy.has(chunk); };
    const goTo = chunk => { current = chunk; taken = -1; if (Math.abs(video.currentTime - chunk * LONG) > .04) { seeking = true; video.currentTime = chunk * LONG; } };
    const move = () => {
      if (!on || !video || video.readyState < 1) return; const full = waiting > count * CHUNK * 1.4 && !wanted(); if (current < 0 || (ready(current) && !busy.has(current))) { const chunk = next(); if (chunk < 0) { video.pause(); return; } goTo(chunk); }
      if (full) { if (!video.paused) video.pause(); } else if (video.paused && !document.hidden) video.play().catch(() => {});
    };
    const settle = chunk => { const job = busy.get(chunk); if (!job || job.left || !job.closed) return; busy.delete(chunk); const old = done.get(chunk); if (!old?.length || job.list.length >= old.length * .7) done.set(chunk, job.list.sort((a, b) => a.t - b.t)); knew.set(chunk, { map, times: (knew.get(chunk)?.times || 0) + 1, team: [...new Set([...job.team, ...job.list.flatMap(item => item.found.alive.team)])] }); stale = true; weave(); changed(); move(); };
    const read = time => {
      const chunk = current; let job = busy.get(chunk); if (!job) busy.set(chunk, job = { list: [], left: 0, closed: false, team, soon: Math.abs(chunk - chunkOf(head)) < 3, lane: null }); if (!job.lane) job.lane = lanes.reduce((best, lane) => (job.soon ? lane.left < best.left : lane.load < best.load) ? lane : best); const first = !job.sent; job.sent = true; job.left++; waiting++;
      const mine = visit, width = video.videoWidth, height = video.videoHeight, send = (picture, extra) => new Promise(answer => enlist(job.lane, { chunk, soon: job.soon, run: () => job.lane.ask({ live: { ...extra, width, height, first, every: count > 4, hints: map ? [map] : [], team } }, [picture]).then(answer) })).then(found => {
        if (mine !== visit) return; waiting--; job.left--; if (found?.map) { if (!place && found.trail) place = found.trail.place; if (map !== found.map) { map = found.map; team = []; votes = {}; } for (const id of found.alive.team) votes[id] = (votes[id] || 0) + 1; team = [...new Set([...team, ...found.alive.team])].slice(-8); job.list.push({ t: time, found }); if (!story && job.list.length > 1) { stale = true; weave(); } } settle(chunk); move();
      });
      if (place) { for (const { spot, size, u, v } of minimap.pack(place)) pen.drawImage(video, (spot.x - spot.w) * width, (spot.y - spot.h) * height, spot.w * 2 * width, spot.h * 2 * height, u, v, size, size); createImageBitmap(sheet).then(packed => send(packed, { packed, place })); }
      else createImageBitmap(video).then(frame => send(frame, { frame }));
    };
    const close = () => { const job = busy.get(current); if (job) { job.closed = true; settle(current); } else if (current >= 0) { if (!done.has(current)) done.set(current, []); const old = knew.get(current); if (old) old.times++; } };
    const seen = (_, { mediaTime: time }) => {
      if (!video) return; video.requestVideoFrameCallback(seen); if (!on || seeking || current < 0) return; const chunk = chunkOf(time);
      // Right after a jump a frame from the old place can still arrive. It says nothing about the new one.
      if (taken < 0 && (chunk < current || chunk > current + 1) && ++astray < 12) return; astray = 0;
      if (chunk !== current || time >= duration - .06) { if (chunk === current && taken < 0) read(time); close(); const then = next(); if (then < 0) { video.pause(); current = -1; return; } if (then !== chunk) { goTo(then); return; } current = chunk; taken = -1; }
      // The one watching jumped somewhere that is not read yet: that comes first.
      if (Math.abs(chunk - chunkOf(head)) > 6 && !done.has(chunkOf(head)) && !busy.has(chunkOf(head)) && taken < 0) { goTo(next()); return; }
      const slot = Math.floor((time - chunk * LONG) / STEP + .02); if (slot > taken) { taken = slot; read(time); } move();
    };
    // Ways and events are worked out for the half minute around the moment on screen, in a worker of its own.
    const weave = async () => {
      if (!on || weaving || (!stale && wove && Math.abs(head - wove.at) < 6)) return; const from = chunkOf(head - 26), to = chunkOf(head + 18), list = []; for (let i = from; i <= to; i++) if (done.has(i) || busy.has(i)) list.push(...(done.get(i) || busy.get(i).list)); if (!list.length) return;
      weaving = true; stale = false; const mine = visit, at = head, result = await spare.ask({ weave: list }); weaving = false; if (mine !== visit) return; if (result) { story = result; wove = { at }; told++; changed(); } if (stale || Math.abs(head - at) > 6) setTimeout(weave, 250);
    };
    const stop = () => { on = false; video?.pause(); };
    return {
      able, get on() { return on; }, get ready() { return !!video; }, get pending() { return stale || weaving || (wove && Math.abs(head - wove.at) > 6); }, get story() { return story; }, get version() { return told; }, get map() { return map; },
      load(src, long) { this.drop(); duration = long; video = document.createElement('video'); video.muted = true; video.preload = 'auto'; video.playsInline = true; video.disablePictureInPicture = true; video.addEventListener('seeked', () => { seeking = false; move(); }); video.addEventListener('loadeddata', () => { video.playbackRate = 3; move(); }); video.requestVideoFrameCallback(seen); video.src = src; },
      warm() { if (!able() || lanes.length) return; while (lanes.length < count) lanes.push(worker()); spare ||= worker(); for (const lane of lanes) lane.ask({}); },
      start(time) { if (!video) return; head = time; on = true; this.warm(); move(); weave(); },
      stop,
      // Called while the video on screen moves.
      look(time) { head = time; if (!on) return; weave(); if (video.paused) move(); },
      known: time => done.has(chunkOf(time)) || (busy.get(chunkOf(time))?.list.length || 0) > 1, share: () => duration ? done.size / (last() + 1) : 0,
      ranges() { const list = []; for (const i of [...done.keys()].sort((a, b) => a - b)) { const end = list.at(-1); if (end && Math.abs(end[1] - i * LONG) < 1e-6) end[1] += LONG; else list.push([i * LONG, (i + 1) * LONG]); } return list; },
      drop() { visit++; on = false; if (video) { video.pause(); video.removeAttribute('src'); video.load(); video = null; } for (const lane of [...lanes, ...(spare ? [spare] : [])]) lane.node.terminate(); lanes.length = 0; spare = null; done = new Map(); busy = new Map(); current = taken = -1; waiting = 0; seeking = weaving = stale = false; place = null; map = ''; team = []; votes = {}; knew = new Map(); story = null; wove = null; }
    };
  };
  window.KixotVodTrack = Object.freeze({ create, able });
})();
