/* Local HUD inspection. Video frames stay on this device. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KixotHudAnalysis = api;
})(typeof window === 'object' ? window : globalThis, () => {
  'use strict';
  const defaults = {
    // Measured on real 16:9 and 4:3 stretched recordings: the top bar keeps these
    // positions as a share of the frame in both, so one set of boxes fits.
    left: { x: .389, y: .02, width: .032, height: .045 },
    timer: { x: .471, y: .02, width: .058, height: .045 },
    right: { x: .579, y: .02, width: .032, height: .045 }
  };
  const regions = value => {
    const result = {};
    for (const key of ['left', 'timer', 'right']) {
      const box = value?.[key];
      if (!box || !['x', 'y', 'width', 'height'].every(name => Number.isFinite(box[name])) || box.x < 0 || box.y < 0 || box.width < .005 || box.height < .005 || box.x + box.width > 1.001 || box.y + box.height > 1.001) throw new Error('Keep each HUD box inside the video.');
      result[key] = { ...box };
    }
    return result;
  };
  // Each box is one line: score, clock, score. A line that cannot be read is left out
  // of the reading, not the whole reading, because every line is useful on its own.
  const LIVE = 100, BUY = 45, SHORTEST = 38, SCORES = 31;
  const parse = data => {
    if (!data || data.confidence < 25) return null;
    const lines = data.text.trim().split(/\n+/).map(line => line.replace(/\s+/g, '')).filter(Boolean);
    const score = value => /^\d{1,2}$/.test(value || '') && Number(value) <= 40 ? Number(value) : null;
    const at = lines.findIndex(line => /^\d:[0-5]\d$/.test(line));
    if (at < 0) {
      // No clock while the spike is planted: two lines are the two scores.
      const [left, right] = lines.map(score);
      return lines.length === 2 && left !== null && right !== null ? { left, right, timer: null } : null;
    }
    const timer = Number(lines[at][0]) * 60 + Number(lines[at].slice(2));
    if (lines.length > 3 || at > 1 || timer > LIVE) return null;
    return { left: at ? score(lines[0]) : null, right: score(lines[at + 1]), timer };
  };
  const abort = signal => { if (signal?.aborted) throw new DOMException('Analysis stopped.', 'AbortError'); };
  // Every reading of one countdown points at the same moment, when it reaches zero,
  // so readings vote for that moment and a misread digit is simply outvoted.
  const countdowns = readings => {
    const votes = readings.filter(item => item.timer !== null).map(item => ({ zero: item.time + item.timer, time: item.time, timer: item.timer })).sort((a, b) => a.zero - b.zero), list = [];
    const reach = from => { let to = from; while (to + 1 < votes.length && votes[to + 1].zero - votes[from].zero <= 1.2) to++; return to; };
    for (let i = 0; i < votes.length;) {
      let from = i, to = reach(i);
      for (let k = i + 1, end = to; k <= end; k++) { const last = reach(k); if (last - k > to - from) { from = k; to = last; } }
      const group = votes.slice(from, to + 1), low = group[0].zero, high = group.at(-1).zero, times = group.map(vote => vote.time);
      // The clock shows whole seconds left, so zero is between the latest vote and the earliest plus one.
      list.push({ zero: (high + Math.max(high, low + 1)) / 2, votes: group.length, live: group.filter(vote => vote.timer > BUY).length, top: Math.max(...group.map(vote => vote.timer)), first: Math.min(...times), last: Math.max(...times) });
      i = to + 1;
    }
    return list;
  };
  // More than 45 seconds on the clock is a live round, which began at 1:40. Buy time
  // ends at that same moment and adds its votes, or stands alone when nothing after it was readable.
  const findStarts = (readings, duration) => {
    const list = countdowns(readings), found = [];
    const near = moment => list.reduce((sum, item) => sum + (Math.abs(item.zero - moment) <= 1.6 ? item.votes : 0), 0);
    list.forEach(item => {
      if (item.live) {
        const start = item.zero - LIVE, buy = near(start), strength = item.votes + buy;
        if ((item.live >= 2 || strength >= 3) && (buy || start < 0 || item.top > 62)) found.push({ start, strength });
      } else if (item.votes >= 3 && item.last - item.first >= 6 && item.zero < duration && !near(item.zero + LIVE)
        && !readings.some(other => other.timer !== null && other.time > item.zero + 1 && other.time < item.zero + 40)) found.push({ start: item.zero, strength: item.votes / 2 });
    });
    const kept = [];
    found.sort((a, b) => b.strength - a.strength).forEach(item => { if (item.start > -LIVE && !kept.some(other => Math.abs(other.start - item.start) < SHORTEST)) kept.push(item); });
    return kept.sort((a, b) => a.start - b.start);
  };
  // One side gains one point each round. Of all score lines that do so, take the one
  // that agrees with the most readings. A map has 24 rounds at most, and after that overtime,
  // where nobody is ever two ahead when a round starts. Past that the next map has begun.
  const possible = (l, r) => l + r <= 23 || Math.abs(l - r) <= 1, decided = (l, r) => Math.max(l, r) >= 13 && Math.abs(l - r) >= 2, matchPoint = (l, r) => Math.max(l, r) >= 12;
  const numberRounds = (starts, readings) => {
    if (!starts.length) return [];
    const seen = starts.map((item, index) => {
      const from = item.start - 24, to = Math.max(item.start + 4, (starts[index + 1]?.start ?? Infinity) - 40), left = new Map(), right = new Map();
      readings.forEach(entry => {
        if (entry.time < from || entry.time > to) return;
        if (entry.left !== null) left.set(entry.left, (left.get(entry.left) || 0) + 1);
        if (entry.right !== null) right.set(entry.right, (right.get(entry.right) || 0) + 1);
      });
      return (l, r) => (left.get(l) || 0) + (right.get(r) || 0);
    });
    let total = Array.from({ length: SCORES * SCORES }, (_, state) => { const l = Math.floor(state / SCORES), r = state % SCORES; return possible(l, r) ? seen[0](l, r) : -Infinity; }); const back = [];
    for (let i = 1; i < starts.length; i++) {
      const next = new Array(total.length), from = new Array(total.length), top = total.indexOf(Math.max(...total));
      // A map mostly ends on match point, so starting over is easy there and takes more proof anywhere else.
      let over = -1; total.forEach((value, state) => { if (matchPoint(Math.floor(state / SCORES), state % SCORES) && (over < 0 || value > total[over])) over = state; });
      for (let l = 0; l < SCORES; l++) for (let r = 0; r < SCORES; r++) {
        const state = l * SCORES + r; let best = -Infinity, source = state; if (!possible(l, r)) { next[state] = -Infinity; from[state] = state; continue; }
        const consider = (other, cost) => { if (total[other] - cost > best) { best = total[other] - cost; source = other; } };
        if (l) consider(state - SCORES, 0);
        if (r) consider(state - 1, 0);
        consider(state, 7); // the same round seen twice
        for (let a = 0; a <= 3 && a <= l; a++) for (let b = 0; a + b <= 3 && b <= r; b++) if (a + b > 1) consider(state - a * SCORES - b, 5 * (a + b - 1)); // unreadable rounds in between
        // A new map, also when its first rounds could not be read.
        if (l + r <= 6) { const late = 2.5 * Math.max(0, l + r - 1); consider(top, 12 + late); if (over >= 0) consider(over, 5 + late); }
        next[state] = best + seen[i](l, r) - (decided(l, r) ? 1.5 : 0); from[state] = source;
      }
      back.push(from); total = next;
    }
    let state = total.indexOf(Math.max(...total)); const path = [state];
    for (let i = back.length - 1; i >= 0; i--) path.unshift(state = back[i][state]);
    const rounds = []; let map = 1;
    path.forEach((value, i) => {
      const left = Math.floor(value / SCORES), right = value % SCORES, last = rounds.at(-1), round = { ...starts[i], left, right, map, round: left + right + 1 };
      if (last && last.left === left && last.right === right) { if (round.strength > last.strength) rounds[rounds.length - 1] = round; return; }
      if (last && (round.round <= last.round || round.left < last.left || round.right < last.right)) round.map = ++map;
      rounds.push(round);
    });
    // The final score stays up for a moment with a short countdown. That is no round, unless somebody played on.
    return rounds.filter((round, i) => !decided(round.left, round.right) || rounds[i + 1]?.map === round.map || readings.some(entry => entry.timer > BUY && entry.time > round.start && entry.time < round.start + 60));
  };
  // Where the score of one round gives way to the next.
  const scoreChange = (round, next, readings) => {
    const side = next.left !== round.left ? 'left' : 'right', span = readings.filter(item => item[side] !== null && item.time > round.start && item.time < next.start);
    let best = -1, at = 0;
    for (let i = 0; i <= span.length; i++) {
      const agree = span.reduce((sum, item, index) => sum + (item[side] === (index < i ? round : next)[side] ? 1 : 0), 0);
      if (agree > best) { best = agree; at = i; }
    }
    return { side, from: span[at - 1]?.time ?? round.start, to: span[at]?.time ?? next.start };
  };
  // The last round of a map runs until its scoreboard leaves the screen, not until the next map begins.
  const mapEnd = (round, start, limit, readings) => {
    let end = null, won = null, lower = 0; const sum = round.left + round.right;
    for (const entry of readings) {
      if (entry.time <= start) continue; if (entry.time >= limit || entry.time - (end ?? start) > 30) break;
      if (entry.left !== null && entry.right !== null && entry.left + entry.right < sum) { if (++lower > 4) break; continue; } lower = 0;
      const ahead = (entry.left === round.left + 1 && entry.right === round.right) || (entry.left === round.left && entry.right === round.right + 1); if (ahead) won ??= entry.time; else if (entry.left === round.left && entry.right === round.right) won = null;
      if (entry.timer !== null || entry.left !== null || entry.right !== null) end = entry.time;
    }
    return won ?? end;
  };
  // Reads the scoreboard across the recording, then goes back over the parts where a
  // round could be hiding. Rounds come only from clocks and scores that were read.
  async function detect({ duration, read, signal, progress = () => {}, partial = () => {}, step = 6 }) {
    if (!Number.isFinite(duration) || duration <= 0 || duration > 18000) throw new Error('Choose a recording no longer than five hours.');
    const readings = new Map(); let done = 0, planned = 0, shown = 0;
    const look = async times => {
      const fresh = times.filter(time => time >= 0 && time < duration && !readings.has(time)); fresh.forEach(time => readings.set(time, null));
      await Promise.all(fresh.map(async time => { const value = await read(time); abort(signal); if (value) readings.set(time, { ...value, time }); done++; progress(shown = Math.max(shown, Math.min(.99, done / Math.max(planned, done + 1)))); }));
      return fresh.length;
    };
    const usable = () => [...readings.values()].filter(Boolean).sort((a, b) => a.time - b.time);
    const solve = () => { const list = usable(); return numberRounds(findStarts(list, duration), list); };
    const finish = rounds => {
      const list = usable();
      return rounds.map((item, index) => {
        const next = rounds[index + 1], start = Math.max(0, +item.start.toFixed(2)), limit = next ? next.start : duration;
        const end = item.end ?? (next && next.map === item.map ? scoreChange(item, next, list).to : mapEnd(item, start, limit, list) ?? Math.min(limit, start + 100));
        return { id: 'hud-' + index, map: item.map, round: item.round, start, end: +Math.min(duration, Math.max(end, start + 1)).toFixed(2), confidence: 'low', evidence: item.start < 0 ? 'The recording opens during this round.' : 'Start read from the round clock.', confirmed: false };
      });
    };
    abort(signal); const wide = [], between = [];
    for (let time = 0; time < duration; time += step) (time / step % 2 ? between : wide).push(+time.toFixed(3));
    planned = Math.ceil((wide.length + between.length) * 1.15);
    await look(wide); partial(finish(solve()));
    await look(between); let rounds = solve();
    for (const finer of [2, 1]) {
      const seen = usable().map(item => item.time), times = [];
      const search = (from, to) => { for (let time = Math.ceil(Math.max(0, from) / finer) * finer; time < Math.min(duration, to); time += finer) if (seen.some(other => Math.abs(other - time) <= 20)) times.push(time); };
      rounds.forEach((item, index) => {
        const last = rounds[index - 1];
        if (item.strength < 4) search(item.start - 20, item.start + 30);
        if (last ? item.map !== last.map || item.round - last.round > 1 || item.start - last.start > 200 : item.start > 130) search(last ? last.start + SHORTEST : 0, item.start - SHORTEST);
      });
      const final = rounds.at(-1); if (!final || duration - final.start > 140) search(final ? final.start + SHORTEST : 0, duration);
      planned += times.length; if (!await look(times)) break;
      rounds = solve();
    }
    partial(finish(rounds));
    // Close in on the moment each score changed.
    await Promise.all(rounds.map(async (item, index) => {
      const next = rounds[index + 1]; if (!next || next.map !== item.map) return;
      let { side, from, to } = scoreChange(item, next, usable());
      while (to - from > 1) {
        const middle = +((from + to) / 2).toFixed(3), value = await read(middle); abort(signal);
        if (!value || (value[side] !== item[side] && value[side] !== next[side])) break;
        if (value[side] === next[side]) to = middle; else from = middle;
      }
      item.end = to;
    }));
    progress(1); return finish(rounds);
  }
  let scriptPromise;
  const bounded = (promise, signal, timeout, message) => new Promise((resolve, reject) => {
    const clean = () => { clearTimeout(timer); signal?.removeEventListener('abort', stopped); };
    const stopped = () => { clean(); reject(new DOMException('Analysis stopped.', 'AbortError')); };
    const timer = setTimeout(() => { clean(); reject(new Error(message)); }, timeout);
    if (signal?.aborted) { stopped(); return; }
    signal?.addEventListener('abort', stopped, { once: true });
    promise.then(value => { clean(); resolve(value); }, error => { clean(); reject(error); });
  });
  const load = () => {
    if (window.Tesseract) return Promise.resolve();
    if (scriptPromise) return scriptPromise;
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script'), timer = setTimeout(fail, 30000);
      function fail() { clearTimeout(timer); script.remove(); scriptPromise = null; reject(new Error('The local text reader could not load. Check your connection and try again.')); }
      script.src = 'assets/vendor/tesseract/tesseract.min.js';
      script.onload = () => { clearTimeout(timer); resolve(); }; script.onerror = fail; document.head.appendChild(script);
    });
    return scriptPromise;
  };
  const createReader = async signal => {
    await bounded(load(), signal, 35000, 'The local text reader could not load.'); abort(signal);
    let worker, initializing;
    try {
      initializing = window.Tesseract.createWorker('eng', 1, { errorHandler: () => {},
        workerPath: new URL('assets/vendor/tesseract/', document.baseURI).href + 'worker.min.js',
        corePath: new URL('assets/vendor/tesseract/', document.baseURI).href + 'core',
        langPath: new URL('assets/vendor/tesseract/', document.baseURI).href + 'lang' });
      worker = await bounded(initializing, signal, 90000, 'The local text reader could not start.');
      abort(signal);
      await worker.setParameters({ tessedit_char_whitelist: '0123456789:', tessedit_pageseg_mode: '6' });
    } catch (error) { if (worker) await worker.terminate(); else initializing?.then(value => value.terminate()).catch(() => {}); if (error.name === 'AbortError') throw error; throw new Error('The local text reader could not start. Check your connection and try again.'); }
    return worker;
  };
  // Draws the three boxes as black digits on white, one per line. The image may be
  // just the strip of the frame that holds them, starting at `area`.
  const paint = (canvas, image, frame, boxes, area = { x: 0, y: 0 }) => {
    canvas.width = 420; canvas.height = 240;
    const ctx = canvas.getContext('2d', { willReadFrequently: true }); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 420, 240);
    ['left', 'timer', 'right'].forEach((key, index) => {
      // Whole-pixel placement: a fractional edge blends with the white page and reads as a stray "1".
      const box = boxes[key], height = 52, width = Math.max(1, Math.round(Math.min(360, height * box.width * frame.width / (box.height * frame.height)))), x = Math.round((420 - width) / 2), y = 14 + index * 80;
      ctx.drawImage(image, box.x * frame.width - area.x, box.y * frame.height - area.y, box.width * frame.width, box.height * frame.height, x, y, width, height);
      const pixels = ctx.getImageData(x, y, width, height);
      for (let i = 0; i < pixels.data.length; i += 4) {
        // HUD digits are near-white. Coloured team banners and bright map walls are not.
        const r = pixels.data[i], g = pixels.data[i + 1], b = pixels.data[i + 2];
        const bright = Math.max(r, g, b), spread = bright - Math.min(r, g, b);
        pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = bright >= 205 && spread <= 55 ? 0 : 255;
      }
      ctx.putImageData(pixels, x, y);
    });
    return canvas;
  };
  const frameOf = video => ({ width: video.videoWidth, height: video.videoHeight });
  const crop = (video, boxes) => paint(document.createElement('canvas'), video, frameOf(video), boxes);
  // Copying a video frame out of the graphics card blocks whichever thread does it for
  // tens of milliseconds, so a worker does it and the page stays smooth.
  const createCropper = boxes => {
    const plain = async video => crop(video, boxes);
    if (typeof Worker !== 'function' || typeof OffscreenCanvas !== 'function' || typeof createImageBitmap !== 'function') return { crop: plain, stop() {} };
    let worker, count = 0, broken = false; const waiting = new Map();
    const giveUp = () => { broken = true; waiting.forEach(done => done(null)); waiting.clear(); };
    try { worker = new Worker(new URL('js/hud-frame.js', document.baseURI)); } catch { return { crop: plain, stop() {} }; }
    worker.onmessage = event => { waiting.get(event.data.id)?.(event.data.image); waiting.delete(event.data.id); }; worker.onerror = giveUp;
    const list = Object.values(boxes);
    return {
      async crop(video) {
        if (broken) return plain(video);
        const frame = frameOf(video), x = Math.max(0, Math.floor(Math.min(...list.map(box => box.x)) * frame.width) - 2), y = Math.max(0, Math.floor(Math.min(...list.map(box => box.y)) * frame.height) - 2);
        const right = Math.min(frame.width, Math.ceil(Math.max(...list.map(box => box.x + box.width)) * frame.width) + 2), bottom = Math.min(frame.height, Math.ceil(Math.max(...list.map(box => box.y + box.height)) * frame.height) + 2);
        try {
          const strip = await createImageBitmap(video, x, y, right - x, bottom - y); if (broken) { strip.close(); return plain(video); }
          const image = await new Promise(done => { waiting.set(++count, done); worker.postMessage({ id: count, strip, frame, boxes, area: { x, y } }, [strip]); });
          if (image) return image;
        } catch { broken = true; }
        return plain(video);
      },
      stop() { worker.terminate(); giveUp(); }
    };
  };
  const seek = (video, time, signal) => new Promise((resolve, reject) => {
    abort(signal);
    if (Math.abs(video.currentTime - time) < .001 && video.readyState >= 2) { resolve(); return; }
    const clean = () => { clearTimeout(timer); video.removeEventListener('seeked', done); video.removeEventListener('error', fail); signal?.removeEventListener('abort', stopped); };
    const done = () => { clean(); resolve(); }, fail = () => { clean(); reject(new Error('This recording could not be scanned. Try an MP4 recording.')); }, stopped = () => { clean(); reject(new DOMException('Analysis stopped.', 'AbortError')); };
    const timer = setTimeout(fail, 15000); video.addEventListener('seeked', done, { once: true }); video.addEventListener('error', fail, { once: true }); signal?.addEventListener('abort', stopped, { once: true });
    video.currentTime = time;
  });
  const loadVideo = (src, signal) => new Promise((resolve, reject) => {
    const video = document.createElement('video'); video.muted = true; video.preload = 'auto'; video.src = src;
    const clean = () => { clearTimeout(timer); video.onloadeddata = null; video.onerror = null; signal?.removeEventListener('abort', stopped); };
    const stopped = () => { clean(); reject(new DOMException('Analysis stopped.', 'AbortError')); };
    const timer = setTimeout(() => { clean(); reject(new Error('This recording could not load for scanning.')); }, 15000);
    video.onloadeddata = () => { clean(); resolve(video); }; video.onerror = () => { clean(); reject(new Error('This recording could not load for scanning.')); }; signal?.addEventListener('abort', stopped, { once: true });
  });
  // Two readers share the work, each with its own copy of the video. While the player
  // is running only one works, so playback keeps the machine to itself.
  async function scan({ src, duration, boxes, signal, progress = () => {}, partial = () => {}, busy = () => false, readers }) {
    boxes = regions(boxes); abort(signal);
    const cores = (typeof navigator === 'object' && navigator.hardwareConcurrency) || 4;
    const count = Math.max(1, Math.min(4, readers || (cores >= 6 ? 2 : 1)));
    const videos = [], workers = [], cropper = createCropper(boxes);
    const stopAll = () => { workers.forEach(worker => worker.terminate().catch(() => {})); };
    signal?.addEventListener('abort', stopAll, { once: true });
    try {
      videos.push(...await Promise.all(Array.from({ length: count }, () => loadVideo(src, signal))));
      // The first reader downloads the text model; the rest then start from the cache.
      workers.push(await createReader(signal));
      const extra = await Promise.allSettled(Array.from({ length: count - 1 }, () => createReader(signal)));
      extra.forEach(result => { if (result.status === 'fulfilled') workers.push(result.value); });
      abort(signal);
      const queue = [], idle = workers.map((worker, index) => ({ worker, video: videos[index] })); let running = 0;
      const pump = () => {
        while (idle.length && queue.length && !(running && busy())) {
          const reader = idle.pop(), task = queue.shift(); running++;
          (async () => {
            try {
              while (document.hidden) { abort(signal); await new Promise(resolve => setTimeout(resolve, 250)); }
              await seek(reader.video, task.time, signal); abort(signal);
              const image = await cropper.crop(reader.video); abort(signal);
              let result; try { result = await bounded(reader.worker.recognize(image), signal, 20000, 'The local text reader stopped.'); } catch { abort(signal); throw new Error('The local text reader stopped. Try again.'); }
              task.resolve(parse(result.data));
            } catch (error) { task.reject(error); }
            finally { running--; idle.push(reader); pump(); }
          })();
        }
      };
      const read = time => new Promise((resolve, reject) => { queue.push({ time, resolve, reject }); pump(); });
      return await detect({ duration, signal, progress, partial, read });
    } finally {
      signal?.removeEventListener('abort', stopAll); cropper.stop();
      await Promise.all(workers.map(worker => worker.terminate().catch(() => {})));
      videos.forEach(video => { video.removeAttribute('src'); video.load(); });
    }
  }
  return Object.freeze({ defaults, regions, parse, detect, crop, paint, createReader, scan });
});
