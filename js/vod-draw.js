// Drawing layer for the VOD review room. Shapes are stored against a moment in
// the video, in whole units of 1/10000 of the picture, so they land on the same
// spot at any window size and in saved frames.
(() => {
  'use strict';
  const { COLORS } = window.KixotVodCore;
  const UNIT = 10000, HOLD = 1.2, FADE = .3, NEAR = .02, MAX_POINTS = 600;
  const WIDTHS = [.0026, .0048, .0085], FONTS = [.02, .03, .044];
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  // Drawn at twice the size of the screen, so lines stay clean at any angle.
  const sharp = (w, h) => Math.max(1, Math.min(Math.max(2, devicePixelRatio || 1), 4096 / Math.max(w, h)));
  const strokeWidth = (item, w) => Math.max(1.5, WIDTHS[item.size - 1] * w);
  const fontSize = (size, w) => Math.max(10, FONTS[size - 1] * w);
  const setFont = (ctx, item, w) => { ctx.font = '700 ' + fontSize(item.size, w) + 'px Consolas, "Courier New", monospace'; ctx.textBaseline = 'top'; };

  // A hand shakes and a mouse moves in steps. The stroke is spread out evenly, its wobble averaged away, and its ends kept.
  const curves = new WeakMap(), STEP = 5, SOFT = [.06, .1, .14, .16, .14, .1, .06].map((k, i, all) => k / all.reduce((a, b) => a + b, 0));
  const smooth = (item, shape) => {
    const p = item.points, kept = curves.get(item); if (kept && kept.n === p.length && kept.x === p.at(-2) && kept.y === p.at(-1)) return kept.line;
    const raw = []; for (let i = 0; i < p.length; i += 2) { const point = [p[i] / 10, p[i + 1] / 10 * shape]; if (!raw.length || Math.hypot(point[0] - raw.at(-1)[0], point[1] - raw.at(-1)[1]) > .3) raw.push(point); }
    let line = [raw[0]], left = STEP; for (let i = 1; i < raw.length; i++) { let [ax, ay] = raw[i - 1]; const [bx, by] = raw[i]; let far = Math.hypot(bx - ax, by - ay); while (far >= left) { const k = left / far; ax += (bx - ax) * k; ay += (by - ay) * k; line.push([ax, ay]); far -= left; left = STEP; } left -= far; } if (raw.length > 1) line.push(raw.at(-1));
    if (line.length > 3) for (let round = 0; round < 3; round++) line = line.map((point, i) => { const reach = Math.min(3, i, line.length - 1 - i); if (!reach) return point; let x = 0, y = 0, all = 0; for (let j = -reach; j <= reach; j++) { const k = SOFT[j + 3]; x += line[i + j][0] * k; y += line[i + j][1] * k; all += k; } return [x / all, y / all]; });
    line = line.map(([x, y]) => [x * 10, y * 10 / shape]); curves.set(item, { n: p.length, x: p.at(-2), y: p.at(-1), line }); return line;
  };
  const trace = (ctx, item, w, h) => {
    const p = item.points, x = index => p[index * 2] / UNIT * w, y = index => p[index * 2 + 1] / UNIT * h, last = p.length / 2 - 1;
    ctx.beginPath();
    if (item.tool === 'pen') {
      const line = smooth(item, h / w), X = i => line[i][0] / UNIT * w, Y = i => line[i][1] / UNIT * h, end = line.length - 1; ctx.moveTo(X(0), Y(0));
      for (let i = 1; i < end; i++) ctx.quadraticCurveTo(X(i), Y(i), (X(i) + X(i + 1)) / 2, (Y(i) + Y(i + 1)) / 2);
      ctx.lineTo(X(end), Y(end));
    } else if (item.tool === 'box') ctx.rect(Math.min(x(0), x(1)), Math.min(y(0), y(1)), Math.abs(x(1) - x(0)), Math.abs(y(1) - y(0)));
    else if (item.tool === 'circle') ctx.ellipse((x(0) + x(1)) / 2, (y(0) + y(1)) / 2, Math.abs(x(1) - x(0)) / 2, Math.abs(y(1) - y(0)) / 2, 0, 0, Math.PI * 2);
    else {
      ctx.moveTo(x(0), y(0)); ctx.lineTo(x(1), y(1));
      if (item.tool === 'arrow') {
        const angle = Math.atan2(y(1) - y(0), x(1) - x(0)), head = Math.min(Math.hypot(x(1) - x(0), y(1) - y(0)) * .6, Math.max(12, strokeWidth(item, w) * 4.5));
        for (const side of [-1, 1]) { ctx.moveTo(x(1), y(1)); ctx.lineTo(x(1) - Math.cos(angle + side * .5) * head, y(1) - Math.sin(angle + side * .5) * head); }
      }
    }
  };
  const paintItem = (ctx, item, w, h, alpha = 1) => {
    const width = strokeWidth(item, w);
    ctx.save(); ctx.globalAlpha = alpha; ctx.lineCap = ctx.lineJoin = 'round';
    if (item.tool === 'text') {
      setFont(ctx, item, w); const x = item.points[0] / UNIT * w, y = item.points[1] / UNIT * h;
      ctx.fillStyle = COLORS[item.color]; ctx.fillText(item.text, x, y);
    } else {
      trace(ctx, item, w, h);
      ctx.lineWidth = width; ctx.strokeStyle = COLORS[item.color]; ctx.stroke();
    }
    ctx.restore();
  };
  // Tags in a saved picture look the way they do on the video.
  const paintLabel = (ctx, label, w, h) => {
    const x = label.x / UNIT * w, y = label.y / UNIT * h, r = Math.max(6, w * .0055), size = Math.max(12, w * .0115), gap = r * 2.6;
    ctx.save(); ctx.font = '700 ' + size + 'px Consolas, "Courier New", monospace'; ctx.textBaseline = 'middle';
    const width = ctx.measureText(label.text).width + size * 1.2, left = x + gap + width > w ? Math.max(0, x - gap - width) : x + gap, top = clamp(y - size, 0, h - size * 2);
    ctx.fillStyle = 'rgba(12,12,12,.86)'; ctx.beginPath(); ctx.roundRect(left, top, width, size * 2, size * .7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillText(label.text, left + size * .6, top + size);
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  };
  const toSegment = (px, py, ax, ay, bx, by) => {
    const dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy, k = length ? clamp(((px - ax) * dx + (py - ay) * dy) / length, 0, 1) : 0;
    return Math.hypot(px - ax - dx * k, py - ay - dy * k);
  };
  const outline = (item, w, h) => {
    const p = item.points.map((value, index) => value / UNIT * (index % 2 ? h : w));
    if (item.tool === 'box') return [[p[0], p[1]], [p[2], p[1]], [p[2], p[3]], [p[0], p[3]], [p[0], p[1]]];
    if (item.tool === 'circle') return Array.from({ length: 41 }, (_, i) => [(p[0] + p[2]) / 2 + Math.cos(i / 40 * Math.PI * 2) * (p[2] - p[0]) / 2, (p[1] + p[3]) / 2 + Math.sin(i / 40 * Math.PI * 2) * (p[3] - p[1]) / 2]);
    return Array.from({ length: p.length / 2 }, (_, i) => [p[i * 2], p[i * 2 + 1]]);
  };
  const touches = (ctx, item, x, y, w, h) => {
    if (item.tool === 'text') {
      ctx.save(); setFont(ctx, item, w); const width = ctx.measureText(item.text).width; ctx.restore();
      const left = item.points[0] / UNIT * w, top = item.points[1] / UNIT * h;
      return x > left - 8 && x < left + width + 8 && y > top - 8 && y < top + fontSize(item.size, w) + 8;
    }
    const line = outline(item, w, h), reach = 10 + strokeWidth(item, w) / 2;
    return line.some((point, index) => index ? toSegment(x, y, ...line[index - 1], ...point) <= reach : Math.hypot(x - point[0], y - point[1]) <= reach);
  };
  const groups = items => {
    const list = [];
    [...items].sort((a, b) => a.time - b.time).forEach(item => {
      const group = list.at(-1);
      if (group && item.time - group.time <= NEAR) group.items.push(item); else list.push({ time: item.time, items: [item] });
    });
    return list;
  };

  // options: canvas, holder, items(), time(), playing(), begin(), change(next, time), uid(), shown(group)
  const create = options => {
    const { canvas, holder } = options, ctx = canvas.getContext('2d');
    let tool = 'pointer', color = 0, size = 2, live = null, pointer = null, wiped = null, hover = null, editor = null, kept = null, from = null, painted = '';
    const box = () => ({ w: canvas.clientWidth || 1, h: canvas.clientHeight || 1 });
    const drawing = () => tool !== 'pointer';
    // A drawing belongs to its own frame, so it leaves as soon as the video plays on.
    // Playing up to it from earlier flashes it, and pausing then keeps it up.
    const visible = () => {
      const time = options.time(); if (time === null) return null;
      const list = groups(options.items());
      if (options.playing()) {
        if (from === null) from = time;
        const group = list.filter(entry => entry.time > from + NEAR && entry.time <= time + NEAR && time < entry.time + HOLD).at(-1);
        kept = group ? group.time : null;
        return group ? { ...group, alpha: clamp((group.time + HOLD - time) / FADE, 0, 1) } : null;
      }
      from = null;
      const exact = list.find(entry => Math.abs(entry.time - time) <= NEAR) || (kept !== null && list.find(entry => Math.abs(entry.time - kept) <= NEAR));
      return exact ? { ...exact, alpha: 1 } : null;
    };
    const paint = (target, w, h, plain) => {
      const group = visible();
      group?.items.forEach(item => { if (!wiped?.has(item.id)) paintItem(target, item, w, h, group.alpha * (!plain && item.id === hover ? .35 : 1)); });
      if (live && !plain) paintItem(target, live, w, h);
      return group;
    };
    const refresh = force => {
      const { w, h } = box(), scale = sharp(w, h), width = Math.round(w * scale), height = Math.round(h * scale);
      const group = visible(), signature = [width, height, group?.time, group?.alpha, group?.items.length].join();
      if (!force && !live && signature === painted) return;
      painted = signature; options.shown(live ? null : group);
      if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
      ctx.setTransform(scale, 0, 0, scale, 0, 0); ctx.clearRect(0, 0, w, h); paint(ctx, w, h);
    };
    const spot = event => { const rect = canvas.getBoundingClientRect(); return [clamp((event.clientX - rect.left) / rect.width, 0, 1), clamp((event.clientY - rect.top) / rect.height, 0, 1)]; };
    const units = ([x, y]) => [Math.round(x * UNIT), Math.round(y * UNIT)];
    // Strokes made on one paused frame share its exact time, so they stay one picture.
    const moment = () => { const time = options.time(); return options.items().find(item => Math.abs(item.time - time) <= NEAR)?.time ?? time; };
    const add = item => { kept = null; options.change([...options.items(), item], item.time); };
    const closeEditor = keep => {
      if (!editor) return; const { input, item } = editor; editor = null;
      const text = input.value.replace(/\s+/g, ' ').trim().slice(0, 120); input.remove();
      if (keep && text) add({ ...item, text });
    };
    const openEditor = point => {
      const input = document.createElement('input'), { w, h } = box(), item = { id: options.uid(), time: moment(), tool: 'text', color, size, points: units(point) };
      input.type = 'text'; input.maxLength = 120; input.className = 'vod-draw-text'; input.setAttribute('aria-label', 'Text on the video'); input.placeholder = 'type, then Enter';
      input.style.left = point[0] * 100 + '%'; input.style.top = point[1] * 100 + '%'; input.style.maxWidth = Math.max(90, (1 - point[0]) * w) + 'px'; input.style.color = COLORS[color]; input.style.fontSize = Math.max(16, fontSize(size, w)) + 'px';
      if (point[1] * h > h - 40) input.style.transform = 'translateY(-100%)';
      input.addEventListener('keydown', event => { event.stopPropagation(); if (event.key === 'Enter') closeEditor(true); if (event.key === 'Escape') closeEditor(false); });
      input.addEventListener('blur', () => closeEditor(true));
      holder.appendChild(input); editor = { input, item }; input.focus({ preventScroll: true });
    };
    const under = event => {
      const { w, h } = box(), [x, y] = spot(event);
      return visible()?.items.filter(item => !wiped?.has(item.id) && touches(ctx, item, x * w, y * h, w, h)).at(-1);
    };
    // Shift keeps circles round, boxes square and lines on 45 degree steps.
    const constrain = (start, end) => {
      const { w, h } = box(); let dx = (end[0] - start[0]) * w, dy = (end[1] - start[1]) * h;
      if (tool === 'line' || tool === 'arrow') { const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI / 4, length = Math.hypot(dx, dy); dx = Math.cos(angle) * length; dy = Math.sin(angle) * length; }
      else { const side = Math.max(Math.abs(dx), Math.abs(dy)); dx = side * (Math.sign(dx) || 1); dy = side * (Math.sign(dy) || 1); }
      return [clamp(start[0] + dx / w, 0, 1), clamp(start[1] + dy / h, 0, 1)];
    };
    const drop = () => { pointer = null; live = null; wiped = null; hover = null; refresh(true); };
    canvas.addEventListener('pointerdown', event => {
      if (!drawing() || event.button !== 0 || pointer !== null) return;
      event.preventDefault();
      if (editor) { closeEditor(true); return; }
      if (!options.begin()) return;
      if (tool === 'text') { openEditor(spot(event)); return; }
      pointer = event.pointerId; canvas.setPointerCapture(pointer);
      if (tool === 'eraser') { wiped = new Set(); const item = under(event); if (item) wiped.add(item.id); refresh(true); return; }
      kept = null;
      const start = spot(event), at = units(start);
      live = { id: options.uid(), time: moment(), tool, color, size, points: [...at, ...at], start };
      refresh(true);
    });
    canvas.addEventListener('pointermove', event => {
      if (tool === 'eraser' && pointer === null) { const id = under(event)?.id ?? null; if (id !== hover) { hover = id; refresh(true); } return; }
      if (pointer !== event.pointerId) return;
      const steps = event.getCoalescedEvents?.() || []; if (!steps.length) steps.push(event);
      if (tool === 'eraser') { for (const step of steps) { const item = under(step); if (item) wiped.add(item.id); } refresh(true); return; }
      if (!live) return;
      if (tool === 'pen') {
        const { w, h } = box();
        for (const step of steps) {
          const [x, y] = units(spot(step)), p = live.points;
          if (Math.hypot((x - p.at(-2)) / UNIT * w, (y - p.at(-1)) / UNIT * h) >= 1.2) p.push(x, y);
        }
        if (live.points.length > MAX_POINTS * 2) live.points = live.points.filter((_, index, all) => (index >> 1) % 2 === 0 || index >= all.length - 2);
      } else {
        const end = spot(event); live.points = [...live.points.slice(0, 2), ...units(event.shiftKey ? constrain(live.start, end) : end)];
      }
      refresh(true);
    });
    canvas.addEventListener('pointerup', event => {
      if (pointer !== event.pointerId) return;
      if (tool === 'eraser') {
        const gone = wiped, time = visible()?.time; drop();
        if (gone.size) options.change(options.items().filter(item => !gone.has(item.id)), time);
        return;
      }
      const item = live, { w, h } = box(); drop(); if (!item) return;
      delete item.start; const p = item.points;
      if (item.tool !== 'pen' && Math.hypot((p[2] - p[0]) / UNIT * w, (p[3] - p[1]) / UNIT * h) < 6) return;
      add(item);
    });
    canvas.addEventListener('pointercancel', event => { if (pointer === event.pointerId) drop(); });
    canvas.addEventListener('pointerleave', () => { if (hover && pointer === null) { hover = null; refresh(true); } });
    canvas.addEventListener('contextmenu', event => { if (drawing()) event.preventDefault(); });
    return Object.freeze({
      refresh, visible,
      setTool(next) { closeEditor(true); drop(); tool = next; canvas.classList.toggle('is-drawing', drawing()); canvas.classList.toggle('is-erasing', tool === 'eraser'); },
      setStyle(next) { if (next.color !== undefined) color = next.color; if (next.size !== undefined) size = next.size; },
      // A jump shows only what was drawn on that exact frame.
      jumped() { kept = from = null; },
      reset() { closeEditor(false); kept = from = null; drop(); },
      frame(target, w, h, labels = []) { paint(target, w, h, true); labels.forEach(label => paintLabel(target, label, w, h)); }
    });
  };
  window.KixotVodDraw = Object.freeze({ create, groups });
})();
