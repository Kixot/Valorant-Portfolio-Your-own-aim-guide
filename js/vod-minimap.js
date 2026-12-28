(function (scope) {
  'use strict';
  // Reads who and what is on the minimap in one frame of a recording. Everything is worked out on this device from
  // colours and shapes. My team is always teal and I am always white. Opponents are red, purple or yellow, whichever
  // the player picked for enemies in the game (both colour-blind yellows are read as yellow).
  // Positions come out in 1/10000 of the square around the minimap, the same units the board uses.
  const SIZE = 400, UNIT = 10000, EDGE = 191 / 200;
  // Where the minimap can sit, as shares of the picture. It hangs in the top left corner and players can resize it.
  // A 4:3 game stretched to a wide picture makes it wider too.
  const places = (width, height) => {
    const shape = width / height, stretch = shape > 1.5 ? [1, shape / (4 / 3)] : [1], list = [];
    for (const size of [1, .92, 1.1, .84, 1.2, .76]) for (const wide of stretch) list.push({ size, wide, shape, x: (.0145 + .177 * size) * wide / shape, y: .033 + .177 * size, w: .1852 * size * wide / shape, h: .1852 * size });
    return list;
  };
  const TURNS = 32, turn = r => Array.from({ length: TURNS }, (_, i) => [Math.round(Math.cos(i / TURNS * Math.PI * 2) * r), Math.round(Math.sin(i / TURNS * Math.PI * 2) * r)]);
  const disc = r => { const list = []; for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) list.push([x, y]); return list; };
  const RING = [7, 8].map(turn), RIM = [5, 6].flatMap(turn), NEAR = [10, 11].flatMap(turn), LIP = [9, 10].flatMap(turn), FAR = turn(13), CORE = disc(4), BODY = disc(8), STEPS = [7, 9, 10, 11, 12, 14].map(turn);
  const TEAL = 1, WHITE = 2, RED = 3, YELLOW = 4, PURPLE = 5, BLACK = 6, SMOKE = 7, FLOOR = 8, SITE = 9;
  const kind = (r, g, b) => {
    const high = Math.max(r, g, b), low = Math.min(r, g, b), spread = high - low;
    if (low > 204) return WHITE;
    if (spread > 44 && high > 118 && spread / high > .27) {
      const hue = (high === r ? (g - b) / spread + (g < b ? 6 : 0) : high === g ? (b - r) / spread + 2 : (r - g) / spread + 4) * 60;
      if (hue >= 155 && hue <= 188) return TEAL;
      if (spread / high < .4) return 0;
      if (hue >= 36 && hue <= 68) return high > 128 ? YELLOW : 0;
      if (hue <= 16 || hue >= 338) return high > 145 ? RED : 0;
      if (hue >= 268 && hue <= 318) return high > 130 ? PURPLE : 0;
    }
    if (spread < 16 && ((high > 104 && high < 134) || (high > 158 && high < 212))) return FLOOR; // one flat grey, lighter where someone looks
    if (r > 120 && g > 115 && r - b > 20 && Math.abs(r - g) < 16) return SITE;
    if (high < 50 || (high < 80 && r === high && g < 26 && b < 26)) return BLACK;
    if (spread < 14 && high < 92) return SMOKE;
    return 0;
  };
  // `brief` leaves out my team, when they are looked for by face anyway.
  const read = (data, brief = false) => {
    const map = new Uint8Array(SIZE * SIZE), light = new Uint8Array(SIZE * SIZE), limit = (SIZE / 2 * EDGE - 5) ** 2, on = {};
    for (let i = 0; i < map.length; i++) { const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2], v = map[i] = kind(r, g, b); light[i] = (r * 3 + g * 6 + b) / 10; if (v && v <= PURPLE) (on[v] ||= []).push(i); }
    const at = (x, y) => x < 0 || y < 0 || x >= SIZE || y >= SIZE ? 0 : map[y * SIZE + x], inside = (x, y) => x > 15 && y > 15 && x < SIZE - 16 && y < SIZE - 16 && (x - SIZE / 2) ** 2 + (y - SIZE / 2) ** 2 < limit;
    // Away from the edge nothing has to be checked for being outside, and the steps can come from a flat list.
    const share = (list, x, y, a, b) => { let n = 0; if (x > 19 && y > 19 && x < SIZE - 20 && y < SIZE - 20) { const step = list.step ||= flatly(list).step, from = y * SIZE + x; for (let k = 0; k < step.length; k++) { const v = map[from + step[k]]; if (v === a || v === b) n++; } return n / list.length; } for (const [dx, dy] of list) { const v = at(x + dx, y + dy); if (v === a || v === b) n++; } return n / list.length; };
    const around = (x, y, what) => { let n = 0; for (let i = 0; i < TURNS; i++) if (RING.some(list => at(x + list[i][0], y + list[i][1]) === what)) n++; return n / TURNS; };
    const sectors = (x, y, what) => { let n = 0; for (let side = 0; side < 8; side++) if ([0, 1, 2, 3].some(step => RING.some(list => { const [dx, dy] = list[side * 4 + step]; return at(x + dx, y + dy) === what; }))) n++; return n; };
    const ground = (list, x, y) => share(list, x, y, FLOOR, SITE);
    // A face is never flat, so this tells a portrait from a plain dot or an empty circle.
    const busy = (x, y) => { let sum = 0, square = 0; for (const [dx, dy] of CORE) { const v = light[(y + dy) * SIZE + x + dx]; sum += v; square += v * v; } return Math.sqrt(square / CORE.length - (sum / CORE.length) ** 2); };
    // The best places first, each at least `apart` from the ones before it. Equal neighbours are averaged.
    const peaks = (found, apart) => {
      const list = []; found.sort((a, b) => b.score - a.score);
      for (const item of found) { const near = list.find(other => Math.hypot(other.x - item.x, other.y - item.y) < apart); if (!near) list.push({ ...item, all: [item] }); else if (item.score > near.score - .04 && Math.hypot(near.x - item.x, near.y - item.y) < 3) near.all.push(item); }
      return list.map(({ all, score }) => ({ score, x: all.reduce((sum, item) => sum + item.x, 0) / all.length, y: all.reduce((sum, item) => sum + item.y, 0) / all.length }));
    };
    // Every coloured pixel votes for the middles it could belong to, so only a few places need a proper look.
    const ringed = (what, least, apart) => {
      const votes = new Uint16Array(SIZE * SIZE), found = []; if ((on[what]?.length || 0) > 9000) return found;
      for (const i of on[what] || []) { const px = i % SIZE, py = i / SIZE | 0; for (const list of RING) for (const [dx, dy] of list) { const x = px + dx, y = py + dy; if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) votes[y * SIZE + x]++; } }
      for (let i = 0; i < votes.length; i++) if (votes[i] >= 18) { const x = i % SIZE, y = i / SIZE | 0; if (!inside(x, y)) continue; const score = around(x, y, what); if (score >= least && share(CORE, x, y, what) < .4 && share(CORE, x, y, FLOOR, SITE) < .5 && ground(NEAR, x, y) >= .24 && share(NEAR, x, y, FLOOR) > .12 && sectors(x, y, what) >= 5 && busy(x, y) > 14) found.push({ x, y, score }); }
      return peaks(found, apart).filter(({ x, y }) => y > 40 || x < 130); // the score bar
    };
    const scan = (test, apart) => { const found = []; for (let y = 16; y < SIZE - 16; y++) for (let x = 16; x < SIZE - 16; x++) if (inside(x, y)) { const score = test(x, y); if (score) found.push({ x, y, score }); } return peaks(found, apart); };
    // Icons sit on a navy disc. Gaps in the floor are as dark, but brown or black.
    const navy = (x, y) => { let sum = 0, n = 0; for (const [dx, dy] of RIM) if (at(x + dx, y + dy) === BLACK) { const p = ((y + dy) * SIZE + x + dx) * 4; sum += data[p + 2] - data[p]; n++; } return n > 0 && sum / n > 7; };
    const badge = glyph => scan((x, y) => { if ((at(x, y - 6) === BLACK) + (at(x, y + 6) === BLACK) + (at(x - 6, y) === BLACK) + (at(x + 6, y) === BLACK) < 2) return 0; const rim = share(RIM, x, y, BLACK); const lip = share(LIP, x, y, BLACK); return rim >= (navy(x, y) ? .64 : lip < .3 ? .66 : 2) && share(CORE, x, y, glyph) > .16 && lip < .45 && ground(FAR, x, y) > .25 ? rim : 0; }, 10);
    // Touching pixels of the same colours, as boxes.
    const blobs = colours => {
      const seen = new Uint8Array(SIZE * SIZE), list = [];
      for (const what of colours) for (const start of on[what] || []) { if (seen[start]) continue; seen[start] = 1; const todo = [start], all = []; while (todo.length && all.length < 600) { const i = todo.pop(), x = i % SIZE, y = i / SIZE | 0; all.push(i); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (at(x + dx, y + dy) === what && !seen[i + dy * SIZE + dx]) { seen[i + dy * SIZE + dx] = 1; todo.push(i + dy * SIZE + dx); } } const xs = all.map(i => i % SIZE), ys = all.map(i => i / SIZE | 0), x = Math.min(...xs), y = Math.min(...ys); list.push({ x, y, w: Math.max(...xs) - x + 1, h: Math.max(...ys) - y + 1, n: all.length, all }); }
      return list;
    };
    // View cones and site letters are pale all through. A portrait is not, and mostly has a warm face in it.
    const mine = () => ringed(WHITE, .55, 7).filter(({ x, y }) => y > 64 || x < 200).map(item => { const x = Math.round(item.x), y = Math.round(item.y); let pale = 0, warm = 0; for (const [dx, dy] of CORE) { const p = ((y + dy) * SIZE + x + dx) * 4; if (Math.min(data[p], data[p + 1], data[p + 2]) > 170) pale++; if (data[p] - data[p + 2] > 24) warm++; } return { ...item, pale: pale / CORE.length, warm: warm / CORE.length }; })
      .filter(({ score, pale, warm }) => pale < .25 && (score >= .62 || warm > .4)).sort((a, b) => b.score + b.warm * .15 - a.score - a.warm * .15).slice(0, 1);
    // The spike is a yellow or orange triangle around a dark ring. Doors are the same yellow, but plain bars.
    const spikes = [], tried = new Uint8Array(SIZE * SIZE);
    const large = new Uint8Array(SIZE * SIZE); for (const { w, h, all } of blobs([YELLOW])) if (Math.max(w, h) > 22) for (const i of all) large[i] = 1;
    for (const i of on[YELLOW] || []) { if (large[i]) continue; const x = i % SIZE, y = i / SIZE | 0; if (!inside(x, y)) continue; for (const [dx, dy] of CORE) { const cx = x + dx, cy = y + dy; if ((cx + cy) % 2 || tried[cy * SIZE + cx]) continue; tried[cy * SIZE + cx] = 1; const body = share(SEVEN, cx, cy, YELLOW), rim = share(OUTER, cx, cy, YELLOW); if (body < .3 || body > .8 || rim < .22) continue; let dark = 0; for (const [ax, ay] of HOOP) if (light[(cy + ay) * SIZE + cx + ax] < 118 && at(cx + ax, cy + ay) !== YELLOW) dark++; dark /= HOOP.length;
      // Yellow has to be on most sides of it, which a door never is.
      let sides = 0; for (let side = 0; side < 8; side++) if ([0, 1, 2, 3].some(step => OUTER.slice(side * 4 + step, side * 4 + step + 1).concat(OUTER.slice(32 + side * 4 + step, 33 + side * 4 + step)).some(([ax, ay]) => at(cx + ax, cy + ay) === YELLOW))) sides++;
      // Its yellow is also deeper than a door's, with next to no blue in it.
      let deep = 0; for (const [ax, ay] of SEVEN) { const p = ((cy + ay) * SIZE + cx + ax) * 4; if (data[p] > 120 && data[p + 1] > 80 && data[p + 2] < data[p] * .19) deep++; }
      if (dark > .4 && sides >= 5 && deep >= 9 && ground(FAR, cx, cy) > .2) spikes.push({ x: cx, y: cy, score: dark + rim + deep / 100 }); } }
    // It has a dark ring inside it. A door is yellow all through, and a circle around some utility runs on past both sides.
    const isSpike = ({ x, y }) => {
      const cx = Math.round(x), cy = Math.round(y), shade = (a, b) => { const p = ((cy + b) * SIZE + cx + a) * 4, r = data[p], g = data[p + 1], l = data[p + 2]; return r > 130 && g > 90 && l < r * .5 && r - g < 90 ? 1 : r * .3 + g * .6 + l * .1 < 105 ? 2 : 0; };
      let dark = 0, n = 0, past = 0, full = 0; for (const [a, b] of [...SEVEN, ...OUTER]) if (shade(a, b) === 1) full++; if (full < (SEVEN.length + OUTER.length) * .3) return false; for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) { const r = Math.hypot(a, b); if (r >= 1.6 && r <= 4.4) { n++; if (shade(a, b) === 2) dark++; } }
      for (let i = 0; i < 12; i++) { const angle = i / 12 * Math.PI, far = side => [10, 12, 14].filter(r => [-.12, 0, .12].some(turn => shade(Math.round(Math.cos(angle + turn) * r * side), Math.round(Math.sin(angle + turn) * r * side)) === 1)).length; if (far(1) >= 2 && far(-1) >= 2) past++; } return dark / n > .1 && !past;
    };
    const bomb = peaks(spikes, 14).filter(isSpike).slice(0, 1);
    // Someone who died leaves an X, with an arm in every corner. Red scenery fills everything around it.
    const crossed = (cx, cy) => { const red = []; for (let b = -8; b <= 8; b++) for (let a = -8; a <= 8; a++) { const what = at(cx + a, cy + b), p = ((cy + b) * SIZE + cx + a) * 4; if (what === RED || what === YELLOW || what === PURPLE || (data[p] > 150 && data[p] - data[p + 2] > 50 && data[p] - data[p + 1] > 35)) red.push([a, b]); } if (red.length > 85) return true; const mx = red.reduce((sum, [a]) => sum + a, 0) / red.length, my = red.reduce((sum, [, b]) => sum + b, 0) / red.length, corner = [0, 0, 0, 0]; for (const [a, b] of red) if (Math.abs(a - mx) >= 1.5 && Math.abs(b - my) >= 1.5) corner[(a > mx ? 1 : 0) + (b > my ? 2 : 0)]++; return corner.every(n => n >= 3); };
    // Where an opponent was last seen: a small question mark in their colour.
    const marks = blobs([RED, YELLOW, PURPLE]).filter(({ x, y, w, h, n }) => inside(x + w / 2, y + h / 2) && w >= 3 && w <= 7 && h >= 4 && h <= 10 && h >= w && n / (w * h) < .72 && ground(NEAR, Math.round(x + w / 2), Math.round(y + h / 2)) > .6).filter(({ y, h, all }) => { const top = all.filter(i => (i / SIZE | 0) < y + h / 2).length; return all.length < 32 || all.length - top < top * .75; }).filter(({ x, y, w, h, all }) => { if (!question(light, x + (w >> 1), y, h) || crossed(x + (w >> 1), y + (h >> 1))) return false; const sum = channel => all.reduce((total, i) => total + data[i * 4 + channel], 0); return !(sum(1) > sum(0) * 1.015 && sum(2) > sum(1) * .5); }); // The yellow of a spawn barrier is greener and paler than theirs.
    return { team: brief ? [] : ringed(TEAL, .48, 7), me: brief ? [] : mine(), foes: peaks([RED, YELLOW, PURPLE].flatMap(what => ringed(what, .5, 7)), 7).filter(foe => !bomb.some(({ x, y }) => Math.hypot(x - foe.x, y - foe.y) < 8)), last: marks.map(({ x, y, w, h }) => ({ x: x + w / 2, y: y + h / 2, score: 1 })), spike: bomb, smokes: scan(smoke, 14), gadgets: badge(WHITE), theirs: badge(RED) };
    function loud(x, y) { const i = (y * SIZE + x) * 4, high = Math.max(data[i], data[i + 1], data[i + 2]); return high > 95 && high - Math.min(data[i], data[i + 1], data[i + 2]) > 48; }
    // A smoke is an even dark disc that meets the floor directly. Everything else that dark has a white outline.
    function smoke(x, y) {
      const middle = map[y * SIZE + x], marked = middle === RED || middle === YELLOW; if ((middle !== SMOKE && !marked) || at(x - 5, y) !== SMOKE && at(x + 5, y) !== SMOKE) return 0; let body = share(BODY, x, y, SMOKE, BLACK), known = TURNS; const hidden = body < .78; if (body < .3) return 0;
      // The X of someone who died, or the spike, can lie on it. What is under that is not known, so the rest has to be right.
      if (hidden) { let over = 0, dim = 0; for (const [dx, dy] of BODY) if (loud(x + dx, y + dy)) over++; else { const i = ((y + dy) * SIZE + x + dx) * 4, high = Math.max(data[i], data[i + 1], data[i + 2]); if (high < 103 && high - Math.min(data[i], data[i + 1], data[i + 2]) < 26) dim++; } over /= BODY.length; body = dim / BODY.length / (1 - over); if (over < .06 || over > .45 || body < .86) return 0; } else if (marked) return 0;
      let clean = 0, lined = 0; for (let i = 0; i < TURNS; i++) { if (hidden && STEPS.some(list => loud(x + list[i][0], y + list[i][1]))) { known--; continue; } const [near, ...rest] = STEPS.map(list => light[(y + list[i][1]) * SIZE + x + list[i][0]]), end = rest.pop(); if (near < 100 && end > 100) { if (Math.max(...rest) > end + 26) lined++; else clean++; } } if (known < TURNS * .45) return 0; clean /= known; lined /= known; if (clean < .25 || lined > .4) return 0;
      // It is drawn as fine dots. Heavy compression can blur those, and then the edge has to be nearly perfect.
      let dots = 0, n = 0; for (const [dx, dy] of SEVEN) if (at(x + dx, y + dy) === SMOKE && at(x + dx + 1, y + dy) === SMOKE) { const i = (y + dy) * SIZE + x + dx; n++; if (Math.abs(light[i] - light[i + 1]) > 2) dots++; } dots /= n || 1;
      return clean > .7 && lined < .1 || clean > .54 && lined < .15 && dots > .3 || clean > .39 && lined < .14 && body > .86 && dots > .55 ? body + clean + dots - (hidden ? 1.2 : 0) : 0;
    }
  };
  const DOT = disc(1), HOOP = turn(3), SEVEN = disc(6), OUTER = [5, 6].flatMap(turn);
  // A hook on top, then a gap, then a dot below it.
  const question = (light, x, y, h) => { const px = (dx, dy) => light[(y + dy) * SIZE + x + dx], base = (px(-6, 0) + px(6, 0) + px(-6, 6) + px(6, 6)) / 4, hot = (dx, dy) => Math.abs(px(dx, dy) - base) > 14; let top = 0; for (let dx = -3; dx <= 3; dx++) if (hot(dx, 0) || hot(dx, 1)) top++; return top >= 3 && h <= 10; };
  // Everything found, ready for the board. `grab` gives the pixels of one place, scaled to SIZE by SIZE.
  // The circle around it can be lost in a rough recording. `sure` is a second opinion on a place: does a real map show there?
  const find = (grab, width, height, sure) => {
    const order = places(width, height).map(place => { const data = grab(place); return { place, data, score: outline(data) }; }).sort((a, b) => b.score - a.score), best = order[0].score >= .24 ? order[0] : sure && order.slice(0, 5).find(item => sure(item.data));
    if (!best) return null; const { place } = best, closer = grab(closeUp(place));
    return { place, score: best.score, tokens: tokensOf(merge(read(best.data), read(closer))) };
  };
  // A second look, a little closer, finds icons the first one missed. Smokes and last seen marks have to be in both.
  const CLOSER = 1.046, closeUp = place => ({ ...place, w: place.w / CLOSER, h: place.h / CLOSER }), merge = (first, second) => {
    const result = {}; for (const [name, list] of Object.entries(first)) {
      const other = second[name].map(item => ({ ...item, x: SIZE / 2 + (item.x - SIZE / 2) / CLOSER, y: SIZE / 2 + (item.y - SIZE / 2) / CLOSER })), near = (a, all) => all.some(b => Math.hypot(a.x - b.x, a.y - b.y) < 8);
      if (name === 'gadgets' || name === 'theirs') { result[name] = [...list, ...other].filter((item, i, all) => !all.slice(0, i).some(b => Math.hypot(item.x - b.x, item.y - b.y) < 15)); continue; } // a large icon can be read more than once
      result[name] = name === 'smokes' || name === 'last' ? list.filter(item => near(item, other)) : name === 'me' || name === 'spike' ? (list.length ? list : other) : [...list, ...other.filter(item => !near(item, list))];
    }
    if (result.last.length > 3) result.last = []; return result; // that many at once is the scenery
  };
  // The minimap has a thin light circle around it. This is the share of that circle found exactly where it should be.
  const outline = data => {
    const light = (r, angle) => { const x = Math.round(SIZE / 2 + Math.cos(angle) * r), y = Math.round(SIZE / 2 + Math.sin(angle) * r), i = (Math.min(SIZE - 1, y) * SIZE + Math.min(SIZE - 1, x)) * 4; return data[i] * .3 + data[i + 1] * .6 + data[i + 2] * .1; };
    let hits = 0, n = 0; for (let i = 0; i < 180; i++) { const angle = i / 90 * Math.PI, line = Math.max(light(190, angle), light(191, angle), light(192, angle)), beside = Math.max(light(186, angle), light(196, angle)); n++; if (line > beside + 3) hits++; } return hits / n;
  };
  const tokensOf = found => {
    const spot = ({ x, y }) => ({ x: Math.round((x + .5) / SIZE * UNIT), y: Math.round((y + .5) / SIZE * UNIT) }), agent = side => item => ({ kind: 'agent', what: '', side, ...spot(item), from: spot(item) }), thing = (what, side) => item => ({ kind: 'utility', what, side, ...spot(item) });
    // A last seen mark under a visible opponent is the same person.
    const last = found.last.filter(mark => !found.foes.some(foe => Math.hypot(foe.x - mark.x, foe.y - mark.y) < 14));
    return [...found.me.map(agent('me')), ...found.team.slice(0, found.me.length ? 4 : 5).map(agent('team')), ...found.foes.map(agent('foe')), ...last.map(mark => ({ kind: 'agent', what: '', side: 'foe', ...spot(mark) }))].filter((token, i, all) => token.side !== 'foe' || all.slice(0, i).filter(other => other.side === 'foe').length < 5)
      .concat(found.smokes.slice(0, 12).map(thing('smoke', 'team')), found.gadgets.slice(0, 10).map(thing('gadget', 'team')), found.theirs.slice(0, 10).map(thing('gadget', 'foe')), found.spike.map(item => ({ kind: 'spike', ...spot(item) })));
  };
  // A clean plan of the map from that same picture: the floor is always one flat grey, so the scene behind it can go.
  // Gives a value per pixel: 0 nothing, 1 floor, 2 site, 3 wall line, 4 small detail.
  const trace = (data, size, spots = []) => {
    const n = size * size, k = size / 400, kind = new Uint8Array(n), light = new Float32Array(n), sum = new Float64Array((size + 1) * (size + 1)), far = new Float32Array(n);
    for (let y = 0; y < size; y++) for (let x = 0, row = 0; x < size; x++) { const i = y * size + x, p = i * 4; light[i] = data[p] * .3 + data[p + 1] * .6 + data[p + 2] * .1; far[i] = Math.hypot(x + .5 - size / 2, y + .5 - size / 2) / k; row += light[i]; sum[(y + 1) * (size + 1) + x + 1] = sum[y * (size + 1) + x + 1] + row; }
    const reach = Math.round(4 * k), mean = (x, y) => { const a = Math.max(0, x - reach), b = Math.min(size, x + reach + 1), c = Math.max(0, y - reach), d = Math.min(size, y + reach + 1), w = size + 1; return (sum[d * w + b] - sum[c * w + b] - sum[d * w + a] + sum[c * w + a]) / ((b - a) * (d - c)); };
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x, p = i * 4, r = data[p], g = data[p + 1], b = data[p + 2], l = light[i], spread = Math.max(r, g, b) - Math.min(r, g, b); if (far[i] > 187) continue;
      if (l - mean(x, y) > 17 && spread < 60 && l > 125) kind[i] = 3; else if (spread <= 24 && l > 104 && l < 228) kind[i] = 1; else if (r - b > 13 && r - b < 80 && Math.abs(r - g) < 17 && l > 98 && l < 215) kind[i] = 2;
    }
    // Pieces of floor have one or two exact shades. The scene never does.
    const part = new Int32Array(n), parts = [null], queue = new Int32Array(n);
    for (let from = 0; from < n; from++) {
      if (part[from] || (kind[from] !== 1 && kind[from] !== 2)) continue; const id = parts.length, shades = new Uint32Array(64); let head = 0, tail = 0, edge = 0, sites = 0; queue[tail++] = from; part[from] = id;
      while (head < tail) { const i = queue[head++], x = i % size; shades[light[i] >> 2]++; if (far[i] > 183) edge++; if (kind[i] === 2) sites++; for (const j of [x ? i - 1 : -1, x < size - 1 ? i + 1 : -1, i - size, i + size]) if (j >= 0 && j < n && !part[j] && (kind[j] === 1 || kind[j] === 2) && Math.abs(light[j] - light[i]) < 9) { part[j] = id; queue[tail++] = j; } }
      let first = 0, second = 0; for (let s = 1; s < 63; s++) { const all = shades[s - 1] + shades[s] + shades[s + 1]; if (all > first) { second = first; first = all; } else if (all > second) second = all; } parts.push({ size: tail / k / k, flat: first / tail, edge: edge / k, sites: sites / tail });
    }
    const good = parts.map(item => !!item && item.size > 14 && item.edge < 14 && item.flat > (item.size > 400 ? .5 : .62)), out = new Uint8Array(n); let floor = 0; for (let i = 0; i < n; i++) if (part[i] && good[part[i]]) { out[i] = kind[i]; floor++; }
    return { out, kind, part, parts, floor: floor / n };
  };
  // The floor of the minimap is always this grey. In a noisy recording that is all there is to go by.
  const GREY = 117, greys = (data, size) => { const out = new Uint8Array(size * size); for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { if (Math.hypot(x + .5 - size / 2, y + .5 - size / 2) > size * .4675) continue; const p = (y * size + x) * 4, r = data[p], g = data[p + 1], b = data[p + 2]; if (Math.max(r, g, b) - Math.min(r, g, b) <= 14 && Math.abs(r * .3 + g * .6 + b * .1 - GREY) <= 6) out[y * size + x] = 1; } return out; };
  const locate = (data, size, plans) => match(trace(data, size).out, size, plans, data) || match(greys(data, size), size, plans, data);
  // Which map it is, and how the minimap is turned, by laying that floor over the plan of every map.
  const GRID = 128, ANGLES = 120, RINGS = 22;
  const shapeOf = mask => {
    let area = 0, cx = 0, cy = 0; for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) if (mask[y * GRID + x]) { area++; cx += x; cy += y; } cx /= area || 1; cy /= area || 1; const unit = Math.sqrt(area || 1), polar = new Float32Array(ANGLES * RINGS); let total = 0;
    for (let t = 0; t < ANGLES; t++) for (let r = 0; r < RINGS; r++) { const reach = (r + .5) / RINGS * 1.55 * unit, angle = t / ANGLES * Math.PI * 2, x = Math.round(cx + Math.cos(angle) * reach), y = Math.round(cy + Math.sin(angle) * reach), hit = x >= 0 && y >= 0 && x < GRID && y < GRID && mask[y * GRID + x] ? 1 : 0; polar[t * RINGS + r] = hit; total += hit * (r + .5); }
    return { mask, area, cx, cy, polar, total };
  };
  // Pixels of a map's picture, GRID wide. Everything that is not see-through is floor.
  const planOf = (id, data, large) => { const mask = new Uint8Array(GRID * GRID); for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3] > 110 ? 1 : 0; return { id, walls: large ? lines(large) : null, ...shapeOf(mask) }; };
  // The last fraction of a degree, at full size: the turn where the bright wall lines lie on the walls of the map.
  const settle = (walls, bright, angle, zoom, steps = [.003, .0008], reach = 9, rate = false) => {
    const mid = SIZE / 2, spots = []; for (let i = 0; i < bright.length; i++) if (bright[i] > 8) { const x = i % SIZE + .5 - mid, y = Math.floor(i / SIZE) + .5 - mid; if (Math.hypot(x, y) < SIZE * .45 && !(y < 64 - mid && x > 130 - mid)) spots.push(x, y, Math.min(60, bright[i])); }
    const score = turn => { const c = Math.cos(turn) * zoom, s = Math.sin(turn) * zoom; let sum = 0; for (let i = 0; i < spots.length; i += 3) { const u = mid + spots[i] * c - spots[i + 1] * s - .5, v = mid + spots[i] * s + spots[i + 1] * c - .5, a = Math.floor(u), b = Math.floor(v); if (a < 0 || b < 0 || a > SIZE - 2 || b > SIZE - 2) continue; const p = u - a, q = v - b, at = b * SIZE + a; sum += spots[i + 2] * ((walls[at] * (1 - p) + walls[at + 1] * p) * (1 - q) + (walls[at + SIZE] * (1 - p) + walls[at + SIZE + 1] * p) * q); } return sum; };
    let best = angle, top = score(angle); for (const by of steps) { const from = best; for (let i = -reach; i <= reach; i++) { const next = score(from + i * by); if (next > top) { top = next; best = from + i * by; } } } if (!rate) return best;
    let all = 0; for (let i = 2; i < spots.length; i += 3) all += spots[i]; return { angle: best, fit: all ? top / all : 0 };
  };
  // What is brighter than its surroundings: wall lines.
  const lines = data => { const low = new Float32Array(SIZE * SIZE), sum = new Float64Array((SIZE + 1) * (SIZE + 1)), out = new Float32Array(SIZE * SIZE); for (let y = 0; y < SIZE; y++) for (let x = 0, row = 0; x < SIZE; x++) { const i = y * SIZE + x, a = data[i * 4 + 3] / 255; low[i] = Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) * a + 40 * (1 - a); row += low[i]; sum[(y + 1) * (SIZE + 1) + x + 1] = sum[y * (SIZE + 1) + x + 1] + row; }
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) { const a = Math.max(0, x - 4), b = Math.min(SIZE, x + 5), c = Math.max(0, y - 4) * (SIZE + 1), d = Math.min(SIZE, y + 5) * (SIZE + 1); out[y * SIZE + x] = Math.max(0, low[y * SIZE + x] - (sum[d + b] - sum[c + b] - sum[d + a] + sum[c + a]) / ((b - a) * (d - c) / (SIZE + 1))); } return out; };
  // On a map that is known already, every way it can be turned is tried against its walls. A wrong map or a wrong turn scores about 5, a right one 20 to 50.
  const SURE = 11, everyTurn = (data, plan) => {
    if (!plan?.walls) return null; const bright = lines(data), zoom = 1.158, mid = SIZE / 2, walls = plan.walls, spots = []; let nth = 0; for (let i = 0; i < bright.length; i++) if (bright[i] > 14 && !(nth++ % 3)) { const x = i % SIZE + .5 - mid, y = Math.floor(i / SIZE) + .5 - mid; if (Math.hypot(x, y) < SIZE * .4 && !(y < 64 - mid && x > 130 - mid)) spots.push(x * zoom, y * zoom, Math.min(60, bright[i])); }
    const N = 480, scores = new Float32Array(N); for (let k = 0; k < N; k++) { const c = Math.cos(k / N * Math.PI * 2), s = Math.sin(k / N * Math.PI * 2); let sum = 0; for (let i = 0; i < spots.length; i += 3) { const u = mid + spots[i] * c - spots[i + 1] * s | 0, v = mid + spots[i] * s + spots[i + 1] * c | 0; if (u >= 0 && v >= 0 && u < SIZE && v < SIZE) sum += spots[i + 2] * walls[v * SIZE + u]; } scores[k] = sum; }
    const tops = [...scores.keys()].filter(k => scores[k] >= scores[(k + 1) % N] && scores[k] >= scores[(k + N - 1) % N]).sort((a, b) => scores[b] - scores[a]).slice(0, 4), found = tops.map(k => settle(walls, bright, k / N * Math.PI * 2, zoom, [.0035, .0008], 5, true)).sort((a, b) => b.fit - a.fit)[0];
    return found && { ...found, zoom };
  };
  const match = (floor, size, plans, data) => {
    const mask = new Uint8Array(GRID * GRID), step = size / GRID; for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) { let hits = 0, n = 0; for (let v = Math.floor(y * step); v < Math.floor((y + 1) * step); v++) for (let u = Math.floor(x * step); u < Math.floor((x + 1) * step); u++) { n++; if (floor[v * size + u]) hits++; } mask[y * GRID + x] = hits * 2 >= n ? 1 : 0; }
    const seen = shapeOf(mask); if (seen.area < 500) return null; const tries = [];
    for (const plan of plans) { const scores = []; for (let turn = 0; turn < ANGLES; turn++) { let both = 0; for (let t = 0; t < ANGLES; t++) { const a = t * RINGS, b = ((t + turn) % ANGLES) * RINGS; for (let r = 0; r < RINGS; r++) both += seen.polar[a + r] * plan.polar[b + r] * (r + .5); } scores.push(both / (seen.total + plan.total - both)); } scores.map((score, turn) => ({ plan, turn, score })).filter(({ score, turn }) => score >= scores[(turn + 1) % ANGLES] && score >= scores[(turn + ANGLES - 1) % ANGLES]).sort((a, b) => b.score - a.score).slice(0, 3).forEach(item => tries.push(item)); }
    // How much of the two floors is shared, with the frame laid onto the map.
    const spots = []; for (let i = 0; i < mask.length; i++) if (mask[i]) spots.push(i % GRID, Math.floor(i / GRID));
    const shared = (plan, { angle, scale, x, y }) => { const c = Math.cos(angle) * scale, s = Math.sin(angle) * scale; let hits = 0; for (let i = 0; i < spots.length; i += 2) { const dx = spots[i] - seen.cx, dy = spots[i + 1] - seen.cy, u = Math.round(x + dx * c - dy * s), v = Math.round(y + dx * s + dy * c); if (u >= 0 && v >= 0 && u < GRID && v < GRID && plan.mask[v * GRID + u]) hits++; } const mine = seen.area * scale * scale; hits *= scale * scale; return hits / (mine + plan.area - hits); };
    const settled = tries.sort((a, b) => b.score - a.score).slice(0, 10).map(({ plan, turn }) => {
      let at = { angle: turn / ANGLES * Math.PI * 2, scale: Math.sqrt(plan.area / seen.area), x: plan.cx, y: plan.cy }, best = shared(plan, at);
      for (let size = 1; size > .06; size /= 2) for (let again = 0; again < 12; again++) { let better = false; for (const [key, by] of [['x', 2.5], ['y', 2.5], ['angle', .05], ['scale', .05]]) for (const sign of [1, -1]) { const next = { ...at, [key]: at[key] + sign * by * size }, score = shared(plan, next); if (score > best) { best = score; at = next; better = true; } } if (!better) break; }
      return { id: plan.id, score: best, at };
    }).sort((a, b) => b.score - a.score), [first] = settled, second = settled.find(item => item.id !== first?.id);
    // The middle of the minimap is the middle of the map, at one zoom. Holding on to that makes the fit exact,
    // and finds the map when most of it is covered.
    const MID = GRID / 2 - .5, ZOOM = 1.158, held = angle => { const c = Math.cos(angle) * ZOOM, s = Math.sin(angle) * ZOOM, dx = seen.cx - MID, dy = seen.cy - MID; return { angle, scale: ZOOM, x: MID + dx * c - dy * s, y: MID + dx * s + dy * c }; };
    const inside = (plan, at) => { const both = shared(plan, at), mine = seen.area * at.scale * at.scale; return both * (mine + plan.area) / (1 + both) / mine; }, finer = (plan, angle, score) => { let best = score(plan, held(angle)); for (let by = .026; by > .001; by /= 2) for (const sign of [1, -1]) { const next = score(plan, held(angle + sign * by)); if (next > best) { best = next; angle += sign * by; } } return { angle, score: best }; };
    let pick = null; const clear = first && first.score >= .6 && !(second && first.score - second.score < .08);
    if (clear) { const plan = plans.find(item => item.id === first.id), fine = finer(plan, first.at.angle, shared); pick = fine.score > first.score - .04 ? { ...first, score: fine.score, at: held(fine.angle) } : first; }
    else {
      const all = plans.map(plan => { let best = { score: 0, angle: 0 }; for (let turn = 0; turn < ANGLES; turn++) { const angle = turn / ANGLES * Math.PI * 2, score = inside(plan, held(angle)); if (score > best.score) best = { score, angle }; } return { id: plan.id, ...finer(plan, best.angle, inside) }; }).sort((a, b) => b.score - a.score);
      if (all[0].score > (plans.length === 1 ? .8 : .9) && all[0].score - (all[1]?.score || 0) > .1) pick = { id: all[0].id, score: all[0].score, at: held(all[0].angle) };
    }
    if (!pick) return null; const home = plans.find(item => item.id === pick.id); if (home.walls && data && size === SIZE && Math.abs(pick.at.scale - ZOOM) < 1e-6) pick = { ...pick, at: held(settle(home.walls, lines(data), pick.at.angle, ZOOM)) }; return laid(home, pick, seen);
  };
  const laid = (home, pick, seen) => {
    const { angle, scale, x, y } = pick.at, c = Math.cos(angle) * scale, s = Math.sin(angle) * scale;
    // From the minimap's units to the map picture's units.
    const place = spot => { const dx = spot.x / UNIT * GRID - .5 - seen.cx, dy = spot.y / UNIT * GRID - .5 - seen.cy; return { x: Math.round((x + dx * c - dy * s + .5) / GRID * UNIT), y: Math.round((y + dx * s + dy * c + .5) / GRID * UNIT) }; };
    // And back again.
    const unplace = spot => { const size = c * c + s * s, u = spot.x / UNIT * GRID - .5 - x, v = spot.y / UNIT * GRID - .5 - y, dx = (u * c + v * s) / size, dy = (v * c - u * s) / size; return { x: (dx + seen.cx + .5) / GRID * UNIT, y: (dy + seen.cy + .5) / GRID * UNIT }; };
    // Nobody stands off the floor, so a mark that lands well outside it was read wrong.
    const onFloor = spot => { const u = Math.round(spot.x / UNIT * GRID - .5), v = Math.round(spot.y / UNIT * GRID - .5); for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) if (u + a >= 0 && v + b >= 0 && u + a < GRID && v + b < GRID && home.mask[(v + b) * GRID + u + a]) return true; return false; };
    // How much of what is around a spot is floor.
    const ground = (spot, reach) => { const u = Math.round(spot.x / UNIT * GRID - .5), v = Math.round(spot.y / UNIT * GRID - .5); let hits = 0, n = 0; for (let b = -reach; b <= reach; b++) for (let a = -reach; a <= reach; a++) if (Math.hypot(a, b) <= reach) { n++; if (home.mask[(v + b) * GRID + u + a]) hits++; } return hits / n; };
    return { ...pick, place, unplace, onFloor, ground };
  };
  // The same map a moment later. It only has to be found again if the walls no longer lie where they did.
  const hold = (data, plan, last) => {
    if (!plan?.walls) return null; const bright = lines(data), middle = GRID / 2 - .5, zoom = 1.158, good = found => found.fit > Math.max(SURE, last.fit * .6); let found = settle(plan.walls, bright, last.angle, zoom, [.0015], 2, true);
    if (!good(found)) { found = settle(plan.walls, bright, last.angle, zoom, [.012, .003, .0008], 40, true); if (!good(found)) { found = everyTurn(data, plan); if (!(found?.fit > Math.max(SURE * 1.4, last.fit * .4))) return null; } }
    return { fit: found.fit, ...laid(plan, { id: plan.id, score: last.score, at: { angle: found.angle, scale: zoom, x: middle, y: middle } }, { cx: middle, cy: middle }) };
  };

  // Who an icon shows, by its face. Agents are given as small square pictures, FACE pixels wide.
  const FACE = 16, HALF = 6, DISC = []; for (let y = -HALF; y <= HALF; y++) for (let x = -HALF; x <= HALF; x++) if (Math.hypot(x, y) <= HALF + .2) DISC.push([x, y]);
  const look = pixel => { const out = new Float32Array(DISC.length * 3); DISC.forEach(([x, y], i) => pixel(x, y, out, i * 3)); for (let c = 0; c < 3; c++) { let mean = 0; for (let i = c; i < out.length; i += 3) mean += out[i]; mean /= DISC.length; for (let i = c; i < out.length; i += 3) out[i] -= mean; } let long = 0; for (const value of out) long += value * value; long = Math.sqrt(long) || 1; for (let i = 0; i < out.length; i++) out[i] /= long; return out; };
  const faceOf = (id, data) => ({ id, look: look((x, y, out, i) => { const p = ((y + HALF + 1) * FACE + x + HALF + 2) * 4, a = data[p + 3] / 255; for (let c = 0; c < 3; c++) out[i + c] = data[p + c] * a + 60 * (1 - a); }) });
  // One name per icon and one icon per name on a side. An unclear face stays without a name.
  // `known` means these faces are everyone alive on that side, so the best fit is enough.
  const who = (data, spots, faces, known = false) => {
    const all = []; spots.forEach(({ x, y, foe }, spot) => {
      const u = Math.round(x / UNIT * SIZE - .5), v = Math.round(y / UNIT * SIZE - .5), scores = faces.map(() => -1); if (u < 9 || v < 9 || u > SIZE - 10 || v > SIZE - 10) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const seen = look((a, b, out, i) => { const p = ((v + dy + b) * SIZE + u + dx + a) * 4; for (let c = 0; c < 3; c++) out[i + c] = data[p + c]; }); faces.forEach((face, k) => { let sum = 0; for (let i = 0; i < seen.length; i++) sum += seen[i] * face.look[i]; if (sum > scores[k]) scores[k] = sum; }); }
      const order = scores.map((score, k) => ({ score, k })).sort((a, b) => b.score - a.score); if (known) { for (const { score, k } of order) if (score > .15) all.push({ spot, foe: !!foe, id: faces[k].id, score }); } else if (order[0].score >= .45 && order[0].score - order[1].score >= .03) all.push({ spot, foe: !!foe, id: faces[order[0].k].id, score: order[0].score });
    });
    const names = spots.map(() => ''), used = new Set(); for (const { spot, foe, id } of all.sort((a, b) => b.score - a.score)) if (!names[spot] && !used.has(foe + id)) { used.add(foe + id); names[spot] = id; } return names;
  };

  // Who is alive, from the portraits at the top of the screen. They sit in fixed places, and the ones on the right are mirrored.
  const SQUAD = 5, HEAD = 20, SLOT = 28, slots = place => ['team', 'foe'].flatMap(side => Array.from({ length: SQUAD }, (_, i) => { const out = (.213 + .0611 * i) * place.wide / place.shape; return { side, x: .5 + (side === 'foe' ? out : -out), y: .0463, w: .02593 * place.wide / place.shape, h: .02593 }; }));
  const headOf = (id, data) => { const list = []; for (let y = 0; y < HEAD; y++) for (let x = 0; x < HEAD; x++) { const p = (y * HEAD + x) * 4; if (data[p + 3] > 200) list.push([x, y, data[p], data[p + 1], data[p + 2]]); } return { id, list }; };
  const alive = (data, heads, mirrored) => {
    let best = { score: 0, id: '' }; for (const { id, list } of heads) for (let dy = 3; dy <= 5; dy++) for (let dx = 3; dx <= 5; dx++) {
      const a = [0, 0, 0], b = [0, 0, 0], at = ([x, y]) => ((y + dy) * SLOT + (mirrored ? HEAD - 1 - x : x) + dx) * 4, n = list.length; for (const spot of list) { const p = at(spot); for (let c = 0; c < 3; c++) { a[c] += spot[c + 2] / n; b[c] += data[p + c] / n; } }
      let ab = 0, aa = 1, bb = 1; for (const spot of list) { const p = at(spot); for (let c = 0; c < 3; c++) { const u = spot[c + 2] - a[c], v = data[p + c] - b[c]; ab += u * v; aa += u * u; bb += v * v; } } const score = ab / Math.sqrt(aa * bb); if (score > best.score) best = { score, id };
    }
    return best.score > .8 ? best.id : '';
  };

  // Finds each living teammate by their face, wherever a turquoise ring is. Only one icon has a white ring: mine.
  const RINGED = []; for (let y = -9; y <= 9; y++) for (let x = -9; x <= 9; x++) { const r = Math.hypot(x, y); if (r >= 6.4 && r <= 9.2) RINGED.push([x, y, 1 << Math.floor((Math.atan2(y, x) / Math.PI + 1) * 5.999)]); }
  // The same rings as flat lists of steps through a picture, for the loops that run a hundred thousand times.
  const flatly = list => ({ n: list.length, step: Int32Array.from(list, ([x, y]) => y * SIZE + x), part: Int32Array.from(list, item => item[2] || 0) }), RING_ = flatly(RINGED);
  const sides = bits => { let n = 0; for (; bits; bits &= bits - 1) n++; return n; }; // of the twelve parts of a ring, how many have colour
  // The one white ring on the minimap is always me, whatever my face looks like under it.
  const AWAY = [11, 12].flatMap(turn), PALE = [], INNER = []; for (let y = -9; y <= 9; y++) for (let x = -9; x <= 9; x++) { const r = Math.hypot(x, y); if (r >= 6.6 && r <= 8.6) PALE.push([x, y, 1 << Math.floor((Math.atan2(y, x) / Math.PI + 1) * 7.999)]); if (r <= 5.2) INNER.push([x, y]); }
  const PALE_ = flatly(PALE);
  // How much of a spot is plain grey floor. A portrait has next to none of it.
  const plain = (data, x, y) => { let floor = 0; for (const [a, b] of DISC) { const p = ((y + b) * SIZE + x + a) * 4, high = Math.max(data[p], data[p + 1], data[p + 2]); if (high - Math.min(data[p], data[p + 1], data[p + 2]) < 18 && ((high > 100 && high < 138) || (high > 156 && high < 216))) floor++; } return floor / DISC.length; };
  // How well one face fits at a spot.
  const fits = (data, x, y, face) => { const seen = look((a, b, out, i) => { const p = ((y + b) * SIZE + x + a) * 4; for (let c = 0; c < 3; c++) out[i + c] = data[p + c]; }); let fit = 0; for (let i = 0; i < seen.length; i++) fit += seen[i] * face.look[i]; return fit; };
  // Whoever has the spike gets a white badge under their portrait, a triangle flat on top. Over the minimap it can pass for my ring.
  const badges = place => slots(place).filter(slot => slot.side === 'team').map(slot => ({ x: SIZE / 2 + (slot.x - place.x) / place.w * SIZE / 2, y: SIZE / 2 + (.0989 - place.y) / place.h * SIZE / 2, size: .1852 / place.h })).filter(({ x, y, size }) => x > 24 * size && x < SIZE - 24 * size && y > 0);
  const badged = (pale, places) => places.find(({ x, y, size }) => {
    const share = (a, b, c, d) => { let hits = 0, n = 0; for (let v = Math.round(y + c * size); v <= y + d * size; v++) for (let u = Math.round(x + a * size); u <= x + b * size; u++) if (u >= 0 && v >= 0 && u < SIZE && v < SIZE) { n++; if (pale[v * SIZE + u]) hits++; } return n ? hits / n : 0; };
    return share(-14, 14, -14, -10) > .4 && share(-6, 6, 8, 13) > .45 && share(-18, -13, 8, 14) < .25 && share(13, 18, 8, 14) < .25;
  });
  const self = (data, stands, face, spots = [], near = null) => {
    const pale = new Uint8Array(SIZE * SIZE), light = new Float32Array(SIZE * SIZE), found = []; for (let i = 0; i < pale.length; i++) { const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2]; const least = Math.min(r, g, b); pale[i] = least > 205 ? 2 : least > 184 ? 1 : 0; light[i] = r * .3 + g * .6 + b * .1; }
    const much = new Uint32Array((SIZE + 1) * (SIZE + 1)); for (let y = 0; y < SIZE; y++) for (let x = 0, row = 0; x < SIZE; x++) { if (pale[y * SIZE + x]) row++; much[(y + 1) * (SIZE + 1) + x + 1] = much[y * (SIZE + 1) + x + 1] + row; }
    const sign = badged(pale, spots), badge = (x, y) => sign && Math.abs(x - sign.x) < 24 * sign.size && Math.abs(y - sign.y) < 26 * sign.size;
    // Icons of utility sit on a navy disc. My hair can be as dark, but is never bluish.
    const icon = (x, y) => { let navy = 0; for (const [a, b] of RIM) { const p = ((y + b) * SIZE + x + a) * 4; if (Math.max(data[p], data[p + 1], data[p + 2]) < 78 && data[p + 2] >= data[p] + 3) navy++; } return navy > RIM.length * .45; };
    for (let y = 12; y < SIZE - 12; y++) for (let x = 12; x < SIZE - 12; x++) {
      if ((near && !near[y * SIZE + x]) || (y < 62 && x > 130) || Math.hypot(x - SIZE / 2, y - SIZE / 2) > 188) continue; { const c = (y - 8) * (SIZE + 1), d = (y + 9) * (SIZE + 1); if (much[d + x + 9] - much[c + x + 9] - much[d + x - 8] + much[c + x - 8] < PALE.length * (face ? .3 : .45)) continue; } let w = 0, round = 0, pure = 0; for (let k = 0, at = y * SIZE + x; k < PALE_.n; k++) { const i = at + PALE_.step[k]; if (pale[i]) { w++; round |= PALE_.part[k]; if (pale[i] > 1) pure++; } } w /= PALE.length; pure /= PALE.length; const whole = w >= .45 && sides(round) >= 13; if (!whole && (!face || w < .3 || pure < .14 || sides(round) < 8 || AWAY.filter(([a, b]) => pale[(y + b) * SIZE + x + a]).length > AWAY.length * .22)) continue;
      let inside = 0, sum = 0, square = 0; for (const [a, b] of INNER) { const i = (y + b) * SIZE + x + a; inside += pale[i] ? 1 : 0; sum += light[i]; square += light[i] * light[i]; } inside /= INNER.length; if (inside > (whole ? .15 : .08) || Math.sqrt(square / INNER.length - (sum / INNER.length) ** 2) < (whole ? 17 : 20) || !stands(x, y) || badge(x, y) || icon(x, y)) continue;
      // A rough recording leaves gaps in the ring. Then my face has to help.
      const like = face ? fits(data, x, y, face) : 0, fit = Math.max(0, like); if (like < -.25 || (!whole && ((w * .8 + fit < .32 && pure < .2) || plain(data, x, y) > (Math.sqrt(square / INNER.length - (sum / INNER.length) ** 2) > 36 ? .5 : .42)))) continue; found.push({ x, y, score: w - inside * .6 + fit * .55 + pure * .5 });
    }
    const best = found.reduce((top, item) => item.score > (top?.score || .38) ? item : top, null); if (!best) return null; const close = found.filter(item => item.score > best.score - .06 && Math.hypot(item.x - best.x, item.y - best.y) < 3); return { x: Math.round(close.reduce((sum, item) => sum + item.x, 0) / close.length), y: Math.round(close.reduce((sum, item) => sum + item.y, 0) / close.length), score: best.score };
  };
  // Whoever carries the spike has a small yellow triangle with a dark ring in it, half over their icon. Brown scenery is redder than that yellow. y is yellow, d is dark.
  const MARKER = ['d yyyyyyyyyy ', ' ydyydd y yy ', ' yyydyy yyy  ', '  ydyddydyy  ', '  yyyyyydy   ', '  dyddddy    ', '    yyyyy    ', '    yyyy     ', '    yyyy     '].flatMap((row, y) => [...row].map((what, x) => [x - 6, y - 2, what])), YOLK = MARKER.filter(cell => cell[2] === 'y'), LOOP = MARKER.filter(cell => cell[2] === 'd'), RIMS = turn(11);
  const carried = (data, people) => {
    const what = (x, y) => { const p = (y * SIZE + x) * 4, r = data[p], g = data[p + 1], b = data[p + 2]; return (r > 115 && g > 95 && b < r * .62 && r - g < 32 && g - r < 60 ? 1 : 0) + (r * .3 + g * .6 + b * .1 < 120 ? 2 : 0); }; let best = null;
    for (const spot of people || [null]) for (let y = spot ? Math.max(14, Math.round(spot.y) + 1) : 16; y <= (spot ? Math.min(SIZE - 15, Math.round(spot.y) + 10) : SIZE - 17); y++) for (let x = spot ? Math.max(14, Math.round(spot.x) - 11) : 16; x <= (spot ? Math.min(SIZE - 15, Math.round(spot.x) - 1) : SIZE - 17); x++) {
      if (!spot && (!(what(x, y + 1) & 1) && !(what(x, y + 5) & 1) || (y < 62 && x > 130) || Math.hypot(x - SIZE / 2, y - SIZE / 2) > 184)) continue;
      let yolk = 0, loop = 0, past = 0, red = 0, green = 0; for (const [a, b] of YOLK) if (what(x + a, y + b) & 1) { const p = ((y + b) * SIZE + x + a) * 4; yolk++; red += data[p]; green += data[p + 1]; } if (yolk < YOLK.length * .45 || green < red * .86) continue; for (const [a, b] of LOOP) if (what(x + a, y + b) & 2) loop++; for (const [a, b] of RIMS) if (what(x + a, y + b) & 1) past++;
      const score = yolk / YOLK.length * .65 + loop / LOOP.length * .35; if (score > (best?.score || .58) && past < RIMS.length * .4) best = { x, y: y + 1, score, ...(spot?.id ? { by: spot.id } : {}) };
    } return best;
  };
  // Opponents have a red, yellow or purple ring, whichever the player picked, around the face of someone still alive.
  const rivals = (data, faces, map) => {
    const hue = new Uint8Array(SIZE * SIZE), all = [], got = []; for (let i = 0; i < hue.length; i++) { const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2]; if (r > 150 && g < 105 && b < 125 && r - g > 75) hue[i] = 1; else if ((r > 140 && g > 130 && r - b > 60 && Math.abs(r - g) < 32) || (r > 175 && g > 125 && b < r * .56 && r - g < 66 && g - b > 40)) hue[i] = 2; else if (b > 140 && r > 110 && g < 120 && b - g > 60) hue[i] = 3; else if (r > 95 && g > 90 && r - b > 45 && Math.abs(r - g) < 26 && b < r * .62) hue[i] = 4; }
    // Counted up once, so places without any of those colours are skipped at once.
    const w = SIZE + 1, total = new Uint32Array(w * w); for (let y = 0; y < SIZE; y++) for (let x = 0, row = 0; x < SIZE; x++) { if (hue[y * SIZE + x]) row++; total[(y + 1) * w + x + 1] = total[y * w + x + 1] + row; }
    for (let y = 12; y < SIZE - 12; y++) for (let x = 12; x < SIZE - 12; x++) {
      if (total[(y + 10) * w + x + 10] - total[(y - 9) * w + x + 10] - total[(y + 10) * w + x - 9] + total[(y - 9) * w + x - 9] < RINGED.length * .05) continue;
      if ((y < 62 && x > 130) || Math.hypot(x - SIZE / 2, y - SIZE / 2) > 186) continue; const n = [0, 0, 0, 0, 0], round = [0, 0, 0, 0, 0]; for (const [a, b, part] of RINGED) { const what = hue[(y + b) * SIZE + x + a]; n[what]++; round[what] |= part; }
      let what = n[1] >= n[2] && n[1] >= n[3] ? 1 : n[2] >= n[3] ? 2 : 3; const dull = n[what] < RINGED.length * .24 && n[2] + n[4] > RINGED.length * .34 && sides(round[2] | round[4]) >= 9; if (dull) { what = 2; n[2] += n[4]; round[2] |= round[4]; } const ring = n[what] / RINGED.length; const clear = ring >= .24 && sides(round[what]) >= 8; if (ring < .05 || sides(round[what]) < 2) continue; let filled = 0; for (const [a, b] of DISC) { const is = hue[(y + b) * SIZE + x + a]; if (is === what || (what === 2 && is === 4)) filled++; } if (filled > DISC.length * (dull ? .3 : .4)) continue; let past = 0; for (const [a, b] of BEYOND[1]) { const is = hue[(y + b) * SIZE + x + a]; if (is === what || (what === 2 && is === 4)) past++; } if (past > BEYOND[1].length * (dull ? .3 : .45)) continue; { let ours = 0; for (const [a, b] of RINGED) { const p = ((y + b) * SIZE + x + a) * 4, r = data[p], g = data[p + 1], l = data[p + 2]; if (g > 115 && l > 100 && g - r > 40 && Math.abs(g - l) < 70) ours++; } if (clear ? ours > n[what] : ours > RINGED.length * .06 || plain(data, x, y) > .28) continue; }
      if (map) { const at = map.place({ x: (x + .5) / SIZE * UNIT, y: (y + .5) / SIZE * UNIT }); if (!(map.ground(at, 1) > .25 && map.ground(at, 2) > .36)) continue; } const seen = look((a, b, out, i) => { const p = ((y + b) * SIZE + x + a) * 4; for (let c = 0; c < 3; c++) out[i + c] = data[p + c]; });
      for (const face of faces) { let fit = 0; for (let i = 0; i < seen.length; i++) fit += seen[i] * face.look[i]; if (fit > (dull ? .56 : clear ? .4 : ring > .12 && sides(round[what]) > 5 ? .6 : ring > .08 ? .7 : .72)) all.push({ id: face.id, x, y, fit, ring, clear, score: fit + .35 * Math.min(.6, ring) }); }
    }
    for (const item of all.sort((a, b) => b.score - a.score)) if (!got.some(other => other.id === item.id || Math.hypot(other.x - item.x, other.y - item.y) < 9)) got.push(item);
    return got.filter(({ x, y }) => {
      const n = [0, 0, 0, 0, 0]; for (const [a, b] of RINGED) n[hue[(y + b) * SIZE + x + a]]++; const what = n[1] >= n[2] && n[1] >= n[3] ? 1 : n[2] >= n[3] ? 2 : 3, is = i => hue[i] === what || (what === 2 && hue[i] === 4);
      // Nothing but ring colour and white inside is the sign of an ability, not a face.
      let sign = 0; for (const [a, b] of DISC) { const i = (y + b) * SIZE + x + a, r = data[i * 4], g = data[i * 4 + 1], l = data[i * 4 + 2]; if (is(i) || Math.min(r, g, l) > 170 || (what === 3 && l > g + 30 && r > g + 15)) sign++; } if (sign > DISC.length * .88) return false;
      // The sky seen through a hole in the map can have that colour too, but it stops where the floor starts.
      if (!map) return true; let floor = 0, on = 0, gaps = 0, off = 0; for (const [a, b] of RINGED) { const hit = is((y + b) * SIZE + x + a); if (map.ground(map.place({ x: (x + a + .5) / SIZE * UNIT, y: (y + b + .5) / SIZE * UNIT }), 0) > .5) { floor++; if (hit) on++; } else { gaps++; if (hit) off++; } }
      return !(floor > RINGED.length * .15 && gaps > RINGED.length * .15 && on / floor < .15 && off / gaps > .35);
    });
  };
  // Takes the layer of Sova's beam off the pixels it covers. Nothing if there is no such colour along it any more.
  const LAYER = [0, 211, 239], THICK = .58; const uncover = (data, found, room) => {
    const lit = (x, y) => { const u = Math.round(x), v = Math.round(y); if (u < 0 || v < 0 || u >= SIZE || v >= SIZE) return false; const i = (v * SIZE + u) * 4; return data[i] < 108 && data[i + 1] > LAYER[1] * THICK - 6 && data[i + 2] > LAYER[2] * THICK - 6; };
    const beams = found.map(([a, b]) => { const long = Math.hypot(b.x - a.x, b.y - a.y) || 1, dx = (b.x - a.x) / long, dy = (b.y - a.y) / long; const reach = (p, way) => { let end = 0; for (let far = 0; far < 220 && far - end < 26; far++) if (lit(p.x + dx * far * way, p.y + dy * far * way)) end = far; return { x: p.x + dx * end * way, y: p.y + dy * end * way }; }; return [reach(a, -1), reach(b, 1)]; });
    const copy = new Uint8ClampedArray(data), off = (x, y) => Math.min(...beams.map(([a, b]) => { const dx = b.x - a.x, dy = b.y - a.y, u = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - a.x - dx * u, y - a.y - dy * u); })); let n = 0;
    const xs = beams.flat().map(p => p.x), ys = beams.flat().map(p => p.y); for (let y = Math.max(0, Math.floor(Math.min(...ys)) - 18); y < Math.min(SIZE, Math.max(...ys) + 18); y++) for (let x = Math.max(0, Math.floor(Math.min(...xs)) - 18); x < Math.min(SIZE, Math.max(...xs) + 18); x++) {
      const i = (y * SIZE + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2]; if (r > 108 || g < LAYER[1] * THICK - 6 || b < LAYER[2] * THICK - 6 || off(x, y) > room) continue; n++; for (let c = 0; c < 3; c++) copy[i + c] = (data[i + c] - LAYER[c] * THICK) / (1 - THICK);
    } return n > 60 ? { data: copy, near: (x, y) => off(x, y) < 20 } : null;
  };
  const crew = (data, faces, map, eyes = '', spots = [], nearby = null, theirs = []) => {
    // The same agent can be on both teams. An icon with a clear ring of the other side is theirs.
    const isTheirs = (x, y, id) => theirs.some(other => other.id === id && other.clear && Math.hypot(other.x - x, other.y - y) < 7);
    // A player's icon is always on the floor. Half a step of slack covers someone pressed against a wall.
    const stands = (x, y) => { if (!map) return true; const at = map.place({ x: (x + .5) / SIZE * UNIT, y: (y + .5) / SIZE * UNIT }); return map.ground(at, 1) > .25 && map.ground(at, 2) > .36; }, ring = self(data, stands, faces.find(face => face.id === eyes), spots, nearby), known = ring && faces.some(face => face.id === eyes);
    // Looking down from an ability turns my ring turquoise too. Then a white circle with nobody's face in it is something else.
    const inside = face => { let best = -1; for (let y = ring.y - 6; y <= ring.y + 6; y += 2) for (let x = ring.x - 6; x <= ring.x + 6; x += 2) if (x > 12 && y > 12 && x < SIZE - 13 && y < SIZE - 13) best = Math.max(best, fits(data, x, y, face)); return best; };
    const like = known ? fits(data, ring.x, ring.y, faces.find(face => face.id === eyes)) : 1, empty = like < .3 && faces.every(face => inside(face) < .58);
    const teal = new Uint8Array(SIZE * SIZE), white = new Uint8Array(SIZE * SIZE), spiked = new Uint8Array(SIZE * SIZE), all = [], owns = [], whole = [], rings = [], hud = (x, y) => y < 62 && x > 130;
    for (let i = 0; i < teal.length; i++) { const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2]; if (g > 115 && b > 100 && g - r > 40 && Math.abs(g - b) < 70 && (g > 165 || r > 50)) teal[i] = 1; else if (Math.min(r, g, b) > 188) white[i] = 1; else if (r > 140 && g > 130 && r - b > 75 && Math.abs(r - g) < 50) spiked[i] = 1; }
    const sign = badged(white, spots); if (sign) for (let y = Math.max(0, Math.round(sign.y - 21 * sign.size)); y < sign.y + 24 * sign.size; y++) for (let x = Math.round(sign.x - 23 * sign.size); x <= sign.x + 23 * sign.size; x++) white[y * SIZE + x] = 0;
    const pixel = (x, y, c) => data[(y * SIZE + x) * 4 + c];
    // Sky, grass and water can have the same colour, but there it also fills the inside, or runs on past the ring.
    const scenery = (x, y) => { let past = 0, inside = 0; for (const [a, b] of BEYOND[1]) if (teal[(y + b) * SIZE + x + a]) past++; for (const [a, b] of DISC) if (teal[(y + b) * SIZE + x + a]) inside++; return inside > DISC.length * .45 ? 1 : past / BEYOND[1].length; };
    const portrait = (x, y) => { let ringed = 0, sum = 0, square = 0; for (const [a, b] of DISC) { const i = (y + b) * SIZE + x + a, p = i * 4, l = data[p] * .3 + data[p + 1] * .6 + data[p + 2] * .1; sum += l; square += l * l; if (teal[i]) ringed++; } return plain(data, x, y) < .42 && ringed < DISC.length * .3 && Math.sqrt(square / DISC.length - (sum / DISC.length) ** 2) > 24; };
    // How many ring-coloured pixels are near a spot, added up once, so empty floor is skipped at once.
    const total = new Uint32Array((SIZE + 1) * (SIZE + 1)); for (let y = 0; y < SIZE; y++) for (let x = 0, row = 0; x < SIZE; x++) { const i = y * SIZE + x; row += teal[i] | white[i] | spiked[i]; total[(y + 1) * (SIZE + 1) + x + 1] = total[y * (SIZE + 1) + x + 1] + row; }
    const colour = (x, y) => { const w = SIZE + 1, a = x - 9, b = x + 10, c = (y - 9) * w, d = (y + 10) * w; return total[d + b] - total[c + b] - total[d + a] + total[c + a]; };
    // How well a face fits, going by only some of its pixels.
    const partly = (x, y, face, seen) => { let fit = 0, one = 0, two = 0; for (let c = 0; c < 3; c++) { let m = 0, n = 0; for (const i of seen) { m += pixel(x + DISC[i][0], y + DISC[i][1], c); n += face.look[i * 3 + c]; } m /= seen.length; n /= seen.length; for (const i of seen) { const p = pixel(x + DISC[i][0], y + DISC[i][1], c) - m, q = face.look[i * 3 + c] - n; fit += p * q; one += p * p; two += q * q; } } return Math.sqrt(one / seen.length / 3) < 14 ? 0 : fit / (Math.sqrt(one * two) || 1); };
    // Blur can move a face a pixel or two off the middle of its ring, so a broken ring is also looked for right beside it.
    const kept = new Map(), ringAt = (x, y) => { const key = y * SIZE + x; let got = kept.get(key); if (!got) { let n = 0, bits = 0; for (let k = 0; k < RING_.n; k++) if (teal[key + RING_.step[k]]) { n++; bits |= RING_.part[k]; } kept.set(key, got = [n / RINGED.length, bits]); } return got; };
    for (let y = 12; y < SIZE - 12; y++) for (let x = 12; x < SIZE - 12; x++) {
      if ((nearby && !empty && !nearby[y * SIZE + x]) || colour(x, y) < RINGED.length * .08 || Math.hypot(x - SIZE / 2, y - SIZE / 2) > 186) continue; let t = 0, w = 0, around = 0, pale = 0, bomb = 0; for (let k = 0, at = y * SIZE + x; k < RING_.n; k++) { const i = at + RING_.step[k]; if (teal[i]) { t++; around |= RING_.part[k]; } else if (white[i]) { w++; pale |= RING_.part[k]; } else if (spiked[i]) bomb |= RING_.part[k]; } // the spike covers part of the ring of who carries it
      t /= RINGED.length; w /= RINGED.length;
      const mine = w >= (bomb ? .22 : .3) && w > t && sides(pale | bomb) >= 9; let weak = !mine && (t < .22 || sides(around | (around ? bomb : 0)) < 7); const thin = weak; if (weak && x > 14 && y > 14 && x < SIZE - 15 && y < SIZE - 15) { for (const [a, b] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-2, 2], [2, -2], [-2, -2], [2, 2]]) { const [n, bits] = ringAt(x + a, y + b); if (n > t) { t = n; around = bits; } } weak = t < .22 || sides(around | (around ? bomb : 0)) < 7; } if (hud(x, y) || (weak && (t < .08 || sides(around | bomb) < 3)) || (mine && ring) || (ring && Math.hypot(x - ring.x, y - ring.y) < 4) || !stands(x, y)) continue; const spill = mine ? 0 : scenery(x, y); if (spill > .52) continue;
      let sum = 0, square = 0; for (const [a, b] of DISC) { const p = ((y + b) * SIZE + x + a) * 4, l = data[p] * .3 + data[p + 1] * .6 + data[p + 2] * .1; sum += l; square += l * l; } if (Math.sqrt(square / DISC.length - (sum / DISC.length) ** 2) < (mine ? 24 : 16)) continue;
      const seen = look((a, b, out, i) => { const p = ((y + b) * SIZE + x + a) * 4; for (let c = 0; c < 3; c++) out[i + c] = data[p + c]; });
      const clear = bomb ? DISC.map((_, i) => i).filter(i => !spiked[(y + DISC[i][1]) * SIZE + x + DISC[i][0]]) : DISC, some = clear.length < DISC.length && clear.length > DISC.length * .5;
      const marks = faces.map(face => { if (some) return partly(x, y, face, clear); let fit = 0; for (let i = 0; i < seen.length; i++) fit += seen[i] * face.look[i]; return fit; }), order = [...marks].sort((a, b) => b - a), ahead = thin ? portrait(x, y) ? order[0] - Math.max(0, order[1] ?? 0) : 0 : 0;
      const clean = !mine && !weak && t > .42 && spill < .13; if (clean) whole.push([x, y]); if (!mine && t > .32 && spill < .32 && sides(around) >= 9 && portrait(x, y)) rings.push({ x, y, t, marks }); let floor = -1; for (const [k, face] of faces.entries()) { if (isTheirs(x, y, face.id)) continue; if ((eyes && (ring || mine) && mine !== (face.id === eyes) && !(empty && face.id === eyes)) || (known && !empty && face.id === eyes)) continue; const fit = marks[k]; if (eyes && !mine && face.id === eyes) { if (fit > .55 || (fit > .36 && t > .4 && sides(around) >= 9)) owns.push({ id: face.id, x, y, mine: true, score: fit + t * .3, fit, lead: fit - Math.max(0, ...marks.filter((_, i) => i !== k)), full: t > .4 && sides(around) >= 9, sure: .36 }); continue; } if (fit > (mine ? .5 : thin && !weak ? (spill < .25 && marks[k] === order[0] && ahead > .15 ? .44 : .6) : weak ? (spill < .25 && faces.length > 1 && marks[k] === order[0] && ahead > .2 ? (t < .12 ? .6 : ahead > .3 ? .4 : .48) : t < .12 ? 2 : .66) : clean ? .1 : .3 + Math.max(0, spill - .15) * .8)) all.push({ id: face.id, x, y, mine, fit, ring: mine ? w : t, score: (clean ? Math.max(.27, fit) : fit) - (marks[k] < order[0] - .08 ? .1 : 0) - .25 * (floor < 0 ? floor = plain(data, x, y) : floor) + .35 * Math.min(.6, mine ? w : t) + (clean ? .2 : !mine && t > .4 && sides(around) >= 9 ? .1 : 0) - (thin ? ahead ? .05 : .16 : 0), weak: thin, own: (!thin || (ahead > .28 && fit > .6)) && fit === order[0] && fit - Math.max(0, order[1] ?? 0) > .2 }); }
    }
    const own = empty ? owns.filter(item => item.full && item.lead > .25 && Math.hypot(item.x - ring.x, item.y - ring.y) > 16).reduce((best, item) => !best || item.score > best.score ? item : best, null) : null, seat = own || ring;
    if (known) all.push({ id: eyes, x: seat.x, y: seat.y, mine: true, score: empty && !own && like < .15 ? .42 : 9 });
    else if (ring) { const seen = look((a, b, out, i) => { const p = ((ring.y + b) * SIZE + ring.x + a) * 4; for (let c = 0; c < 3; c++) out[i + c] = data[p + c]; }); for (const face of faces) { let fit = 0; for (let i = 0; i < seen.length; i++) fit += seen[i] * face.look[i]; all.push({ id: face.id, x: ring.x, y: ring.y, mine: true, score: 1 + fit }); } }
    // The spike hangs off its carrier at one fixed place, so it gives away someone who can hardly be seen.
    const load = carried(data, null), bag = load && load.score > .66 && !(ring && Math.hypot(ring.x - load.x - 6, ring.y - load.y + 7) < 10) ? { x: load.x + 6, y: load.y - 7 } : null;
    // On the ground it has no ring beside it. A white one is mine.
    let rim = 0, chalk = 0; if (bag) for (const [a, b] of RINGED) { const i = (bag.y + b) * SIZE + bag.x + a; if (teal[i]) rim++; else if (Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) > 205) chalk++; }
    if (Math.max(rim, chalk) > RINGED.length * .1) for (const face of faces) { if (eyes ? (face.id === eyes) !== (chalk > rim) || (known && face.id === eyes) : chalk > rim) continue; let best = null; for (let y = Math.max(12, bag.y - 4); y <= Math.min(SIZE - 13, bag.y + 4); y++) for (let x = Math.max(12, bag.x - 4); x <= Math.min(SIZE - 13, bag.x + 4); x++) { const clear = []; DISC.forEach(([a, b], i) => { if (!spiked[(y + b) * SIZE + x + a]) clear.push(i); }); if (clear.length < DISC.length * .4) continue; const fit = partly(x, y, face, clear); if (fit > (best?.score || .2)) best = { id: face.id, x, y, mine: false, score: fit }; } if (best) all.push({ ...best, mine: chalk > rim, score: best.score + .5, bag: true }); }
    // Everyone gets the spot that suits the whole team best, so two agents standing together are not mixed up.
    // A broken bit of ring right beside a whole one is most likely part of the same.
    for (const item of all) if (item.weak && whole.some(([x, y]) => { const far = Math.hypot(x - item.x, y - item.y); return far > 5 && far < 14; })) item.score -= .08;
    const picks = faces.map(face => { const spots = []; for (const item of all.filter(item => item.id === face.id).sort((a, b) => b.score - a.score)) { if (!spots.some(other => Math.hypot(other.x - item.x, other.y - item.y) < 5)) spots.push(item); if (spots.length > 4) break; } return spots; });
    let got = [], top = 0; const choose = (i, chosen, sum) => { if (i === picks.length) { if (sum > top) { top = sum; got = [...chosen]; } return; } for (const item of picks[i]) if (!chosen.some(other => (item.mine && other.mine) || (item.bag && other.bag) || Math.hypot(other.x - item.x, other.y - item.y) < ((other.mine && item.own && item.fit > .6) || (item.mine && other.own && other.fit > .6) ? 3.5 : item.weak || other.weak ? 13 : 9))) { const tight = chosen.some(other => Math.hypot(other.x - item.x, other.y - item.y) < 14); chosen.push(item); choose(i + 1, chosen, sum + item.score - (tight ? .53 : .47)); chosen.pop(); } choose(i + 1, chosen, sum); }; choose(0, [], 0);
    // Two people almost on top of each other still both show a face that can only be theirs.
    for (const face of faces) if (!got.some(item => item.id === face.id)) { const item = all.filter(other => other.id === face.id && other.own && other.score > .6 && !(other.mine && got.some(one => one.mine))).sort((a, b) => b.score - a.score)[0]; if (item && got.every(other => { const far = Math.hypot(other.x - item.x, other.y - item.y); return far > 5.5; })) got.push({ ...item }); }
    // Whoever is alive but not found stands under someone else. Look again with only the part of the face that still shows.
    const pastel = i => { const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2]; return g > 105 && g - r > 20 && b > r - 8 && g - b < 60 && b - g < 30; };
    // Marked once per search: 1 beside someone already found, 2 right under them.
    const zones = new Uint8Array(SIZE * SIZE), shade = () => { zones.fill(0); for (const other of got) for (let y = Math.max(0, Math.floor(other.y) - 10); y <= Math.min(SIZE - 1, other.y + 10); y++) for (let x = Math.max(0, Math.floor(other.x) - 10); x <= Math.min(SIZE - 1, other.x + 10); x++) { const far = (other.x - x) ** 2 + (other.y - y) ** 2; if (far < 64) zones[y * SIZE + x] = 2; else if (far < 90 && !zones[y * SIZE + x]) zones[y * SIZE + x] = 1; } };
    const beside = (x, y) => !map || stands(x, y) || map.ground(map.place({ x: (x + .5) / SIZE * UNIT, y: (y + .5) / SIZE * UNIT }), 3) > .15;
    const covered = (x, y) => zones[y * SIZE + x] === 2;
    for (let left = faces.filter(face => !got.some(item => item.id === face.id)); left.length;) {
      shade(); const taken = got.some(other => other.mine); let best = null, guess = null; for (let y = 12; y < SIZE - 12; y++) for (let x = 12; x < SIZE - 12; x++) {
        if ((nearby && !nearby[y * SIZE + x]) || colour(x, y) < 3 || hud(x, y) || Math.hypot(x - SIZE / 2, y - SIZE / 2) > 186) continue; const near = got.some(other => Math.hypot(other.x - x, other.y - y) < 17); if (got.some(other => Math.hypot(other.x - x, other.y - y) < 3)) continue;
        let t = 0, w = 0, open = 0, around = 0; for (let k = 0, at = y * SIZE + x; k < RING_.n; k++) { const i = at + RING_.step[k]; if (zones[i] === 2) continue; open++; if (zones[i]) continue; if (teal[i] || (near && pastel(i))) { t++; around |= RING_.part[k]; } else if ((white[i] && !taken) || spiked[i]) { w++; around |= RING_.part[k]; } }
        const ring = open > 12 ? Math.max(t, w) / open : 0; if (ring < (near ? (open > RINGED.length * .75 ? .26 : open > RINGED.length * .5 ? .19 : .15) : .24) || sides(around) < (near ? 3 : 7) || (w > t && got.some(other => other.mine)) || !(near ? beside(x, y) : stands(x, y)) || (!near && scenery(x, y) > .3)) continue;
        const seen = []; DISC.forEach(([a, b], i) => { if (!covered(x + a, y + b) && !spiked[(y + b) * SIZE + x + a]) seen.push(i); }); if (seen.length < DISC.length * .28) continue;
        let bare = 0; for (const i of seen) { const p = ((y + DISC[i][1]) * SIZE + x + DISC[i][0]) * 4, high = Math.max(data[p], data[p + 1], data[p + 2]); if (high - Math.min(data[p], data[p + 1], data[p + 2]) < 18 && ((high > 100 && high < 138) || (high > 156 && high < 216))) bare++; } bare /= seen.length;
        // A turquoise ring that belongs to nobody yet belongs to whoever is missing, however smeared the face is.
        const loose = t > w && ring > .3 && sides(around) >= (near ? 6 : 8) && !got.some(other => Math.hypot(other.x - x, other.y - y) < 7) && portrait(x, y);
        for (const face of left) { const own = w > t && sides(around) >= 10 && AWAY.filter(([a, b]) => white[(y + b) * SIZE + x + a]).length < AWAY.length * .3; if ((eyes && (w > t) !== (face.id === eyes)) || isTheirs(x, y, face.id)) continue; const like = partly(x, y, face, seen), fit = eyes && own && like > -.2 ? Math.max(.22, like) : like; if (!fit) continue;
          const score = fit * (.62 + .38 * seen.length / DISC.length) + .3 * Math.min(.6, ring) - .3 * bare; const item = { id: face.id, x, y, mine: w > t, score: score + (own ? .12 : 0) + (loose ? .2 : 0), sure: Math.max(.2, Math.min(.6, score)), guess: !loose && !(w > t) && (score < .5 || (near && open > RINGED.length * .8)) }; if (fit > (loose ? .1 : own && eyes ? .21 : near || own ? .36 : .52) && item.score > (own ? .36 : near ? .4 : .6) && !(item.guess && near && open > RINGED.length * .8) && (!best || item.score > best.score)) best = item; if (near && (!guess || score > guess.score)) guess = item; }
      }
      // Sometimes the one whose view it is has the same ring as everyone else.
      if ((!best || (left.length === 1 && best.score < .6)) && left.some(face => face.id === eyes)) best = owns.sort((a, b) => b.score - a.score).find(item => !got.some(other => Math.hypot(other.x - item.x, other.y - item.y) < 9)) || best;
      // Under a teammate only a slice of my white ring shows, on the side where I am.
      if (left.some(face => face.id === eyes) && !(best?.id === eyes && !best.guess)) {
        let slice = null; for (const cream of [false, true]) if (!slice) for (const other of got) for (let y = Math.round(other.y) - 12; y <= other.y + 12; y++) for (let x = Math.round(other.x) - 12; x <= other.x + 12; x++) {
          const far = Math.hypot(x - other.x, y - other.y); if (far < 3 || far > 12.5 || x < 14 || y < 14 || x > SIZE - 15 || y > SIZE - 15 || hud(x, y) || !beside(x, y)) continue;
          const chalky = (u, v) => { const p = (v * SIZE + u) * 4; const high = Math.max(data[p], data[p + 1], data[p + 2]), least = Math.min(data[p], data[p + 1], data[p + 2]); return white[v * SIZE + u] || least > 170 || (cream && high > 185 && high - least < 48); }, open = (u, v) => !got.some(one => (one.x - u) ** 2 + (one.y - v) ** 2 < 74); let all = 0, w = 0, bits = 0, past = 0, beyond = 0, inner = 0, face = 0; for (const [u, v, part] of PALE) if (open(x + u, y + v)) { all++; if (chalky(x + u, y + v)) { w++; bits |= part; } } if (all < PALE.length * .2 || w < all * .32 || sides(bits) < 4) continue;
          for (const [u, v] of AWAY) if (open(x + u, y + v)) { beyond++; if (chalky(x + u, y + v)) past++; } for (const [u, v] of INNER) if (open(x + u, y + v)) { inner++; if (chalky(x + u, y + v)) face++; }
          const score = w / all - (beyond ? past / beyond : 0) - (inner ? face / inner : 0) * .6 + all / PALE.length * .25; if (score > (slice?.score || .34)) slice = { score, x, y };
        }
        if (slice) best = { id: eyes, x: slice.x, y: slice.y, mine: true, score: slice.score, sure: Math.max(.2, Math.min(.42, slice.score)) };
      }
      // Completely covered: right beside whoever is on top, and the board says it is a guess.
      best ||= guess && { ...guess, guess: true }; if (!best) { const on = got.find(item => item.mine) || got[0]; if (!on) break; best = { id: left[0].id, x: on.x + 5, y: on.y + 3, mine: false, score: 0, guess: true }; } got.push(best); left = left.filter(face => face.id !== best.id);
    }
    // A whole ring is somebody, even when the face in it is too unclear to say who. Whoever follows the game over time can tell.
    const spare = rings.sort((a, b) => b.t - a.t).reduce((list, item) => { if (!list.some(other => Math.hypot(other.x - item.x, other.y - item.y) < 7)) list.push(item); return list; }, []), somebody = spare.flatMap(({ x, y, t, marks }) => faces.flatMap((face, k) => face.id === eyes ? [] : [{ id: face.id, x, y, ring: t, score: .5 + Math.max(-.3, marks[k]) * .5 }]));
    const others = faces.flatMap(face => all.filter(item => item.id === face.id && !item.mine === (face.id !== eyes)).sort((a, b) => b.score - a.score).reduce((list, item) => { if (list.length < 4 && !list.some(other => Math.hypot(other.x - item.x, other.y - item.y) < 10)) list.push(item); return list; }, [])).concat(somebody).map(({ id, x, y, score, ring = .5 }) => ({ id, x: Math.round((x + .5) / SIZE * UNIT), y: Math.round((y + .5) / SIZE * UNIT), score, ring }));
    return Object.assign(got.map(({ id, x, y, mine, score, ring = .5, sure = Math.max(.2, Math.min(1, (score - .3) / .45)), guess = false }) => ({ id, guess, sure: guess ? .12 : sure, side: mine ? 'me' : 'team', score, ring, x: Math.round((x + .5) / SIZE * UNIT), y: Math.round((y + .5) / SIZE * UNIT) })), { others });
  };

  // Which ability a small icon shows, out of the ones the agents on that side have. Given as see-through pictures, MARK pixels wide.
  const MARK = 13, INK = []; for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) if (Math.hypot(x, y) <= 5.3) INK.push([x, y]);
  const FULL = []; for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) if (Math.hypot(x, y) <= 6.4) FULL.push([x, y]);
  const flat = values => { const mean = values.reduce((a, b) => a + b, 0) / values.length, moved = values.map(value => value - mean), long = Math.sqrt(moved.reduce((a, b) => a + b * b, 0)) || 1; return moved.map(value => value / long); };
  const markOf = (id, data, big = data, wide = MARK) => { const middle = (from, size) => ([x, y]) => from[((y + (size >> 1)) * size + x + (size >> 1)) * 4 + 3]; return { id, look: flat(INK.map(middle(data, MARK))), full: flat(FULL.map(middle(big, wide))) }; };
  // Omen's smoke on its way there: a white ring with a dot in it, or the icon of the ability itself.
  const ORB = (() => { const data = new Uint8ClampedArray(MARK * MARK * 4); for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) { const r = Math.hypot(x, y); data[((y + 6) * MARK + x + 6) * 4 + 3] = r > 2 && r < 4.8 ? 255 : r < .8 ? 90 : r >= 4.8 && r < 5.4 ? 90 : 0; } return markOf('omen.orb', data); })();
  const which = (data, spot, marks, least = .5, ahead = .08, more = false) => {
    const u = Math.round(spot.x / UNIT * SIZE - .5), v = Math.round(spot.y / UNIT * SIZE - .5), scores = marks.map(() => -1); if (!marks.length || u < 9 || v < 9 || u > SIZE - 10 || v > SIZE - 10) return more ? null : '';
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const seen = flat(FULL.map(([x, y]) => { const p = ((v + dy + y) * SIZE + u + dx + x) * 4; return spot.foe ? Math.max(data[p], data[p + 1], data[p + 2]) : Math.min(data[p], data[p + 1], data[p + 2]); })); marks.forEach((mark, k) => { const sum = seen.reduce((all, value, i) => all + value * mark.full[i], 0); if (sum > scores[k]) scores[k] = sum; }); }
    const order = scores.map((score, k) => ({ score, k })).sort((a, b) => b.score - a.score); const top = marks[order[0].k].id, next = order.find(({ k }) => marks[k].id !== top), id = order[0].score >= least && order[0].score - (next?.score ?? 0) >= ahead ? top : ''; return !more ? id : id ? { id, score: order[0].score } : null;
  };

  // Whose eyes these are, played or spectated: the four abilities at the bottom of the screen belong to that agent.
  const bar = ({ wide, shape }) => [-.1574, -.0525, .0522, .1569].map(off => ({ x: .5 + off * wide / shape, y: .93, w: .0232 * wide / shape, h: .0232 }));
  // Under each of them is a turquoise line for the charges that are left. It turns grey when they are used.
  const chargeLines = ({ wide, shape }) => [-.1574, -.0525, .0522, .1569].map(off => ({ x: .5 + off * wide / shape, y: .9703, w: .034 * wide / shape, h: .0042 }));
  const left = data => { let on = 0, grey = 0; for (let x = 0; x < MARK; x++) { let teal = 0, dull = 0; for (let y = 3; y < MARK - 3; y++) { const p = (y * MARK + x) * 4, r = data[p], g = data[p + 1], b = data[p + 2]; if (g > 120 && g - r > 45 && b - r > 15) teal++; else if (Math.max(r, g, b) - Math.min(r, g, b) < 40 && g > 95) dull++; } if (teal >= 3) on++; else if (dull >= 3) grey++; } return on + grey < MARK * .7 ? null : on / (on + grey); };
  // While the spike is down, a red triangle pulses where the round's clock was.
  const clock = ({ wide, shape }) => ({ x: .5, y: .042, w: .0533 * wide / shape, h: .03 });
  const planted = data => { let a = 0, b = 0, n = 0, m = 0; for (let y = 0; y < MARK; y++) { const half = 6.2 * (1 - y / 12.5); for (let x = 0; x < MARK; x++) { const p = (y * MARK + x) * 4, red = data[p] > 120 && data[p] - data[p + 1] > 70 && data[p] - data[p + 2] > 70, off = Math.abs(x - 6); if (off <= half) { n++; a += red; } else if (off > half + 1.5) { m++; b += red; } } } return a / n > .2 && b / m < .3; };
  // Everything one reading looks at, packed into one small picture: far less to hand over than a whole frame.
  const WHOLE = { x: .5, y: .5, w: .5, h: .42 }, PACK = { w: SIZE * 2 + 44, h: SIZE }, pack = place => [[place, SIZE, 0, 0], [closeUp(place), SIZE, SIZE, 0], ...slots(place).map((slot, i) => [slot, SLOT, SIZE * 2, i * SLOT]), ...[...bar(place), ...chargeLines(place), WHOLE, clock(place)].map((spot, i) => [spot, MARK, SIZE * 2 + 30, i * MARK])].map(([spot, size, u, v]) => ({ spot, size, u, v }));
  // A flash turns the whole screen white.
  const blind = data => { let n = 0; for (let i = 0; i < data.length; i += 4) if (Math.min(data[i], data[i + 1], data[i + 2]) > 212) n++; return n / (data.length / 4) > .82; };
  // Where someone looks is a lighter grey on the floor in front of them. Gives an angle on the minimap.
  const facing = (data, x, y) => {
    const seen = new Float32Array(36), size = new Float32Array(36); for (let t = 0; t < 36; t++) for (let r = 10; r <= 27; r += 1) { const a = t / 18 * Math.PI, u = Math.round(x + Math.cos(a) * r), v = Math.round(y + Math.sin(a) * r); if (u < 0 || v < 0 || u >= SIZE || v >= SIZE) continue; const p = (v * SIZE + u) * 4, high = Math.max(data[p], data[p + 1], data[p + 2]), low = Math.min(data[p], data[p + 1], data[p + 2]); if (high - low < 26 && low > 104 && high < 226) size[t]++; if (high - low < 26 && low > 150 && high < 226) seen[t]++; }
    let a = 0, b = 0, all = 0; for (let t = 0; t < 36; t++) { const w = size[t] > 3 ? seen[t] / 18 : 0; a += Math.cos(t / 18 * Math.PI) * w; b += Math.sin(t / 18 * Math.PI) * w; all += w; } return all > 1.2 && Math.hypot(a, b) / all > .5 ? Math.atan2(b, a) : null;
  };
  const viewer = (parts, marks) => {
    const seen = parts.map(data => flat(INK.map(([x, y]) => { const p = ((y + 6) * MARK + x + 6) * 4; return Math.min(data[p], data[p + 1], data[p + 2]); }))), sums = {};
    for (const mark of marks) { const [agent, slot] = mark.id.split('.'); if (!seen[slot]) continue; sums[agent] = (sums[agent] || 0) + Math.max(0, mark.look.reduce((sum, value, i) => sum + value * seen[slot][i], 0)); }
    const order = Object.entries(sums).sort((a, b) => b[1] - a[1]); return order.length && order[0][1] > 1.3 && order[0][1] - (order[1]?.[1] ?? 0) > .3 ? order[0][0] : '';
  };

  // Walls and long utility: straight or bent coloured strips across the floor. Mine keep their own colour, the enemy's are red.
  const strips = (data, map, taken, mint, sea) => {
    const n = SIZE * SIZE, hue = new Int16Array(n).fill(-1), done = new Uint8Array(n), found = [], real = (x, y) => map.place({ x: (x + .5) / SIZE * UNIT, y: (y + .5) / SIZE * UNIT }), floor = (x, y) => map.onFloor(real(x, y));
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      if (Math.hypot(x - SIZE / 2, y - SIZE / 2) > 186 || (y < 62 && x > 130) || taken.some(spot => (spot.x - x) ** 2 + (spot.y - y) ** 2 < 121)) continue;
      const p = (y * SIZE + x) * 4, r = data[p], g = data[p + 1], b = data[p + 2], most = Math.max(r, g, b), gap = most - Math.min(r, g, b); if (gap < (sea ? 40 : 58) || most < 105) continue;
      const turn = Math.round((most === r ? ((g - b) / gap + 6) % 6 : most === g ? (b - r) / gap + 2 : (r - g) / gap + 4) * 60); if ((gap < 58 && (turn < 220 || turn > 248)) || (turn > (gap > 110 && most > 190 ? 45 : 38) && turn < 68) || (turn > 158 && turn < 178 && !(mint && gap > 88 && most > 170))) continue; hue[y * SIZE + x] = turn; // yellow and turquoise are doors and sites, unless someone sets up walls in that colour
    }
    const apart = (a, b) => Math.abs((a - b + 540) % 360 - 180);
    // A blue X is where a teammate died. It is as tall as it is wide, and does not belong to a wall that runs past it.
    const cross = i => hue[i] > 200 && hue[i] < 219 && Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) - Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) > 100, met = new Uint8Array(n);
    for (let start = 0; start < n; start++) {
      if (met[start] || !cross(start)) continue; met[start] = 1; const all = [start]; for (let k = 0; k < all.length && all.length < 400; k++) { const x = all[k] % SIZE, y = all[k] / SIZE | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const u = x + dx, v = y + dy, j = v * SIZE + u; if (u < 0 || v < 0 || u >= SIZE || v >= SIZE || met[j] || !cross(j)) continue; met[j] = 1; all.push(j); } }
      if (all.length < 12 || all.length > 190) continue; const xs = all.map(i => i % SIZE), ys = all.map(i => i / SIZE | 0), wide = Math.max(...xs) - Math.min(...xs) + 1, high = Math.max(...ys) - Math.min(...ys) + 1; if (Math.max(wide, high) > 17 || Math.min(wide, high) < 5 || Math.max(wide, high) / Math.min(wide, high) > 2) continue;
      const mx = xs.reduce((a, b) => a + b, 0) / all.length, my = ys.reduce((a, b) => a + b, 0) / all.length; let a = 0, b = 0, c = 0; xs.forEach((x, i) => { a += (x - mx) ** 2; b += (x - mx) * (ys[i] - my); c += (ys[i] - my) ** 2; }); const half = (a + c) / 2, rest = Math.hypot((a - c) / 2, b); if ((half + rest) / Math.max(1, half - rest) > 4.5) continue;
      for (const i of all) { const x = i % SIZE, y = i / SIZE | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const j = (y + dy) * SIZE + x + dx; if (hue[j] > 196 && hue[j] < 223) hue[j] = -1; } }
    }
    for (let start = 0; start < n; start++) {
      if (hue[start] < 0 || done[start]) continue; done[start] = 1; const all = [start]; for (let k = 0; k < all.length && all.length < 5200; k++) { const i = all[k], x = i % SIZE, y = i / SIZE | 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const u = x + dx, v = y + dy, j = v * SIZE + u; if (u < 0 || v < 0 || u >= SIZE || v >= SIZE || done[j] || hue[j] < 0 || apart(hue[j], hue[i]) > 16) continue; done[j] = 1; all.push(j); } }
      if (all.length < 45 || all.length > 5000) continue; const spots = all.map(i => [i % SIZE, i / SIZE | 0]); if (spots.filter(([x, y]) => floor(x, y)).length < all.length * (all.length > 700 ? .4 : .66)) continue;
      // Walk along it from one end to the other.
      const own = new Set(all), walk = from => { const steps = new Map([[from, 0]]), list = [from]; for (let k = 0; k < list.length; k++) { const i = list[k], x = i % SIZE, y = i / SIZE | 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const j = (y + dy) * SIZE + x + dx; if (own.has(j) && !steps.has(j)) { steps.set(j, steps.get(i) + Math.max(1, Math.hypot(dx, dy))); list.push(j); } } } return { steps, last: list.reduce((a, b) => steps.get(b) > steps.get(a) ? b : a) }; };
      const { steps, last } = walk(walk(start).last), long = steps.get(last), wide = all.length / Math.max(1, long), stub = ((mint && hue[start] > 158 && hue[start] < 178) || (sea && hue[start] > 219 && hue[start] < 248)) && long > 11 && wide < 5.5 && long / wide > 2.1; if ((long < 22 && !stub) || wide > 13 || (long / wide < 3.2 && !stub)) continue;
      const parts = Math.max(1, Math.min(20, Math.round(long / 9))), sums = Array.from({ length: parts + 1 }, () => [0, 0, 0]); for (const [i, d] of steps) { const sum = sums[Math.min(parts, Math.round(d / long * parts))]; sum[0] += i % SIZE; sum[1] += i / SIZE | 0; sum[2]++; }
      const line = sums.filter(sum => sum[2]).map(sum => [sum[0] / sum[2], sum[1] / sum[2]]); if (line.length < 2) continue;
      const thick = sums.slice(1, -1).map(sum => sum[2]).sort((a, b) => a - b), even = thick.length ? thick[0] / Math.max(1, thick[thick.length >> 1]) : 1;
      // The floor beside it is grey. Scenery has more scenery beside it.
      let grey = 0, sides = 0; line.forEach(([x, y], i) => { const [a, b] = line[Math.max(0, i - 1)], [c, d] = line[Math.min(line.length - 1, i + 1)], size = Math.hypot(c - a, d - b) || 1; for (const way of [-1, 1]) { const u = Math.round(x - (d - b) / size * way * (wide / 2 + 5)), v = Math.round(y + (c - a) / size * way * (wide / 2 + 5)); if (!floor(u, v)) continue; const p = (v * SIZE + u) * 4; sides++; if (Math.max(data[p], data[p + 1], data[p + 2]) - Math.min(data[p], data[p + 1], data[p + 2]) < 40) grey++; } }); if (sides < (long < 22 ? 2 : 3) || grey / sides < .74) continue;
      const tones = all.map(i => hue[i]).sort((a, b) => a - b), tone = tones[tones.length >> 1]; found.push({ line, long, wide, tone, even, foe: tone < 14 || tone > 344 });
    }
    // The edge of something round, such as how far a recon bolt sees, comes in as bent pieces. Together they are one ring, not walls.
    // A wall that was bent is part of a circle as well, so one piece alone has to go most of the way round.
    const rings = [], circle = ([ax, ay], [bx, by], [cx, cy]) => { const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by)); if (Math.abs(d) < 1) return null; const a = ax * ax + ay * ay, b = bx * bx + by * by, c = cx * cx + cy * cy, x = (a * (by - cy) + b * (cy - ay) + c * (ay - by)) / d, y = (a * (cx - bx) + b * (ax - cx) + c * (bx - ax)) / d; return { x, y, r: Math.hypot(ax - x, ay - y) }; };
    for (let again = true; again;) {
      again = false; let best = null; const thin = found.filter(strip => strip.wide < 6 && strip.line.length > 2); for (const one of thin) for (const two of thin) {
        if (apart(one.tone, two.tone) > 10) continue; const mid = strip => strip.line[strip.line.length >> 1], ring = one === two ? circle(one.line[0], mid(one), one.line.at(-1)) : circle(mid(one), two.line[0], two.line.at(-1)); if (!ring || ring.r < 14 || ring.r > 150) continue;
        let on = 0, sum = 0; for (let k = 0; k < 90; k++) { const c = Math.cos(k * Math.PI / 45), s = Math.sin(k * Math.PI / 45); for (const off of [0, -1, 1, -2, 2]) { const x = Math.round(ring.x + c * (ring.r + off)), y = Math.round(ring.y + s * (ring.r + off)), i = y * SIZE + x; if (x >= 0 && y >= 0 && x < SIZE && y < SIZE && hue[i] >= 0 && apart(hue[i], one.tone) < 14) { on++; sum += off; break; } } } if (on > (one !== two || one.foe ? 34 : one.wide > 4.2 ? 78 : 60) && (!best || on > best.on)) best = { ...ring, on, tone: one.tone, foe: one.foe };
      }
      if (!best) continue; const part = strip => strip.line.filter(([x, y]) => Math.abs(Math.hypot(x - best.x, y - best.y) - best.r) < 3.5).length / strip.line.length, left = found.filter(strip => !(apart(strip.tone, best.tone) < 16 && part(strip) > .7)); if (left.length === found.length) continue; found.splice(0, found.length, ...left); rings.push(best); again = true;
    }
    // Pieces of one wall, cut by an icon on top of it.
    for (let again = true; again;) { again = false; for (let i = 0; i < found.length && !again; i++) for (let j = 0; j < found.length && !again; j++) { if (i === j || apart(found[i].tone, found[j].tone) > 12 || (crosses(found[i]) && found[j].tone > 219) || (crosses(found[j]) && found[i].tone > 219)) continue; const a = found[i], b = found[j]; for (const one of [a.line, [...a.line].reverse()]) for (const two of [b.line, [...b.line].reverse()]) { if (again) break; const [px, py] = one.at(-1), [qx, qy] = two[0], [ox, oy] = one.at(-2), [rx, ry] = two[1], gap = Math.hypot(qx - px, qy - py), way = Math.atan2(py - oy, px - ox), next = Math.atan2(ry - qy, rx - qx); if (gap > 30 || Math.cos(way - next) < .86 || (gap > 6 && Math.cos(way - Math.atan2(qy - py, qx - px)) < .8)) continue; found[i] = { ...a, line: [...one, ...two].slice(0, 24), long: a.long + b.long + gap, wide: (a.wide + b.wide) / 2 }; found.splice(j, 1); again = true; } } }
    return { walls: found, rings };
  };
  // How far a recon bolt sees is a thin ring in the colour of whoever shot it. Doors, sites and scenery are yellow too, so only a
  // whole circle counts, and only in a size that one of their abilities has. My own team's is a faint turquoise.
  const AROUND = Array.from({ length: 90 }, (_, k) => [Math.cos(k * Math.PI / 45), Math.sin(k * Math.PI / 45)]);
  const halos = (data, sizes, mine) => {
    const list = []; for (const size of sizes) for (let r = Math.round(size * .87); r <= size * 1.08; r += 3) if (!list.some(other => Math.abs(other - r) < 2)) list.push(r);
    const rings = [], free = (x, y) => x > 1 && y > 1 && x < SIZE - 2 && y < SIZE - 2 && !(y < 64 && x > 128) && Math.hypot(x - SIZE / 2, y - SIZE / 2) < 187; if (!sizes.length) return rings;
    for (const what of mine ? ['teal'] : ['yellow', 'purple']) {
      const on = new Uint8Array(SIZE * SIZE); for (let i = 0; i < on.length; i++) { const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2]; if (what === 'teal' ? g > 78 && g - r > 26 && b - r > 10 && b - g < 8 : what === 'yellow' ? r > 140 && g > 125 && b < r * .62 && r - g < 50 && g - r < 25 : b > 130 && r > 105 && g < 125 && b - g > 55 && r - g > 20) on[i] = 1; }
      const dots = []; for (let y = 8; y < SIZE - 8; y++) for (let x = 8; x < SIZE - 8; x++) { const i = y * SIZE + x; if (on[i] && free(x, y) && [6, SIZE * 6, SIZE * 5 + 5, SIZE * 5 - 5].some(step => !on[i - step] && !on[i + step])) dots.push([x, y]); } if (dots.length < 90) continue;
      const most = mine ? 450 : 1000, some = dots.length > most ? dots.filter((_, i) => i % Math.ceil(dots.length / most) === 0) : dots; let best = null; const tops = []; for (const size of list) {
        const half = SIZE / 2, votes = new Uint16Array(half * half), steps = Array.from({ length: 72 }, (_, k) => [Math.cos(k * Math.PI / 36) * size, Math.sin(k * Math.PI / 36) * size]); for (const [x, y] of some) for (const [dx, dy] of steps) { const u = (x + dx) >> 1, v = (y + dy) >> 1; if (u >= 0 && v >= 0 && u < half && v < half) votes[v * half + u]++; }
        let top = 0; for (let i = 1; i < votes.length; i++) if (votes[i] > votes[top]) top = i; if (votes[top] > 13) tops.push({ n: votes[top], size, cx: top % half * 2 + 1, cy: (top / half | 0) * 2 + 1 });
      }
      for (const { size, cx, cy } of tops.sort((a, b) => b.n - a.n).slice(0, 2)) {
        for (let r = size - 2; r <= size + 2; r++) for (let y = cy - 3; y <= cy + 3; y++) for (let x = cx - 3; x <= cx + 3; x++) {
          let some = 0, near = 0; for (let k = 0; k < 90; k += 5) { const u = x + AROUND[k][0] * r, v = y + AROUND[k][1] * r; if (!free(u, v)) continue; some++; const a = Math.round(u), b = Math.round(v) * SIZE; if (on[b + a] || on[b + a + 1] || on[b + a - 1] || on[b + a + SIZE] || on[b + a - SIZE]) near++; } if (near < some * .55) continue;
          let seen = 0, hit = 0, thick = 0; for (let k = 0; k < 90; k++) { const [c, s] = AROUND[k], at = far => { const u = Math.round(x + c * far), v = Math.round(y + s * far); return u >= 0 && v >= 0 && u < SIZE && v < SIZE && on[v * SIZE + u]; }; if (!free(x + c * r, y + s * r)) continue; seen++; if (at(r) || at(r + 1) || at(r - 1)) { hit++; if (at(r + 6) && at(r - 6)) thick++; } }
          if (seen > 44 && hit > seen * .74 && thick < hit * .3 && (!best || hit / seen > best.on)) best = { x, y, r, on: hit / seen, tone: what === 'teal' ? 168 : what === 'yellow' ? 54 : 285, foe: !mine, circle: true };
        }
      }
      if (best) rings.push(best);
    } return rings;
  };
  // Which ability drew it: the colour first, then how wide and how long that ability can be.
  // Neon's is one solid blue line from where she ran. Harbor's is thinner and nearer purple, and his icon travels at its tip.
  const TONES = { 'neon.0': [192, 219], 'harbor.1': [222, 250], 'viper.2': [85, 157], 'phoenix.0': [15, 45], 'astra.3': [243, 312], 'sage.0': [158, 192], 'cypher.0': [158, 192], 'vyse.1': [243, 312], 'deadlock.2': [158, 200], 'sova.3': [178, 200], 'iso.0': [243, 300] };
  const DRAWN = { 'neon.0': 1.9, 'harbor.1': 1.3 };
  // Crosses that mark deaths side by side look like a short blue wall. They have a blue of their own.
  const crosses = strip => strip.tone > 207 && strip.tone < 219 && strip.long < 46;
  const wallOf = (strip, kits, metre) => {
    const long = strip.long / metre, wide = strip.wide / metre, list = kits.filter(ability => ['line', 'bar', 'lane'].includes(ability.shape) && long < ability.size * 1.2 + 3 && (long > 14 || strip.even > .45) && (ability.shape !== 'line' || wide < 3.2)).map(ability => { const tone = TONES[ability.id], fits = !strip.foe && tone && strip.tone >= tone[0] && strip.tone <= tone[1]; return { id: ability.id, off: (fits ? 0 : strip.foe ? 1 : tone ? 3 : 1.6) + Math.abs(Math.log((wide + .6) / (Math.max(DRAWN[ability.id] || ability.wide, 1.1) + .6))) + (ability.icon === 'wall' ? 0 : .3) }; }).sort((a, b) => a.off - b.off);
    return list.length && list[0].off < 2.6 ? list[0].id : 'wall';
  };

  // These never leave an icon on the minimap: they are drawn as themselves, or are something the agent does.
  const NEVER = new Set(['harbor.3', 'omen.1', 'omen.2', 'omen.3', 'phoenix.0', 'phoenix.1', 'phoenix.2', 'reyna.1', 'reyna.2', 'reyna.3', 'brimstone.2', 'brimstone.3', 'sova.1', 'sova.3', 'astra.3', 'fade.3', 'chamber.1', 'chamber.3', 'cypher.3', 'deadlock.3', 'kayo.1', 'kayo.3', 'skye.0', 'tejo.3', 'miks.1', 'miks.3', 'waylay.1', 'waylay.3', 'hush.0', ...['neon', 'jett', 'breach', 'sage', 'iso', 'clove'].flatMap(id => [0, 1, 2, 3].map(i => id + '.' + i))]);
  // Everything the minimap shows at one moment, on the real map. `grab` gives the pixels of a part of the picture,
  // While a door on Lotus turns, the game puts a large black icon on it, always on the same two spots. It is nobody's utility.
  const DOORS = { lotus: [[8437, 5235], [3330, 5610]] };
  const doors = (data, map) => (DOORS[map.id] || []).flatMap(([x, y]) => {
    const spot = map.unplace({ x, y }), cx = Math.round(spot.x / UNIT * SIZE - .5), cy = Math.round(spot.y / UNIT * SIZE - .5); let best = 0;
    for (let v = cy - 7; v <= cy + 7; v++) for (let u = cx - 7; u <= cx + 7; u++) {
      if (u < 16 || v < 16 || u > SIZE - 17 || v > SIZE - 17) continue; let black = 0; for (const [a, b] of [[9, 0], [-9, 0], [0, 9], [0, -9], [6, 6], [-6, 6], [6, -6], [-6, -6]]) { const p = ((v + b) * SIZE + u + a) * 4; if (Math.max(data[p], data[p + 1], data[p + 2]) < 45) black++; } if (black < 6) continue; let all = 0, dark = 0, white = 0, edge = 0, past = 0;
      for (let b = -15; b <= 15; b++) for (let a = -15; a <= 15; a++) { const far = Math.hypot(a, b), p = ((v + b) * SIZE + u + a) * 4; if (far <= 10.4) { all++; if (Math.max(data[p], data[p + 1], data[p + 2]) < 45) dark++; else if (Math.min(data[p], data[p + 1], data[p + 2]) > 165) white++; } else if (far > 13 && far < 15.4) { edge++; if (Math.max(data[p], data[p + 1], data[p + 2]) < 45) past++; } }
      if (dark > all * .55 && white > all * .09 && white < all * .3 && dark + white > all * .76 && past < edge * .5) best = Math.max(best, dark + white - past);
    }
    return best ? [{ kind: 'utility', what: 'door', side: 'team', x, y }] : [];
  });

  // `hints` are maps it is likely to be, `team` everyone seen on my side so far, `marks` the ability icons of some agents.
  // Some icons are see-through, so their disc is only dark next to what is around it. These have to match an ability clearly.
  const hoop = (r, n) => Array.from({ length: n }, (_, i) => [Math.round(Math.cos(i / n * Math.PI * 2) * r), Math.round(Math.sin(i / n * Math.PI * 2) * r)]), HALO = [hoop(6.6, 28), hoop(8, 28)], BEYOND = [hoop(10, 28), hoop(11.4, 28)];
  const faint = data => {
    const bright = new Uint8Array(SIZE * SIZE); for (let i = 0; i < bright.length; i++) bright[i] = Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]); const high = (x, y) => bright[y * SIZE + x], low = (x, y) => { const p = (y * SIZE + x) * 4; return Math.min(data[p], data[p + 1], data[p + 2]); }, found = [], limit = (SIZE * .45) ** 2, down = 7 * SIZE;
    for (let y = 16; y < SIZE - 16; y++) for (let x = 16, i = y * SIZE + 16; x < SIZE - 16; x++, i++) {
      if ((bright[i - down] < 100) + (bright[i + down] < 100) + (bright[i - 7] < 100) + (bright[i + 7] < 100) < 2 || (x - SIZE / 2) ** 2 + (y - SIZE / 2) ** 2 > limit) continue; let best = 0; for (const size of [0, 1]) { let dark = 0, sum = 0; for (const [a, b] of HALO[size]) { const v = high(x + a, y + b); if (v < 100) dark++; sum += Math.min(v, 160); } if (dark < 20) continue; let out = 0; for (const [a, b] of BEYOND[size]) if (high(x + a, y + b) > sum / 28 + 22) out++; if (out >= 14) best = Math.max(best, dark + out / 2); }
      if (!best) continue; let white = 0; for (const [a, b] of INK) if (low(x + a, y + b) > 150) white++; white /= INK.length; if (white > .14 && white < .72) found.push({ x, y, score: best });
    }
    return found.sort((a, b) => b.score - a.score).reduce((list, item) => { if (!list.some(other => Math.hypot(other.x - item.x, other.y - item.y) < 8)) list.push(item); return list; }, []);
  };
  // `last` is what the reading before this one left in `trail`: then the map is held where it was and everyone is looked for around
  // their last spot, which takes a fraction of the time. `people` leaves utility out, `wide` looks for whoever was lost everywhere.
  const scene = async ({ grab, width, height, pictures, hints = [], team = [], marks, kits = {}, spans = {}, last = null, place = null, people = false, wide = false, reach = 11 }) => {
    const plan = id => pictures.plans.filter(item => item.id === id), known = hints.map(id => plan(id)[0]).filter(Boolean), middle = GRID / 2 - .5;
    const where = data => {
      for (const home of known) { const got = everyTurn(data, home); if (got?.fit > SURE * 1.7) return { fit: got.fit, ...laid(home, { id: home.id, score: 1, at: { angle: got.angle, scale: got.zoom, x: middle, y: middle } }, { cx: middle, cy: middle }) }; }
      const got = locate(data, SIZE, pictures.plans) || known.reduce((sum, home) => sum || locate(data, SIZE, [home]), null), home = got && plan(got.id)[0]; if (!home?.walls || Math.abs(got.at.scale - 1.158) > 1e-6) return got;
      // The walls have to lie on the walls. Anything else that is grey can look like a floor.
      const fit = settle(home.walls, lines(data), got.at.angle, 1.158, [.0015], 1, true).fit; return fit > SURE ? got : null;
    };
    const again = last && grab(last.place, SIZE), found = last ? { place: last.place, tokens: [] } : place ? { place, tokens: tokensOf(merge(read(grab(place, SIZE)), read(grab(closeUp(place), SIZE)))) } : find(place => grab(place, SIZE), width, height, where); if (!found) return null; const data = again || grab(found.place, SIZE), map = last ? hold(data, plan(last.map)[0], last) : where(data); if (!map) return last ? null : { map: '', tokens: [], hidden: [], alive: { team: [], foe: [] } };
    if (last && !people) found.tokens = tokensOf(read(data, true));
    const up = { team: [], foe: [] }; for (const slot of slots(found.place)) { const id = alive(grab(slot, SLOT), pictures.heads, slot.side === 'foe'); if (id) up[slot.side].push(id); }
    const eyes = up.team.length ? viewer(bar(found.place).map(spot => grab(spot, MARK)), await marks(up.team)) : '', signs = async ids => [...(await marks(ids)).filter(mark => !NEVER.has(mark.id)), ...(ids.includes('omen') ? [ORB, ...(await marks(['omen'])).filter(mark => mark.id === 'omen.2').map(mark => ({ ...mark, id: 'omen.orb' }))] : [])], faces = ids => pictures.faces.filter(face => ids.includes(face.id)), person = token => token.kind === 'agent' && token.from; let tokens = found.tokens;
    let nearby = null; if (last && !(wide && up.team.some(id => !last.spots[id] || last.lost.includes(id)))) { nearby = new Uint8Array(SIZE * SIZE); for (const id of up.team) if (last.spots[id]) { const spot = map.unplace(last.spots[id]), u = Math.round(spot.x / UNIT * SIZE - .5), v = Math.round(spot.y / UNIT * SIZE - .5); for (let y = Math.max(0, v - reach); y <= Math.min(SIZE - 1, v + reach); y++) for (let x = Math.max(0, u - reach); x <= Math.min(SIZE - 1, u + reach); x++) nearby[y * SIZE + x] = 1; } }
    const theirs = rivals(data, up.foe.length ? faces(up.foe) : pictures.faces, map), squad = up.team.length ? crew(data, faces(up.team), map, eyes, badges(found.place), nearby, theirs) : null, turned = Math.atan2(map.place({ x: UNIT * .6, y: UNIT / 2 }).y - map.place({ x: UNIT / 2, y: UNIT / 2 }).y, map.place({ x: UNIT * .6, y: UNIT / 2 }).x - map.place({ x: UNIT / 2, y: UNIT / 2 }).x);
    if (squad) tokens = [...squad.map(({ id, side, x, y, guess, sure, ring }) => ({ kind: 'agent', what: id, side, x, y, guess, sure, ring })), ...tokens.filter(token => !person(token) || token.side === 'foe')];
    else { const people = tokens.filter(token => person(token) && token.side !== 'foe'), names = who(data, people.map(token => token.from), pictures.faces); people.forEach((token, i) => { token.what = names[i]; }); tokens = tokens.filter(token => { if (!people.includes(token) || token.what) return true; const u = Math.round(token.from.x / UNIT * SIZE - .5), v = Math.round(token.from.y / UNIT * SIZE - .5); let white = 0; for (const [x, y] of CORE) { const p = ((v + y) * SIZE + u + x) * 4; if (Math.min(data[p], data[p + 1], data[p + 2]) > 150) white++; } return white < CORE.length * .5; }); }
    // An enemy icon is one of the enemies still alive. Anything left over was not a person.
    const units = value => Math.round((value + .5) / SIZE * UNIT), pix = value => value / UNIT * SIZE - .5, held = carried(data, tokens.filter(token => token.kind === 'agent' && token.side !== 'foe').map(({ what, x, y }) => ({ id: what, x: pix(x), y: pix(y) })));
    if (held && (held.score > .69 || !tokens.some(token => token.kind === 'spike'))) tokens = [...tokens.filter(token => token.kind !== 'spike'), { kind: 'spike', x: units(held.x), y: units(held.y), ...(held.by ? { by: held.by } : {}) }];
    for (const token of tokens) if (token.kind === 'spike' && !token.by) { const owner = tokens.find(other => other.kind === 'agent' && other.side !== 'foe' && other.what && Math.hypot(pix(token.x) - pix(other.x) + 6, pix(token.y) - pix(other.y) - 6.5) < 4); if (owner) token.by = owner.what; }
    // Without much of a ring, someone who is on both teams could be either. It is theirs when mine has a clear ring somewhere else.
    const mineToo = item => !item.clear && item.ring < .13 && up.team.includes(item.id) && !tokens.some(other => other.kind === 'agent' && other.side !== 'foe' && other.what === item.id && !other.guess && other.ring > .28 && Math.hypot(other.x - units(item.x), other.y - units(item.y)) > UNIT * .06);
    const seenFoes = theirs.filter(item => !mineToo(item)).filter(item => (up.foe.length || item.fit > .6) && !tokens.some(other => other.kind === 'agent' && other.side !== 'foe' && other.what === item.id && Math.hypot(other.x - units(item.x), other.y - units(item.y)) < UNIT * .03) && (item.clear || !tokens.some(other => (other.kind === 'spike' || (other.kind === 'agent' && other.side !== 'foe')) && Math.hypot(other.x - units(item.x), other.y - units(item.y)) < UNIT * .03))).map(({ id, x, y }) => ({ kind: 'agent', what: id, side: 'foe', x: units(x), y: units(y) }));
    // What is left on their side is a question mark where someone was last seen. Pink hair on a teammate is not one.
    tokens = [...seenFoes, ...tokens.filter(token => token.kind !== 'agent' || token.side !== 'foe' || (!token.from && map.ground(map.place(token), 2) > 0 && !tokens.some(other => other.kind === 'agent' && other.side !== 'foe' && Math.hypot(other.x - token.x, other.y - token.y) < UNIT * .03) && !seenFoes.some(other => Math.hypot(other.x - token.x, other.y - token.y) < UNIT * .035)))].map(({ from, ...token }) => token);
    // A smoke is dark all through. With something white in it, it is an icon that a rough recording has smeared.
    for (const token of tokens) if (token.what === 'smoke') { const u = Math.round(token.x / UNIT * SIZE - .5), v = Math.round(token.y / UNIT * SIZE - .5); let white = 0; for (const [x, y] of INK) { const p = ((v + y) * SIZE + u + x) * 4; if (Math.min(data[p], data[p + 1], data[p + 2]) > 150) white++; } if (white > INK.length * .1) token.what = 'gadget'; }
    // Dark gaps between walls look like smokes too, but a smoke is thrown onto the floor.
    tokens = tokens.filter(token => token.what !== 'smoke' || map.ground(map.place(token), 2) >= .5);
    // Icons of utility: first the agents alive, then everyone seen on that side, then every agent if it is very clear.
    for (const side of ['team', 'foe']) for (const token of tokens.filter(item => item.what === 'gadget' && item.side === side)) {
      // Whoever put it there may be dead by now, so everyone who played on that side counts. A far better match from anyone else means it is not theirs.
      const spot = { ...token, foe: side === 'foe' }, own = side === 'team' ? [...new Set([...up.team, ...team])] : up.foe, mine = own.length ? which(data, spot, await signs(own), .42, .05, true) : null, any = which(data, spot, await signs(pictures.faces.map(face => face.id)), .62, .08, true);
      token.what = (any && !(side === 'team' && new Set([...up.team, ...team]).size > 4) && (!mine || any.score > mine.score + .16) ? any : mine)?.id || '';
    }
    // Some belong to someone who has died since, so a clearly better match from anyone else wins.
    if (up.team.length && !people) { const own = await signs([...new Set([...up.team, ...team])]), any = await signs(pictures.faces.map(face => face.id)); for (const { x, y, score } of faint(data)) { if (score < 32) continue; const token = { kind: 'utility', what: 'gadget', side: 'team', x: (x + .5) / SIZE * UNIT, y: (y + .5) / SIZE * UNIT }; if (tokens.some(other => (other.what || other.kind !== 'utility') && Math.hypot(other.x - token.x, other.y - token.y) < UNIT * .022)) continue; const what = map.ground(map.place(token), 2) > .25 && ((new Set([...up.team, ...team]).size < 5 && which(data, token, any, .6, .08)) || which(data, token, own, .5, .05)); if (what) tokens.push({ ...token, what }); } }
    // Walls, on their exact line. A thin turquoise line straight up from my own icon is only where I am aiming.
    const pixel = token => ({ x: token.x / UNIT * SIZE - .5, y: token.y / UNIT * SIZE - .5 }), corner = map.place({ x: 0, y: 0 }), edge = map.place({ x: UNIT, y: 0 }), metre = SIZE / (Math.hypot(edge.x - corner.x, edge.y - corner.y) / UNIT * (spans[map.id] || 135)), here = tokens.map(pixel), abilities = ids => ids.flatMap(id => kits[id] || []), walls = [];
    const mates = new Set([...up.team, ...team]), drawn = people ? { walls: [], rings: [] } : strips(data, map, here, [...up.team, ...team].some(id => ['sage', 'cypher', 'deadlock'].includes(id)), mates.has('harbor') || mates.size < 5), family = foe => abilities(foe ? (up.foe.length ? up.foe : pictures.faces.map(face => face.id)) : [...new Set([...up.team, ...team])]);
    const round = foe => halos(data, family(foe).filter(ability => ability.shape === 'circle' && ability.size >= (foe ? 9 : 20)).map(ability => ability.size * metre), !foe);
    if (!people) drawn.rings.push(...[...round(true), ...round(false)].filter(ring => !drawn.rings.some(other => Math.hypot(other.x - ring.x, other.y - ring.y) < 8 && Math.abs(other.r - ring.r) < 6)));
    // A ring is as wide as the ability it belongs to, and that ability's icon is in the middle of it.
    for (const ring of drawn.rings) {
      if (ring.foe) tokens = tokens.filter(token => token.kind !== 'spike' || token.by || Math.abs(Math.hypot(pixel(token).x - ring.x, pixel(token).y - ring.y) - ring.r) > 11); // a piece of it can look like the spike
      const spot = map.place({ x: (ring.x + .5) / SIZE * UNIT, y: (ring.y + .5) / SIZE * UNIT }), side = ring.foe ? 'foe' : 'team', off = ability => Math.abs(Math.log(ability.size * metre / ring.r)), list = family(ring.foe).filter(ability => ability.shape === 'circle' && off(ability) < .16).sort((a, b) => off(a) - off(b)); if (!list.length) continue;
      const at = { x: (ring.x + .5) / SIZE * UNIT, y: (ring.y + .5) / SIZE * UNIT, foe: ring.foe }, sign = list.length > 1 ? which(data, at, (await marks([...new Set(list.map(ability => ability.id.split('.')[0]))])).filter(mark => list.some(ability => ability.id === mark.id)), .3, 0) : ''; tokens = tokens.filter(token => token.kind !== 'utility' || Math.hypot(token.x - at.x, token.y - at.y) > UNIT * .02); walls.push({ kind: 'utility', what: sign || list[0].id, side, x: spot.x, y: spot.y, round: ring.circle ? 2 : 1 });
    }
    for (const strip of drawn.walls) {
      if (drawn.rings.some(ring => strip.line.every(([x, y]) => Math.hypot(x - ring.x, y - ring.y) < 13))) continue; // the red edge of the icon in the middle of a ring
      const me = tokens.filter(token => token.side === 'me').map(pixel)[0], ends = [strip.line[0], strip.line.at(-1)]; if (strip.wide < 5.4 && strip.tone > 176 && strip.tone < 188 && Math.abs(ends[0][0] - ends[1][0]) < 5 && (!me || Math.min(...ends.map(([x]) => Math.abs(x - me.x))) < 14)) continue;
      const named = wallOf(strip, family(strip.foe), metre), what = named === 'wall' && !strip.foe && mates.size < 5 && !mates.has('harbor') && strip.tone > 221 && strip.tone < 242 && strip.wide / metre < 2.4 && strip.long > metre * 9 ? 'harbor.1' : named, owner = tokens.find(token => token.kind === 'agent' && token.what === what.split('.')[0] && (token.side === 'foe') === strip.foe), from = owner && pixel(owner);
      if (what === 'wall' || crosses(strip) || (strip.tone > 158 && strip.tone < 178 && !['sage.0', 'cypher.0', 'deadlock.2'].includes(what)) || (what === 'sage.0' && strip.wide / metre > 3) || (strip.long < 22 && !tokens.some(token => token.kind === 'agent' && ends.some(([x, y]) => { const at = pixel(token); return Math.hypot(at.x - x, at.y - y) < 17; })))) continue; const under = strip.line.map(([x, y]) => map.ground(map.place({ x: (x + .5) / SIZE * UNIT, y: (y + .5) / SIZE * UNIT }), 2)); const over = under.reduce((a, b) => a + b, 0) / under.length; if (over < .4) continue; const line = from && Math.hypot(ends[1][0] - from.x, ends[1][1] - from.y) < Math.hypot(ends[0][0] - from.x, ends[0][1] - from.y) ? [...strip.line].reverse() : strip.line, real = line.map(([x, y]) => map.place({ x: (x + .5) / SIZE * UNIT, y: (y + .5) / SIZE * UNIT }));
      const start = { x: Math.max(0, Math.min(UNIT, real[0].x)), y: Math.max(0, Math.min(UNIT, real[0].y)) }; walls.push({ kind: 'utility', what, side: strip.foe ? 'foe' : 'team', ...start, path: real.map(spot => [spot.x - start.x, spot.y - start.y]), tone: strip.tone, wide: +(strip.wide / metre).toFixed(2) });
    }
    // Whoever stands in a beam cuts it in two, so pieces on one line are one beam. It starts at Sova, who can be hidden under it.
    for (const side of ['team', 'foe']) {
      const pieces = walls.filter(wall => wall.what === 'sova.3' && wall.side === side); if (!pieces.length) continue; const ends = pieces.flatMap(wall => [[wall.x, wall.y], [wall.x + wall.path.at(-1)[0], wall.y + wall.path.at(-1)[1]]]); let [a, b, far] = [ends[0], ends[1], 0]; for (const p of ends) for (const q of ends) { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d > far) [a, b, far] = [p, q, d]; }
      if (ends.some(([x, y]) => Math.abs((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / far > UNIT * .02)) continue; const owner = tokens.find(token => token.kind === 'agent' && token.what === 'sova' && (token.side === 'foe') === (side === 'foe')), at = owner && map.place(owner); const shows = ([x, y]) => { let top = 0; const back = map.unplace({ x, y }), u = Math.round(back.x / UNIT * SIZE - .5), v = Math.round(back.y / UNIT * SIZE - .5), [face] = faces(['sova']); if (!face || u < 14 || v < 14 || u > SIZE - 15 || v > SIZE - 15) return 0; for (let j = -7; j <= 7; j++) for (let i = -7; i <= 7; i++) { const seen = look((p, q, out, k) => { const n = ((v + j + q) * SIZE + u + i + p) * 4; for (let c = 0; c < 3; c++) out[k + c] = data[n + c]; }); let fit = 0, skin = 0; for (let k = 0; k < seen.length; k++) fit += seen[k] * face.look[k]; for (const [p, q] of DISC) { const n = ((v + j + q) * SIZE + u + i + p) * 4; if (data[n] - data[n + 2] > 18 && data[n] > 90) skin++; } top = Math.max(top, fit * .5 + skin / DISC.length); } return top; };
      if (owner?.guess ? shows(b) > shows(a) : at && Math.hypot(at.x - b[0], at.y - b[1]) < Math.hypot(at.x - a[0], at.y - a[1])) [a, b] = [b, a];
      for (const piece of pieces) walls.splice(walls.indexOf(piece), 1); walls.push({ kind: 'utility', what: 'sova.3', side, x: a[0], y: a[1], path: [[0, 0], [b[0] - a[0], b[1] - a[1]]], tone: pieces[0].tone, wide: pieces[0].wide }); if (owner?.guess) owner.spot = { x: a[0], y: a[1] };
    }
    // The beam is a turquoise layer over whoever stands in it. Taken off again, an opponent's ring and face show, which is how it finds them.
    const drawnBeams = walls.filter(wall => wall.what === 'sova.3' && wall.side === 'team').map(wall => [[wall.x, wall.y], [wall.x + wall.path.at(-1)[0], wall.y + wall.path.at(-1)[1]]]); let beams = drawnBeams.length ? drawnBeams : last?.beams || []; // cut up by people it can be missed for a moment
    if (beams.length && up.foe.length) {
      // Its line is not known to the pixel, and blue hair beside it is as blue as the beam: a narrow strip first, then a wider one.
      const ends = beams.map(pair => pair.map(([x, y]) => pixel(map.unplace({ x, y })))), bares = [8, 17].map(room => uncover(data, ends, room)).filter(Boolean); if (!bares.length) beams = drawnBeams; for (const bare of bares) for (const { id, x, y } of rivals(bare.data, faces(up.foe), map)) {
        if (!bare.near(x, y)) continue; const spot = { x: units(x), y: units(y) }, close = other => Math.hypot(other.x - spot.x, other.y - spot.y); if (tokens.some(other => other.kind === 'agent' && (other.side === 'foe' ? (other.what === id && close(other) < UNIT * .03) || (other.what && other.what !== id && close(other) < UNIT * .02) : close(other) < UNIT * .03))) continue;
        tokens = tokens.filter(other => !(other.kind === 'agent' && other.side === 'foe' && (other.what === id || close(other) < UNIT * .035))); tokens.push({ kind: 'agent', what: id, side: 'foe', ...spot });
      }
    }
    // Smokes look the same whoever threw them, so they go to whoever on the team has them, the main smoker first.
    const FIRST = ['omen', 'clove', 'brimstone', 'astra', 'viper', 'harbor', 'miks', 'jett', 'cypher'], smoker = ids => FIRST.filter(id => ids.includes(id)).map(id => kits[id]?.find(ability => ability.shape === 'smoke')).filter(Boolean)[0], by = smoker(up.team) || smoker(team), against = !by && smoker(up.foe);
    // How far its edge is from the middle, in metres: Jett's is smaller, Astra's is larger.
    const wideOf = token => { const u = token.x / UNIT * SIZE - .5, v = token.y / UNIT * SIZE - .5, lum = (x, y) => { const i = (Math.max(0, Math.min(SIZE - 1, Math.round(y))) * SIZE + Math.max(0, Math.min(SIZE - 1, Math.round(x)))) * 4; return (data[i] + data[i + 1] * 2 + data[i + 2]) / 4; }; let base = 0, n = 0; for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (x * x + y * y <= 16) { base += lum(u + x, v + y); n++; } base /= n; const edges = []; for (let k = 0; k < 36; k++) { const cos = Math.cos(k * Math.PI / 18), sin = Math.sin(k * Math.PI / 18), over = lum(u + cos * 17, v + sin * 17); if (over < base + 26) continue; for (let r = 5; r < 17; r += .25) if (lum(u + cos * r, v + sin * r) > base + Math.min(40, (over - base) * .5)) { edges.push(r); break; } } if (edges.length < 9) return null; const a = map.place(token), b = map.place({ x: token.x + 500, y: token.y }), far = Math.hypot(b.x - a.x, b.y - a.y) / 500; return Math.round(edges.sort((p, q) => p - q)[edges.length >> 1] * far / metre * 100) / 100; };
    tokens = tokens.map(token => { if (token.what !== 'smoke' || !(by || against)) return token; const reach = wideOf(token); return { ...token, what: (by || against).id, side: by ? 'team' : 'foe', turn: 270, cloud: true, ...(reach ? { reach } : {}) }; });
    const cloud = token => token.what === 'smoke' || (kits[token.what?.split('.')[0]] || []).some(ability => ability.id === token.what && ability.shape === 'smoke');
    tokens = tokens.filter(token => token.kind !== 'utility' || token.what).map(({ spot, ...token }) => ({ ...token, ...(spot || map.place(token)) })).concat(walls).filter(token => token.x >= 0 && token.y >= 0 && token.x <= UNIT && token.y <= UNIT && (token.guess || token.path || token.round || cloud(token) || map.onFloor(token))).map(({ round, ...token }) => round === 2 ? { ...token, whole: true } : token); // a bolt can stick to a wall
    if (!people) for (const door of doors(data, map)) tokens = [...tokens.filter(token => token.kind !== 'utility' || token.path || Math.hypot(token.x - door.x, token.y - door.y) > UNIT * .035), door];
    // What the next reading starts from. Someone who is only guessed at keeps the spot they were last really seen at.
    const spots = {}; for (const token of tokens) if (token.kind === 'agent' && token.side !== 'foe' && token.what && up.team.includes(token.what)) spots[token.what] = token.guess && last?.spots[token.what] || { x: token.x, y: token.y }; if (last) for (const id of up.team) if (!spots[id] && last.spots[id]) spots[id] = last.spots[id];
    const plans = plan(map.id)[0], trail = plans?.walls ? { place: found.place, map: map.id, score: map.score, angle: map.at.angle, fit: map.fit ?? settle(plans.walls, lines(data), map.at.angle, 1.158, [.0015], 1, true).fit, spots, ...(beams.length ? { beams } : {}), lost: up.team.filter(id => !tokens.some(token => token.kind === 'agent' && token.what === id && token.side !== 'foe' && !token.guess && token.sure > .62 && (token.ring ?? 1) > .3)) } : null;
    const live = last || trail ? { charges: chargeLines(found.place).map(spot => left(grab(spot, MARK))), flashed: blind(grab(WHOLE, MARK)), ...(planted(grab(clock(found.place), MARK)) ? { planted: true } : {}), looks: Object.fromEntries((squad || []).filter(item => !item.guess).map(item => [item.id, facing(data, pix(item.x), pix(item.y))]).filter(([, angle]) => angle !== null).map(([id, angle]) => [id, (Math.round((angle + turned) * 180 / Math.PI) + 720) % 360])), others: (squad?.others || []).map(({ id, score, ring, ...spot }) => ({ id, score, ring, ...map.place(spot) })) } : {};
    return { map: map.id, eyes, trail, ...live, tokens: tokens.map(({ guess, ring, ...token }) => ring === undefined || !trail ? token : { ...token, ring }), alive: up, hidden: tokens.filter(token => token.guess).map(token => token.what) };
  };

  // One moment from a few frames right around it. A rough recording smears some frames, and people cover each other for an instant.
  // The first frame is the moment itself. Everyone goes where most of the frames agree, and it counts most, then what is close to it.
  // Frames further away only help with whoever is fully covered: they are put between where they were seen before and after.
  const blend = frames => {
    const [now] = frames, same = frames.filter(({ found }) => found.map === now.found.map), near = same.filter(({ off }) => Math.abs(off) < .45), far = same.filter(({ off }) => Math.abs(off) >= .45); if (same.length < 2) return { ...now.found, tokens: now.found.tokens.map(({ sure, ring, ...token }) => token) };
    const HALF_SPAN = .35, REACH = 230, PACE = 620, person = token => token.kind === 'agent' && token.side !== 'foe' && token.what, gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), most = side => { const count = {}; for (const { found } of near) for (const id of found.alive[side]) count[id] = (count[id] || 0) + 1; return now.found.alive[side].length ? now.found.alive[side] : Object.keys(count).filter(id => count[id] * 2 > near.length); };
    const alive = { team: most('team'), foe: most('foe') }, views = {}; for (const { found, off } of near) if (found.eyes) views[found.eyes] = (views[found.eyes] || 0) + (off ? 1 : 1.5); const eyes = Object.keys(views).sort((a, b) => views[b] - views[a])[0] || '', tokens = [], hidden = [];
    for (const id of alive.team) {
      const seen = near.flatMap(({ found, off }) => found.tokens.filter(token => person(token) && token.what === id).map(token => ({ token, off, weight: (token.sure ?? .8) * (off ? Math.exp(-Math.abs(off) / HALF_SPAN) : 1.35), guess: found.hidden.includes(id) }))); if (!seen.length) continue;
      const together = (a, b) => gap(a.token, b.token) < REACH + PACE * Math.abs(a.off - b.off); let best = null; for (const one of seen) { const sum = seen.filter(other => together(one, other)).reduce((all, other) => all + other.weight, 0); if (!best || sum > best.sum + 1e-6) best = { one, sum }; }
      const group = seen.filter(other => together(best.one, other)).sort((a, b) => a.guess - b.guess || Math.abs(a.off) - Math.abs(b.off)), [first] = group, mid = group.find(item => !item.off), { token } = mid && gap(mid.token, first.token) < REACH + PACE * Math.abs(first.off) ? mid : first, { guess } = first;
      // When the frames do not agree, the moment itself decides, and it counts as a guess.
      const own = seen.find(item => !item.off), torn = near.length > 2 && best.sum < seen.reduce((all, other) => all + other.weight, 0) * .5, { sure, ring, ...clean } = torn && own && !(token.sure > .8 && own.token.sure < .5) ? own.token : token; let lost = guess || torn; tokens.push({ ...clean, side: id === eyes ? 'me' : 'team' });
      if (lost) { const sights = far.flatMap(({ found, off }) => found.hidden.includes(id) ? [] : found.tokens.filter(token => person(token) && token.what === id && (token.sure ?? 1) >= .6).map(token => ({ token, off }))).sort((a, b) => Math.abs(a.off) - Math.abs(b.off)), before = sights.find(({ off }) => off < 0), after = sights.find(({ off }) => off > 0), spot = tokens[tokens.length - 1];
        if (before && after) { const part = before.off / (before.off - after.off); for (const axis of ['x', 'y']) spot[axis] = Math.round(before.token[axis] + (after.token[axis] - before.token[axis]) * part); lost = false; } else if (sights.length) { spot.x = sights[0].token.x; spot.y = sights[0].token.y; lost = false; } }
      if (lost) hidden.push(id);
    }
    // Everyone was placed on their own so far. Two people can claim one icon that way, so everything any frame saw of either is weighed for both at once.
    const pull = off => off ? Math.exp(-Math.abs(off) / HALF_SPAN) : 1.35, whole = near.reduce((sum, { off }) => sum + pull(off), 0), sights = {}; for (const id of alive.team) sights[id] = near.flatMap(({ found, off }) => (found.others || []).filter(item => item.id === id).map(({ x, y, score, ring = .5 }) => ({ x, y, score, off, shown: score * (.35 + .65 * Math.max(0, Math.min(1, (ring - .1) / .28))) })));
    const proof = (id, spot, by = 'score') => near.reduce((sum, { off }) => sum + pull(off) * Math.max(0, ...sights[id].filter(item => item.off === off && gap(item, spot) < REACH * .7 + PACE * Math.abs(off)).map(item => item[by])), 0);
    if (near.length > 2) {
      const best = (id, away, by, near) => sights[id].filter(item => (!near || gap(item, near) < REACH * 2) && away.every(spot => gap(item, spot) > REACH * .7)).map(item => ({ x: item.x, y: item.y, off: item.off, sum: proof(id, item, by) })).sort((a, b) => b.sum - a.sum || Math.abs(a.off) - Math.abs(b.off))[0], move = (token, spot) => { token.x = spot.x; token.y = spot.y; };
      for (const a of tokens) for (const b of tokens) { if (a === b || gap(a, b) < REACH * 2) continue; const swap = proof(b.what, a), now = proof(a.what, a) + proof(b.what, b); if (swap <= proof(b.what, b)) continue; const other = best(a.what, [a, ...tokens.filter(token => token !== a && token !== b)]); if (!other || gap(other, a) < REACH * 2 || swap + other.sum < now + whole * .12) continue; const spot = sights[b.what].filter(item => gap(item, a) < REACH * .7).sort((p, q) => Math.abs(p.off) - Math.abs(q.off))[0] || a; move(b, spot); move(a, other); }
      // Whoever is only guessed at goes to a spot close by where the frames show part of an icon that nobody else has. A real one shows more of its ring.
      // Someone who was seen only moves if far more shows there than where they stand.
      for (const token of tokens) { const lost = hidden.includes(token.what), spot = best(token.what, tokens.filter(item => item !== token), 'shown', token); if (spot && (lost ? spot.sum > whole * .08 : spot.sum > whole * .3 && spot.sum > proof(token.what, token, 'shown') * 1.8)) move(token, spot); }
    }
    // Everything else has to be there in more than one of them. What the moment itself missed is added when the others agree on it.
    const rest = found => found.tokens.filter(token => !person(token) || !alive.team.includes(token.what)), alike = (a, b) => a.kind === b.kind && (a.side || '') === (b.side || '') && (a.what || '') === (b.what || '') && gap(a, b) < (a.kind === 'agent' ? 700 : a.path ? 900 : 260), others = near.slice(1);
    const twice = (token, skip) => others.filter(other => other !== skip && rest(other.found).some(item => alike(item, token))).length; const kept = rest(now.found).filter(token => twice(token) > 0 || token.kind === 'spike' || (token.kind === 'agent' && token.what) || (token.kind === 'utility' && others.length < 2));
    for (const other of [...others].sort((a, b) => Math.abs(a.off) - Math.abs(b.off))) for (const token of rest(other.found)) if (!kept.some(item => alike(item, token) || (token.kind === 'spike' && item.kind === 'spike')) && twice(token, other) >= Math.max(1, Math.ceil(others.length / 2) - 1) && (token.kind !== 'agent' || (token.what && alive.foe.includes(token.what) && !kept.some(item => item.kind === 'agent' && item.side === token.side && item.what === token.what)))) kept.push(token);
    return { ...now.found, eyes, alive, hidden, tokens: [...tokens, ...kept.map(({ sure, ring, ...token }) => token)] };
  };

  // The pictures of every map and agent, read once and kept. An agent's abilities are read when they are in the round.
  const canvasRead = async (url, size) => { const canvas = typeof document === 'undefined' ? new OffscreenCanvas(1, 1) : document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true }); let image; if (typeof document === 'undefined') image = await createImageBitmap(await (await fetch(url)).blob(), { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' }); else { image = new Image(); image.src = url; await image.decode(); } const { width: natural, height: tall } = image; if (size >= GRID) { canvas.width = canvas.height = size; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(image, 0, 0, size, size); return ctx.getImageData(0, 0, size, size).data; }
    // Tiny copies are averaged by hand: every browser shrinks a little differently, and here it matters.
    const w = canvas.width = natural, h = canvas.height = tall; ctx.drawImage(image, 0, 0); const from = ctx.getImageData(0, 0, w, h).data, out = new Uint8ClampedArray(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const a = x * w / size, b = (x + 1) * w / size, c = y * h / size, d = (y + 1) * h / size, sum = [0, 0, 0, 0]; let all = 0; for (let v = Math.floor(c); v < d; v++) for (let u = Math.floor(a); u < b; u++) { const part = (Math.min(b, u + 1) - Math.max(a, u)) * (Math.min(d, v + 1) - Math.max(c, v)), p = (v * w + u) * 4, solid = from[p + 3] * part; all += part; sum[3] += solid; for (let k = 0; k < 3; k++) sum[k] += from[p + k] * solid; } const p = (y * size + x) * 4; for (let k = 0; k < 3; k++) out[p + k] = sum[3] ? sum[k] / sum[3] : 0; out[p + 3] = sum[3] / all; }
    return out; };
  // Cove's icon fills the whole bubble, so it is bigger than the others.
  const WIDE = { 'harbor.2': 19 }, kits = {}, loadMarks = (base, agents) => Promise.all(agents.map(agent => kits[agent] ||= Promise.all((agent === 'astra' ? [0, 1, 2, 3, 4] : [0, 1, 2, 3]).map(async i => { const id = agent + '.' + i, file = base + 'util-' + agent + '-' + i + '.webp', small = await canvasRead(file, MARK), wide = WIDE[id]; return wide ? markOf(id, small, await canvasRead(file, wide), wide) : markOf(id, small); })).catch(() => { delete kits[agent]; return []; }))).then(all => all.flat());
  let pictures = null; const load = (base, maps, agents) => pictures ||= (async () => {
    const read = (name, size) => canvasRead(base + name + '.webp', size);
    return { plans: await Promise.all(maps.map(async id => planOf(id, await read('map-' + id, GRID), await read('map-' + id, SIZE)))), faces: await Promise.all(agents.map(async id => faceOf(id, await read('agent-' + id, FACE)))), heads: await Promise.all(agents.map(async id => headOf(id, await read('agent-' + id, HEAD)))) };
  })().catch(() => { pictures = null; return null; });
  const api = Object.freeze({ SIZE, UNIT, PACK, pack, places, kind, read, find, merge, outline, trace, locate, GRID, planOf, match, FACE, faceOf, who, HEAD, SLOT, slots, headOf, alive, bar, viewer, crew, rivals, halos, doors, uncover, strips, faint, scene, blend, MARK, markOf, which, load, loadMarks });
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else scope.KixotMinimap = api;
})(globalThis);
