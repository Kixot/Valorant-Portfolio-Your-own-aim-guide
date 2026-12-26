(function (scope) {
  'use strict';
  // The rules of a scenario, with no page or graphics in here so every round can be checked in tests.
  const maps = typeof module !== 'undefined' && module.exports ? require('./scen-maps.js') : scope.KixotScenMaps;
  const RUN = 5.4, PLANT = 4, DEFUSE = 7, FUSE = 45, ROUND = 100, EYE = 1.6;
  const SPARE = { tight: [3, 8], normal: [9, 18], plenty: [20, 32] };
  const rng = seed => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const pick = (random, list) => list[Math.floor(random() * list.length)];
  const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

  const build = map => {
    const { w, d } = map, cell = new Uint8Array(w * d), at = (x, z) => x < 0 || z < 0 || x >= w || z >= d ? 0 : cell[z * w + x];
    const fill = (x, z, width, depth, value) => { for (let j = z; j < z + depth; j++) for (let i = x; i < x + width; i++) cell[j * w + i] = value; };
    map.rooms.forEach(([, x, z, width, depth]) => fill(x, z, width, depth, 1));
    map.crates.forEach(([x, z, width, depth]) => fill(x, z, width, depth, 2));
    // Only solid ground that touches a floor becomes a wall, joined into as few boxes as possible.
    const edge = new Uint8Array(w * d), boxes = [];
    for (let z = -1; z <= d; z++) for (let x = -1; x <= w; x++) {
      if (at(x, z)) continue; let near = false;
      for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (at(x + i, z + j)) near = true;
      if (!near) continue;
      if (x < 0 || z < 0 || x >= w || z >= d) boxes.push({ x, z, w: 1, d: 1, h: map.wall, wall: true }); else edge[z * w + x] = 1;
    }
    for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) {
      if (!edge[z * w + x]) continue;
      let width = 1, depth = 1; while (x + width < w && edge[z * w + x + width]) width++;
      grow: while (z + depth < d) { for (let i = 0; i < width; i++) if (!edge[(z + depth) * w + x + i]) break grow; depth++; }
      for (let j = 0; j < depth; j++) for (let i = 0; i < width; i++) edge[(z + j) * w + x + i] = 0;
      boxes.push({ x, z, w: width, d: depth, h: map.wall, wall: true });
    }
    map.crates.forEach(([x, z, width, depth, h]) => boxes.push({ x, z, w: width, d: depth, h, wall: false }));
    const free = (x, z) => at(Math.floor(x), Math.floor(z)) === 1;
    const roomAt = (x, z) => map.rooms.find(([, rx, rz, rw, rd]) => x >= rx && z >= rz && x < rx + rw && z < rz + rd)?.[0] || '';
    const spots = name => { const [, x, z, rw, rd] = map.rooms.find(room => room[0] === name), list = []; for (let j = z; j < z + rd; j++) for (let i = x; i < x + rw; i++) if (at(i, j) === 1) list.push({ x: i + .5, z: j + .5 }); return list; };
    // Places to hide: right behind a corner or a crate, with a step out to look from. Behind a low crate you crouch instead.
    const nooks = []; for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) { if (at(x, z) !== 1) continue; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { if (at(x + dx, z + dz) === 1) continue; const crate = map.crates.find(([cx, cz, cw, cd]) => x + dx >= cx && x + dx < cx + cw && z + dz >= cz && z + dz < cz + cd), low = !!crate && crate[4] < 1.6; if (crate && crate[4] < 1) continue; for (const s of [1, -1]) { const ox = dz * s, oz = dx * s; if (at(x + ox, z + oz) !== 1 || at(x + ox + dx, z + oz + dz) !== 1) continue; const here = { x: x + .5 + dx * .12, z: z + .5 + dz * .12 }; nooks.push({ ...here, out: low ? here : { x: x + .5 + ox * .85, z: z + .5 + oz * .85 }, low, look: Math.atan2(-(dx + ox * .35), -(dz + oz * .35)) }); } } }
    const covers = name => nooks.filter(nook => roomAt(nook.x, nook.z) === name);
    return { map, w, d, boxes, at, free, roomAt, spots, nooks, covers };
  };
  const cache = new Map(), world = id => { if (!cache.has(id)) cache.set(id, build(maps.find(map => map.id === id))); return cache.get(id); };

  // Nothing solid between two points? y is height off the ground.
  const sees = (place, a, b, ay = EYE, by = EYE) => {
    const dx = b.x - a.x, dy = by - ay, dz = b.z - a.z, x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), z0 = Math.min(a.z, b.z), z1 = Math.max(a.z, b.z), y0 = Math.min(ay, by), ix = 1 / (Math.abs(dx) < 1e-9 ? 1e-9 : dx), iy = 1 / (Math.abs(dy) < 1e-9 ? 1e-9 : dy), iz = 1 / (Math.abs(dz) < 1e-9 ? 1e-9 : dz);
    for (const box of place.boxes) {
      const X = box.x + box.w, Z = box.z + box.d; if (box.x >= x1 && box.x > x0 || X <= x0 || box.z >= z1 && box.z > z0 || Z <= z0 || y0 >= box.h) continue; let one = (box.x - a.x) * ix, two = (X - a.x) * ix, from = Math.max(0, Math.min(one, two)), to = Math.min(1, Math.max(one, two)); if (from >= to) continue;
      one = (box.z - a.z) * iz; two = (Z - a.z) * iz; from = Math.max(from, Math.min(one, two)); to = Math.min(to, Math.max(one, two)); if (from >= to) continue; one = -ay * iy; two = (box.h - ay) * iy; if (Math.max(from, Math.min(one, two)) < Math.min(to, Math.max(one, two))) return false;
    }
    return true;
  };
  const clear = (place, a, b, radius = .34) => {
    const length = gap(a, b), steps = Math.max(1, Math.ceil(length / .25));
    for (let i = 0; i <= steps; i++) { const x = a.x + (b.x - a.x) * i / steps, z = a.z + (b.z - a.z) * i / steps; for (const ox of [-radius, radius]) for (const oz of [-radius, radius]) if (!place.free(x + ox, z + oz)) return false; }
    return true;
  };
  // Shortest walk between two points, pulled tight around corners. Null when there is none.
  const route = (place, from, to) => {
    const { w, d, at } = place, start = Math.floor(from.z) * w + Math.floor(from.x), goal = Math.floor(to.z) * w + Math.floor(to.x);
    if (!place.free(from.x, from.z) || !place.free(to.x, to.z)) return null;
    const cost = new Float32Array(w * d).fill(Infinity), back = new Int32Array(w * d).fill(-1), heap = [[0, start]]; cost[start] = 0;
    const push = item => { let i = heap.push(item) - 1; while (i) { const up = (i - 1) >> 1; if (heap[up][0] <= item[0]) break; heap[i] = heap[up]; i = up; } heap[i] = item; };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { let i = 0; for (;;) { let kid = i * 2 + 1; if (kid >= heap.length) break; if (kid + 1 < heap.length && heap[kid + 1][0] < heap[kid][0]) kid++; if (heap[kid][0] >= last[0]) break; heap[i] = heap[kid]; i = kid; } heap[i] = last; } return top; };
    const gx = goal % w, gz = Math.floor(goal / w);
    while (heap.length) {
      const [, node] = pop(); if (node === goal) break; const x = node % w, z = Math.floor(node / w);
      for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
        if ((!i && !j) || at(x + i, z + j) !== 1 || (i && j && (at(x + i, z) !== 1 || at(x, z + j) !== 1))) continue;
        const next = (z + j) * w + x + i, total = cost[node] + (i && j ? Math.SQRT2 : 1);
        if (total < cost[next] - 1e-4) { cost[next] = total; back[next] = node; push([total + Math.hypot(gx - x - i, gz - z - j), next]); }
      }
    }
    if (cost[goal] === Infinity) return null;
    const cells = []; for (let node = goal; node !== -1; node = back[node]) cells.unshift({ x: node % w + .5, z: Math.floor(node / w) + .5 });
    cells[0] = { x: from.x, z: from.z }; cells[cells.length - 1] = { x: to.x, z: to.z };
    const points = [cells[0]]; let i = 0;
    while (i < cells.length - 1) { let next = i + 1; for (let j = Math.min(cells.length - 1, i + 40); j > next; j--) if (clear(place, cells[i], cells[j])) { next = j; break; } points.push(cells[next]); i = next; }
    return { points, length: points.reduce((sum, point, index) => index ? sum + gap(points[index - 1], point) : 0, 0) };
  };
  const along = (points, step = 1) => { const list = [points[0]]; for (let i = 1; i < points.length; i++) { const a = points[i - 1], b = points[i], n = Math.max(1, Math.ceil(gap(a, b) / step)); for (let k = 1; k <= n; k++) list.push({ x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n }); } return list; };

  // What they are up to, and what you are stuck with. `did` is for the review, `read` is the lesson.
  const TACTICS = {
    stay: { modes: ['attack', 'retake'], did: 'They sat on the site and waited for you.', read: 'They were not moving, so take your time and clear one corner at a time.' },
    roam: { modes: ['attack', 'retake'], did: 'They kept moving between the site and the way in.', read: 'They were walking around, so stop and listen, then swing as one walks away.' },
    hunt: { modes: ['attack', 'retake'], did: 'One of them left the site to look for you.', read: 'One came looking for you. Hold still for a moment and let them walk into your crosshair.' },
    chase: { modes: [], did: 'They all came looking for you.', read: 'They were coming to you. Pick a corner and let them walk into your crosshair.' },
    outside: { modes: ['retake'], max: 3, did: 'They left the site and watched the charge from outside.', read: 'The site was empty. Clear the ways in before you touch the charge.' },
    open: { modes: ['attack'], did: 'They were all on the other site.', read: 'Your site was free. Run in, plant, and be in position before they get there.' },
    dropped: { modes: ['attack'], did: 'The charge was on the ground, away from the site.', read: 'Get the charge first. No fight before that is worth taking.' },
    rush: { modes: ['hold'], did: 'They ran in together.', read: 'They came as one group. Get one, fall back, and make them come around a corner for you.' },
    split: { modes: ['hold'], min: 2, did: 'They came from two sides at the same moment.', read: 'They split up. Leave the middle and hold a corner only one side can see.' },
    slow: { modes: ['hold'], did: 'They walked in without a sound.', read: 'You heard nothing, because they were walking. Watch the entrance and do not wait for footsteps.' },
    fake: { modes: ['hold'], did: 'They made noise somewhere else first, then came to the site.', read: 'The first noise was a fake. Stay close to the site until you see the charge.' },
    lurk: { modes: ['hold'], min: 2, did: 'One stayed quiet and came up behind you.', read: 'One was missing. When you only hear some of them, watch your back.' },
    stick: { modes: ['post'], did: 'They ran straight to the charge.', read: 'They went straight for it, so be on your angle before they arrive.' },
    tap: { modes: ['post'], did: 'They started the defuse, stopped, and waited for you to look.', read: 'The first defuse was a fake. Count to two before you swing.' },
    clear: { modes: ['post'], did: 'They looked for you first and left the defuse for last.', read: 'They came for you first. Pick a spot with one way in, not the best view of the charge.' }
  };
  const TWISTS = {
    none: { label: 'No twist', text: 'Full health, armour and utility.' }, hurt: { label: 'Low health', text: 'You are on 45 health with no armour.' }, dry: { label: 'One utility left', text: 'You only have one piece of utility.' },
    mag: { label: 'Last magazine', text: 'What is in the gun is all you have.' }, weak: { label: 'One is hurt', text: 'One of them took damage earlier. One or two hits will do.' }, half: { label: 'Half defused', modes: ['retake'], text: 'Half of the defuse is already done.' }
  };
  const MOODS = ['day', 'dusk', 'night', 'mist'], modeOf = scenario => scenario.side === 'attack' ? (scenario.planted ? 'post' : 'attack') : scenario.planted ? 'retake' : 'hold';
  // The last thing a teammate called before they went down. True, but never the whole picture.
  const intel = scenario => {
    const place = world(scenario.map), rooms = scenario.enemies.map(enemy => place.roomAt(enemy.x, enemy.z)), count = rooms.length, { tactic, site } = scenario;
    if (tactic === 'open') return (count > 1 ? 'All ' + count + ' were last seen' : 'Last seen') + ' around ' + rooms[0] + ', away from ' + site.letter + '.'; if (tactic === 'dropped') return 'The charge is on the ground in ' + place.roomAt(scenario.dropped.x, scenario.dropped.z) + '. One was seen in ' + rooms[0] + '.';
    if (tactic === 'rush' && count > 1) return 'Heard ' + count + ' together near ' + rooms[0] + '.'; return 'One was last seen in ' + rooms[count - 1] + '.' + (count > 1 ? ' No idea about the ' + (count > 2 ? 'other ' + (count - 1) : 'other one') + '.' : '');
  };

  // Is this round fair? Enough time to walk, fight and finish, nobody staring at the spawn,
  // and never more than two enemies able to shoot at once on the way in.
  const review = scenario => {
    const place = world(scenario.map), { player, enemies, side, planted, charge, site } = scenario, reasons = [];
    if (enemies.some(enemy => gap(enemy, player) < 9 || sees(place, enemy, player) || (enemy.corner && sees(place, enemy.corner.out, player)))) reasons.push('seen at spawn');
    const holding = side === 'attack' && planted, waiting = side === 'defend' && !planted, goal = planted ? charge : site, detour = scenario.dropped ? route(place, player, scenario.dropped) : null, rest = scenario.dropped ? route(place, scenario.dropped, goal) : null, pace = scenario.tactic === 'slow' ? 2.9 : RUN;
    const walk = scenario.dropped ? detour && rest && { points: [...detour.points, ...rest.points.slice(1)], length: detour.length + rest.length } : route(place, player, goal); if (!walk) return { ok: false, reasons: ['no way there'] };
    let crossfire = 0;
    if (!holding && !waiting) for (const point of along(walk.points)) crossfire = Math.max(crossfire, enemies.filter(enemy => sees(place, enemy, point)).length);
    if (crossfire > 2) reasons.push('crossfire');
    const work = holding || waiting ? 0 : planted ? (scenario.twist === 'half' ? DEFUSE / 2 : DEFUSE) : PLANT, fights = scenario.tactic === 'open' ? 0 : enemies.length * 2.5;
    const needed = holding || waiting ? walk.length / RUN : walk.length / RUN + work + fights, spare = scenario.time - needed;
    if (spare < 2.5) reasons.push('not enough time');
    // Enemies coming to you must be able to reach the site too, or there is no round to play.
    if ((holding || waiting) && enemies.some(enemy => { const way = route(place, enemy, goal); return !way || (way.length + (enemy.extra || 0)) / pace + (holding ? DEFUSE : PLANT) > scenario.time - 1; })) reasons.push('enemies too far');
    if ((holding || waiting) && enemies.some(enemy => route(place, enemy, goal).length < walk.length + 3)) reasons.push('no time to set up');
    return { ok: !reasons.length, reasons, needed, spare, crossfire, walk };
  };

  const nearby = (place, point) => { for (let r = 0; r < 6; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (place.free(point.x + i, point.z + j)) return { x: Math.floor(point.x + i) + .5, z: Math.floor(point.z + j) + .5 }; return point; };
  const generate = (options = {}, seed = Math.floor(Math.random() * 4294967296)) => {
    const random = rng(seed), choose = (value, list) => value === undefined || value === null || value === 'random' ? pick(random, list) : value;
    const map = choose(options.map, maps.map(item => item.id)), side = choose(options.side, ['attack', 'defend']), planted = choose(options.planted, [true, false]);
    const count = choose(options.enemies, [1, 1, 2, 2, 2, 3, 3, 4, 5]), pace = choose(options.pace, ['tight', 'normal', 'plenty']), place = world(map), data = place.map, holding = side === 'attack' && planted, waiting = side === 'defend' && !planted, mode = modeOf({ side, planted });
    const plans = Object.keys(TACTICS).filter(id => TACTICS[id].modes.includes(mode) && count >= (TACTICS[id].min || 1) && count <= (TACTICS[id].max || 5) && !(options.avoid || []).includes(id)), tactic = choose(options.tactic, plans), mood = choose(options.mood, MOODS);
    const twist = options.twist === undefined || options.twist === 'random' ? pick(random, ['none', 'none', ...Object.keys(TWISTS).filter(id => id !== 'none' && (!TWISTS[id].modes || TWISTS[id].modes.includes(mode)))]) : TWISTS[options.twist]?.modes && !TWISTS[options.twist].modes.includes(mode) ? 'none' : options.twist;
    const rooms = data.rooms.map(room => room[0]), siteNames = Object.values(data.sites), last = holding || waiting;
    for (let attempt = 1; attempt <= 600; attempt++) {
      const { keep } = options, letter = keep ? keep.site.letter : choose(options.site, ['A', 'B']), name = data.sites[letter], site = keep ? { x: keep.site.x, z: keep.site.z } : pick(random, place.spots(name)), charge = planted ? site : null;
      const away = room => { const [, x, z, w, d] = data.rooms.find(item => item[0] === room); return gap({ x: x + w / 2, z: z + d / 2 }, site); };
      const near = rooms.filter(room => room !== name && away(room) < 26), far = rooms.filter(room => away(room) > 20 && !siteNames.includes(room)), other = siteNames.find(room => room !== name), start = pick(random, far), second = pick(random, far.filter(room => room !== start)) || start;
      const looking = tactic === 'outside' ? near.flatMap(room => place.spots(room)).filter(spot => gap(spot, site) > 6 && sees(place, spot, site)) : null; if (looking && !looking.length) continue;
      const player = keep ? keep.player : pick(random, place.spots(last ? pick(random, [name, ...near]) : pick(random, far))), enemies = [];
      for (let i = 0; i < count; i++) {
        // Guards keep to the site and the ways into it; attackers arrive from further out, spread over routes.
        const room = tactic === 'rush' ? start : tactic === 'split' ? (i % 2 ? second : start) : last ? pick(random, far) : tactic === 'open' ? other : random() < .6 || i === 0 ? name : pick(random, near), nook = !last && !looking && random() < .72 ? pick(random, place.covers(room)) : null, spot = nook ? { x: nook.x, z: nook.z, corner: { out: nook.out, low: nook.low, look: nook.look } } : { ...pick(random, looking || place.spots(room)) };
        if (enemies.every(other => gap(other, spot) > (tactic === 'rush' || tactic === 'open' ? 1.6 : 3))) enemies.push(spot);
      }
      if (enemies.length < count) continue; if (keep && !enemies.every(enemy => keep.enemies.every(old => gap(old, enemy) > (tactic === 'rush' ? 0 : 2.5)))) continue;
      // Jobs decide how each one plays it.
      if (tactic === 'hunt') enemies[count - 1].job = 'hunt'; if (tactic === 'lurk') enemies[count - 1].job = 'lurk'; if (tactic === 'stay') enemies[count - 1].job = 'camp'; if (tactic === 'roam') enemies.forEach(enemy => { enemy.job = 'roam'; enemy.post = pick(random, place.spots(pick(random, near))); });
      if (tactic === 'fake') { const feint = pick(random, place.spots(pick(random, rooms.filter(room => room !== name && away(room) > 16)))); let bad = false; enemies.forEach((enemy, i) => { enemy.feint = nearby(place, { x: feint.x + (i % 3) * 1.5, z: feint.z + (i >> 1) }); const there = route(place, enemy, enemy.feint), then = route(place, enemy.feint, site); if (!there || !then) { bad = true; return; } enemy.extra = Math.max(0, there.length + then.length - (route(place, enemy, site)?.length || 0)); }); if (bad || enemies.some(enemy => enemy.extra > 60)) continue; }
      if (twist === 'weak') pick(random, enemies).hp = 45; const dropped = keep ? keep.dropped : tactic === 'dropped' ? { ...pick(random, place.spots(pick(random, far))) } : null; if (dropped && (gap(dropped, player) < 9 || enemies.some(enemy => sees(place, enemy, dropped)))) continue;
      const you = keep ? keep.you : { hp: twist === 'hurt' ? 45 : 100, armour: twist === 'hurt' ? 0 : 50, slot: twist === 'dry' ? Math.floor(random() * 3) : -1, spare: twist === 'mag' ? 0 : 99 };
      const scenario = { seed, map, side, planted, pace, tactic, twist, mood, you, dropped, site: { ...site, letter, name }, charge, player, enemies, time: 0 }, [low, high] = SPARE[pace], cap = planted ? FUSE : ROUND;
      const base = route(place, player, site), pick1 = dropped ? route(place, player, dropped) : null, pick2 = dropped ? route(place, dropped, site) : null; if (!base || (dropped && (!pick1 || !pick2))) continue; const walk = dropped ? pick1.length + pick2.length : base.length;
      const slowest = last ? Math.max(...enemies.map(enemy => ((route(place, enemy, site)?.length ?? 999) + (enemy.extra || 0)) / (tactic === 'slow' ? 2.9 : RUN))) + (holding ? DEFUSE : PLANT) : walk / RUN + (planted ? (twist === 'half' ? DEFUSE / 2 : DEFUSE) : PLANT) + (tactic === 'open' ? 0 : count * 2.5);
      scenario.time = keep ? keep.time : Math.min(cap, Math.round(slowest + low + random() * (high - low))); if (scenario.time < slowest + Math.min(low, 12) - (keep ? 2 : 0)) continue;
      const check = review(scenario); if (check.ok) return { ...scenario, attempt, needed: check.needed, spare: check.spare, crossfire: check.crossfire };
    }
    return null;
  };

  const api = Object.freeze({ RUN, PLANT, DEFUSE, FUSE, ROUND, EYE, maps, world, sees, clear, route, along, review, generate, rng, gap, TACTICS, TWISTS, MOODS, modeOf, intel });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else scope.KixotScenCore = api;
})(globalThis);
