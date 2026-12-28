// Turns many readings of the minimap into one moving picture: where everyone is at any moment, what utility
// is out, from when to when, and who used it. No page and no video in here, so it can be tested on its own.
(function (scope) {
  'use strict';
  const UNIT = 10000, core = scope.KixotVodCore || (typeof require === 'function' ? require('./vod-core.js') : null);
  // Metres a second. The fastest run is a little under seven, sprinting abilities reach about nine.
  const PACE = 9, SLACK = 1.6, LOST = 2.6, STUCK = 8;
  // Only these agents can be somewhere else in an instant. Anyone else who seems to be was read wrong, unless it lasts.
  const HOPS = new Set(['omen', 'chamber', 'yoru', 'waylay', 'veto', 'phoenix', 'iso']), DARTS = new Set(['jett', 'raze', 'neon', 'waylay']);
  // Only these fly, drive or run once they are out. Everything else stays exactly where and how it was put.
  const ROAMS = new Set(['sova.0', 'skye.1', 'skye.2', 'skye.3', 'raze.0', 'gekko.1', 'gekko.2', 'gekko.3', 'fade.0', 'tejo.0', 'yoru.0', 'yoru.2']);
  const spanOf = map => core.MAPS.find(item => item.id === map)?.span || 135, side = token => token.side === 'foe' ? 'foe' : 'team';
  const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  // The most believable way someone moved. Every reading offers a few places, and nobody crosses the map in an instant,
  // so a place that does not fit the ones before and after it is left out. A real jump, like a teleport, stays: it holds.
  const path = (steps, metre, { pace = PACE, lost = LOST } = {}) => {
    const list = []; steps.forEach((step, i) => step.spots.forEach(spot => list.push({ ...spot, t: step.t, i })));
    let end = null, early = null, next = 0; for (let n = 0; n < list.length; n++) {
      const spot = list[n]; spot.sum = spot.score; spot.from = null; const link = other => {
        const time = spot.t - other.t, over = Math.max(0, near(spot, other) / metre - pace * time - SLACK);
        const sum = other.sum + spot.score - (over ? Math.min(lost, .35 + over * .22) : 0) - near(spot, other) / metre * .004; if (sum > spot.sum) { spot.sum = sum; spot.from = other; spot.leap = over > 4; spot.fast = over > 0; }
      };
      for (let m = n - 1; m >= 0 && spot.i - list[m].i <= 14; m--) if (list[m].i !== spot.i) link(list[m]);
      // Someone who was covered for longer carries on from the best way there was before that.
      while (spot.i - list[next].i > 14) { if (!early || list[next].sum > early.sum) early = list[next]; next++; } if (early) link(early);
      if (!end || spot.sum > end.sum) end = spot;
    }
    const way = []; for (let spot = end; spot; spot = spot.from) way.push(spot); way.reverse();
    // Gone faster than anyone runs and back on the same spot a moment later: that was something else that looked like them.
    if (lost === STUCK) for (let i = 1; i < way.length; i++) if (way[i].fast) for (let j = i + 1; j < way.length && way[j].t - way[i - 1].t < 1.8; j++) if (way[j].fast && near(way[j], way[i - 1]) < metre * 2.4) { way.splice(i, j - i); way[i].leap = way[i].fast = false; break; }
    return way.map(({ x, y, t, score, leap, look }) => ({ x, y, t, score, ...(leap ? { leap: true } : {}), ...(look === undefined ? {} : { look }) }));
  };
  const gait = id => ({ pace: DARTS.has(id) ? 14 : PACE, lost: HOPS.has(id) ? LOST : STUCK });
  // An icon is found to the nearest pixel, a little differently each time. A line through the readings around a moment is where they really were.
  const smooth = way => { let leg = 0; const legs = way.map(spot => spot.leap ? ++leg : leg); return way.map((spot, k) => {
    let w = 0, wt = 0, wtt = 0, wx = 0, wy = 0, wtx = 0, wty = 0, c = 0, d = 0; const add = j => { const item = way[j], t = item.t - spot.t, g = Math.exp(-((t / .26) ** 2) / 2) * Math.max(.08, item.score ?? 1); w += g; wt += g * t; wtt += g * t * t; wx += g * item.x; wy += g * item.y; wtx += g * t * item.x; wty += g * t * item.y; if (item.look !== undefined) { const h = Math.exp(-((t / .16) ** 2) / 2); c += Math.cos(item.look * Math.PI / 180) * h; d += Math.sin(item.look * Math.PI / 180) * h; } };
    for (let j = k; j >= 0 && spot.t - way[j].t < .75 && legs[j] === legs[k]; j--) add(j); for (let j = k + 1; j < way.length && way[j].t - spot.t < .75 && legs[j] === legs[k]; j++) add(j);
    const det = w * wtt - wt * wt, flat = det < w * w * .0025; return { ...spot, x: flat ? wx / w : (wtt * wx - wt * wtx) / det, y: flat ? wy / w : (wtt * wy - wt * wty) / det, ...(legs[k] ? { leg: legs[k] } : {}), ...(spot.look !== undefined && (c || d) ? { look: (Math.atan2(d, c) * 180 / Math.PI + 360) % 360 } : {}) };
  }); };

  // A real icon has most of its ring. What only looks like one, such as a barrier beside a teammate, never does.
  const whole = ring => ring === undefined ? 1 : Math.max(.2, Math.min(1, (ring - .1) / .28));

  // From when to when someone was alive. They are back in the next round, and a portrait gone for an instant is not a death.
  const lives = up => { const runs = []; up.forEach((alive, i) => { if (!alive) return; const run = runs.at(-1); if (run && i - run.to < 4) run.to = i + 1; else runs.push({ from: i, to: i + 1 }); }); const list = runs.filter(run => run.to - run.from > 2 || up.length < 8); if (list.length && list[0].from < 4) list[0].from = 0; if (list.length && list.at(-1).to > up.length - 4) list.at(-1).to = up.length; return list.length ? list : [{ from: 0, to: up.length }]; };
  const during = (person, time) => (person.born === null || time >= person.born - .1) && (person.dead === null || time < person.dead);

  // Readings in order of time: { t, found }. Gives everything that happens between the first and the last.
  const weave = (readings, before = null) => {
    const list = readings.filter(item => item.found?.map && !(item.found.trail?.fit < 11)).sort((a, b) => a.t - b.t); if (!list.length) return null;
    const votes = {}; for (const { found } of list) votes[found.map] = (votes[found.map] || 0) + 1; const map = Object.entries(votes).sort((a, b) => b[1] - a[1])[0][0], all = list.filter(item => item.found.map === map), metre = UNIT / spanOf(map);
    const step = all.length > 1 ? Math.min(...all.slice(1).map((item, i) => item.t - all[i].t).filter(gap => gap > .02)) : .2, people = [], fits = all.map(({ found }) => found.trail?.fit || 0), best = [...fits].sort((a, b) => a - b)[Math.floor(fits.length * .8)] || 1, clarity = fits.map(fit => Math.max(.25, Math.min(1, fit / best / .8)));
    const kept = new Map(); if (before?.map === map) for (const { id, side: team, way } of before.people) kept.set(team + id, [...(kept.get(team + id) || []), ...way]);
    // Who is alive comes from the portraits. A portrait that is misread for an instant does not bring anyone back.
    for (const team of ['team', 'foe']) for (const id of new Set(all.flatMap(({ found }) => [...found.alive[team], ...found.tokens.filter(token => token.kind === 'agent' && side(token) === team).map(token => token.what)]))) {
      if (!id) continue; const seen = [], up = all.map(({ found }) => found.alive[team].includes(id)), plain = item => item.kind === 'agent' && side(item) === team && item.what && (item.sure ?? 1) >= .85 && (item.ring ?? 1) > .25;
      const sures = all.flatMap(({ t, found }) => { const own = !found.hidden.includes(id) && found.tokens.find(item => plain(item) && item.what === id); return own ? [{ t, x: own.x, y: own.y }] : []; });
      if (up.filter(Boolean).length < Math.max(2, all.length * .02) && !(team === 'foe' && !all.some(({ found }) => found.alive.foe.length))) continue;
      all.forEach(({ t, found }, i) => {
        const token = found.tokens.find(item => item.kind === 'agent' && item.what === id && side(item) === team), hidden = found.hidden.includes(id), spots = [];
        if (token) spots.push({ x: token.x, y: token.y, score: hidden ? .1 : (.55 + .45 * (token.sure ?? .6)) * whole(token.ring), look: hidden ? undefined : found.looks?.[id] });
        if (team === 'team') for (const other of found.others || []) if (other.id === id && !spots.some(spot => near(spot, other) < metre * 1.6) && spots.length < 9) spots.push({ x: other.x, y: other.y, score: Math.max(.04, Math.min(.6, (other.score - .2) * .8)) * whole(other.ring) });
        for (const beam of found.tokens) if (beam.what === id + '.3' && beam.kind === 'utility' && side(beam) === team && core.abilityOf(beam.what)?.shape === 'lane' && !spots.some(spot => near(spot, beam) < metre * 1.6)) spots.push({ x: beam.x, y: beam.y, score: .5 });
        // Many faces look alike when they are this small. Someone clearly recognised is only shared with a teammate who was seen close by.
        if (team === 'team' && sures.length) for (const spot of spots) if (found.tokens.some(item => plain(item) && item.what !== id && near(item, spot) < metre * (spot.score > .7 ? 2.4 : 6)) && !(token && plain(token) && !hidden && near(token, spot) < 1) && !sures.some(item => Math.abs(item.t - t) < 12 && near(item, spot) < metre * (6 + PACE * Math.min(1.5, Math.abs(item.t - t))))) spot.score *= .04;
        const shown = kept.get(team + id), was = shown && shown.length && t <= shown.at(-1).t ? spotAt(shown, t, .3) : null; if (was) for (const spot of spots) if (near(spot, was) < metre * 2) spot.held = .2;
        if (spots.length && (team === 'foe' || up[i] || up[i - 1] || up[i + 1])) seen.push({ t, i, spots: spots.map(spot => ({ ...spot, score: spot.score * clarity[i] + (spot.held || 0) })) });
      });
      // Scenery can look like someone, such as a spawn barrier with light on it. It gives itself away: it still looks like them while they are clearly somewhere else.
      const clear = seen.map(({ spots }) => spots.find(spot => spot.score > .8)).filter(Boolean), fake = seen.flatMap(({ spots }) => { const sure = spots.find(spot => spot.score > .8); return sure ? spots.filter(spot => near(spot, sure) > metre * 9) : []; });
      if (team === 'team') for (const { spots } of seen) for (const spot of spots) { const again = fake.filter(other => near(other, spot) < metre * 3).length; if (again > 3) spot.score *= Math.max(.1, Math.min(1, clear.filter(other => near(other, spot) < metre * 3).length / again)); }
      // Dead when the portrait stays away. Between two sightings of an opponent nothing is known, so they fade out.
      for (const life of lives(up)) { const steps = seen.filter(({ i }) => i >= life.from - 1 && i < life.to + 1); if (steps.length < (team === 'foe' ? 1 : 2) && all.length > 2) continue; people.push({ id, side: team, steps, way: path(steps, metre, gait(id)), born: life.from ? all[life.from].t : null, dead: life.to < all.length ? all[life.to].t : null }); }
    }
    // Two faces can look alike, but two people never share one icon for long. Everyone's way is chosen again and again with the others in mind.
    const heft = person => person.way.reduce((sum, spot) => sum + spot.score, 0) / (person.way.length || 1); for (let round = 0; round < 4; round++) for (const person of [...people].filter(item => item.side === 'team').sort((a, b) => heft(a) - heft(b))) {
      const taken = new Map(); for (const other of people) if (other !== person && other.side === 'team') for (const spot of other.way) { if (!taken.has(spot.t)) taken.set(spot.t, []); taken.get(spot.t).push(spot); }
      person.way = path(person.steps.map(({ t, spots }) => ({ t, spots: spots.map(spot => ({ ...spot, score: spot.score - (taken.get(t) || []).reduce((sum, other) => near(spot, other) < metre * 2.4 ? sum + .75 * Math.min(1, other.score / Math.max(.1, spot.score)) : sum, 0) })) })), metre, gait(person.id));
    }
    // Someone fully under the others has no spot of their own left. They are still there, so the best spot they shared counts until they show again.
    for (const person of people) if (person.side === 'team' && person.way.length) {
      const way = person.way, whole = []; for (let k = 0; k <= way.length; k++) { const a = way[k - 1], b = way[k], from = a ? a.t : -Infinity, to = b ? b.t : Infinity, inner = person.steps.filter(({ t }) => t > from && t < to);
        if (inner.length && inner.at(-1).t - inner[0].t > (a && b ? 2.4 : .3)) { const held = path([...(a ? [{ t: a.t, spots: [{ ...a, score: 4 }] }] : []), ...inner, ...(b ? [{ t: b.t, spots: [{ ...b, score: 4 }] }] : [])], metre, gait(person.id)); whole.push(...held.filter(spot => spot.t > from && spot.t < to)); } if (b) whole.push(b); } person.way = whole;
    }
    // One reading alone can take scenery for an opponent. Whoever is really there is seen again right before or after, close by.
    for (const person of people) if (person.side === 'foe' && all.length > 4) person.way = person.way.filter(spot => person.way.some(other => other !== spot && Math.abs(other.t - spot.t) <= Math.max(.7, step * 2.2) && near(other, spot) < metre * (SLACK * 2 + PACE * Math.abs(other.t - spot.t))));
    // An opponent is only seen for a moment, so two names on one spot are one person: whoever was seen there more often.
    for (const person of people) if (person.side === 'foe') person.way = person.way.filter(spot => !people.some(other => other !== person && other.side === 'foe' && (other.steps.length > person.steps.length || (other.steps.length === person.steps.length && other.id < person.id)) && other.way.some(item => Math.abs(item.t - spot.t) < 1 && near(item, spot) < metre * 4)));
    for (let i = people.length; i--;) if (!people[i].way.length) people.splice(i, 1);
    for (const person of people) { delete person.steps; person.way = smooth(person.way.filter(spot => person.dead === null || spot.t <= person.dead)).map(({ score, ...spot }) => spot); }
    const eyes = all.filter(({ found }) => found.eyes).map(({ t, found }) => ({ t, id: found.eyes })).filter((item, i, list) => !i || item.id !== list[i - 1].id);
    const sure = casts(all), down = plants(all, before?.map === map ? before.plants : []), out = tools(all, metre, step, before?.map === map ? before.tools : [], sure, people); aim(out, people); return { map, from: all[0].t, to: all.at(-1).t, step, people, tools: out, casts: used(sure, out, people, all), flashed: flashed(all, step), plants: down, spike: spike(all, metre, people, before?.map === map ? before.spike : [], down), eyes };
  };

  // The same piece of utility in reading after reading is one thing, with a beginning and an end. Once it is out it has one spot
  // and one shape, worked out from everything that was seen of it, and keeps them until it is gone.
  const flies = token => token.what === 'omen.orb' || (token.what === 'harbor.1' && !token.path);
  const points = token => (token.path || [[0, 0]]).map(([x, y]) => ({ x: token.x + x, y: token.y + y }));
  const toLine = (p, line, endless) => { let best = Infinity; for (let i = 0; i < Math.max(1, line.length - 1); i++) { const a = line[i], b = line[i + 1] || a, dx = b.x - a.x, dy = b.y - a.y, whole = dx * dx + dy * dy, u = whole ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / whole : 0, v = endless ? u : Math.max(0, Math.min(1, u)); best = Math.min(best, Math.hypot(p.x - a.x - dx * v, p.y - a.y - dy * v)); } return best; };
  const spread = line => line.slice(1).reduce((sum, p, i) => sum + near(p, line[i]), 0), dotted = (line, n = 7) => { const whole = spread(line); if (!whole) return [line[0]]; const list = []; let i = 0, gone = 0; for (let k = 0; k < n; k++) { const at = whole * k / (n - 1); while (i < line.length - 2 && gone + near(line[i], line[i + 1]) < at) { gone += near(line[i], line[i + 1]); i++; } const u = (at - gone) / (near(line[i], line[i + 1]) || 1); list.push({ x: line[i].x + (line[i + 1].x - line[i].x) * u, y: line[i].y + (line[i + 1].y - line[i].y) * u }); } return list; };
  // How far two sightings are apart: the shorter line against the longer one. A straight wall seen in pieces is still one wall.
  const apart = (a, b, straight) => { if (a.length === 1 && b.length === 1) return near(a[0], b[0]); const [short, tall] = spread(a) < spread(b) ? [a, b] : [b, a], whole = straight && tall.length > 1 ? [tall[0], tall.at(-1)] : tall, dots = dotted(short), off = dots.reduce((sum, p) => sum + toLine(p, whole, straight && spread(tall) > 0), 0) / dots.length; if (!straight) return off; const gap = Math.min(...dots.map(p => toLine(p, whole))); return Math.max(off, gap / 5); };
  const mean = list => list.reduce((sum, value) => sum + value, 0) / list.length;
  const settled = (spots, ability, metre) => {
    const lines = spots.filter(spot => spot.path && spot.path.length > 1).map(spot => ({ spot, line: points(spot) })), first = spots[0]; if (lines.length * 3 < spots.length || !lines.length) {
      const base = spots.length < 3 ? first : [...spots].slice(0, 60).map(spot => ({ spot, n: spots.filter(other => near(spot, other) < metre * 1.2).length })).sort((a, b) => b.n - a.n)[0].spot, by = spots.filter(spot => near(spot, base) < metre * 1.2), turns = by.filter(spot => spot.turn !== undefined).map(spot => spot.turn * Math.PI / 180);
      return { x: mean(by.map(spot => spot.x)), y: mean(by.map(spot => spot.y)), ...(turns.length ? { turn: (Math.atan2(mean(turns.map(Math.sin)), mean(turns.map(Math.cos))) * 180 / Math.PI + 360) % 360 } : {}) };
    }
    const tall = lines.map(item => ({ ...item, long: spread(item.line) })).sort((a, b) => b.long - a.long), most = tall[Math.min(tall.length - 1, Math.floor(tall.length * .1))].long, some = tall.filter(item => item.long > most * .85 && item.long < most * 1.2).slice(0, 24), pool = some.length ? some : tall.slice(0, 1);
    const base = pool.map(item => ({ item, off: pool.reduce((sum, other) => sum + apart(item.line, other.line), 0) })).sort((a, b) => a.off - b.off)[0].item; if (ability.bends) { const line = chain(spots, base.spot, metre, ability.size * 1.12); return line ? { x: line[0].x, y: line[0].y, path: line.map(p => [p.x - line[0].x, p.y - line[0].y]) } : { x: base.spot.x, y: base.spot.y, path: base.spot.path }; }
    // A straight one: the direction and place of all pieces together, as far as more than a stray piece reaches.
    let dx = 0, dy = 0; const ux = base.line.at(-1).x - base.line[0].x, uy = base.line.at(-1).y - base.line[0].y; for (const { line } of tall) { const x = line.at(-1).x - line[0].x, y = line.at(-1).y - line[0].y, flip = x * ux + y * uy < 0 ? -1 : 1, more = Math.hypot(x, y) / 1000; dx += x * flip * more; dy += y * flip * more; } const whole = Math.hypot(dx, dy) || 1; dx /= whole; dy /= whole;
    const along = p => p.x * dx + p.y * dy, across = p => p.y * dx - p.x * dy, weight = tall.reduce((sum, item) => sum + item.long, 0) || 1, side = tall.reduce((sum, item) => sum + mean(item.line.map(across)) * item.long, 0) / weight, need = Math.min(tall.length, Math.max(1, Math.min(4, Math.ceil(tall.length * .15)))) - 1;
    const low = tall.map(({ line }) => Math.min(along(line[0]), along(line.at(-1)))).sort((a, b) => a - b)[need], high = tall.map(({ line }) => Math.max(along(line[0]), along(line.at(-1)))).sort((a, b) => b - a)[need], reach = Math.max(metre, high - low), n = Math.max(2, base.spot.path.length), votes = tall.reduce((sum, { line, long }) => sum + Math.sign((line.at(-1).x - line[0].x) * dx + (line.at(-1).y - line[0].y) * dy) * long, 0), from = votes < 0 ? low + reach : low, to = votes < 0 ? -reach : reach;
    return { x: dx * from - dy * side, y: dy * from + dx * side, path: Array.from({ length: n }, (_, i) => [dx * to * i / (n - 1), dy * to * i / (n - 1)]) };
  };
  // A long bent wall is often seen in pieces, with smokes and icons lying on top of it. This lays the pieces end to end: it starts with the
  // best sighting and adds what other sightings show beyond either end, as long as more than one of them shows it.
  const chain = (spots, start, metre, most) => {
    const cut = line => dotted(line, Math.max(2, Math.min(40, Math.round(spread(line) / metre / 1.4)))), lines = spots.filter(spot => spot.path && spot.path.length > 1).map(spot => cut(points(spot))).sort((a, b) => spread(b) - spread(a)), room = metre * 2.8; let path = cut(points(start)), grown = false;
    const shown = (p, but) => lines.some(line => line !== but && toLine(p, line) < metre * 2.2);
    for (let again = 0; again < 8; again++) {
      let best = null; for (const line of lines) {
        const out = line.map(p => toLine(p, path) > room), from = out.indexOf(true), to = out.lastIndexOf(true); if (from < 0) continue; let part = null;
        if (from > 0 && to === line.length - 1) part = line.slice(from); else if (from === 0 && to < line.length - 1) part = line.slice(0, to + 1).reverse(); else if (from === 0) part = Math.min(near(line[0], path[0]), near(line[0], path.at(-1))) <= Math.min(near(line.at(-1), path[0]), near(line.at(-1), path.at(-1))) ? line : [...line].reverse(); if (!part) continue;
        const head = near(part[0], path[0]) < near(part[0], path.at(-1)), gap = near(part[0], head ? path[0] : path.at(-1)), seen = part.filter(p => shown(p, line)); if (gap > metre * (from === 0 && to === line.length - 1 ? 26 : 6) || seen.length < part.length * .6) continue;
        const more = spread(part); if (more < metre * 2.5 || spread(path) + gap + more > most * metre) continue; if (!best || more - gap > best.score) best = { part, head, score: more - gap };
      }
      if (!best) break; grown = true; path = best.head ? [...[...best.part].reverse(), ...path] : [...path, ...best.part];
    }
    return !grown ? null : path.length > 24 ? dotted(path, 24) : path;
  };
  // Whose wall it is. One reading knows its colour and width, and the blues of Harbor and Neon are close. Over its whole life there is
  // more to go by: how long it is, whether it bends, who plays on that side and who just used something.
  const HUES = { 'neon.0': [190, 209], 'harbor.1': [222, 250], 'viper.2': [80, 160], 'phoenix.0': [12, 46], 'astra.3': [243, 312], 'sage.0': [156, 194], 'cypher.0': [156, 194], 'vyse.1': [243, 312], 'deadlock.2': [156, 200], 'sova.3': [176, 200], 'iso.0': [243, 300] };
  const STANDS = new Set(['sage.0', 'cypher.0', 'deadlock.2', 'vyse.1']);
  const DRAWN = { 'neon.0': 1.9, 'harbor.1': 1.3 }, LASTS = { 'harbor.1': 19, 'phoenix.0': 8.5, 'neon.0': 6.5 };
  const middle = values => [...values].sort((a, b) => a - b)[values.length >> 1], bow = line => { const a = line[0], b = line.at(-1); return Math.max(...line.map(p => toLine(p, [a, b]))); };
  const nameWall = (group, groups, all, sure, metre) => {
    const team = group.sides.foe ? 'foe' : 'team', given = {}; for (const { what } of group.spots) if (what) given[what] = (given[what] || 0) + 1; const tones = group.spots.map(spot => spot.tone).filter(tone => tone !== undefined); if (!tones.length) return group.what;
    const tone = middle(tones), wide = middle(group.spots.map(spot => spot.wide || 1.1)), long = spread(group.line) / metre, bent = bow(group.line) / metre, seen = new Set(all.flatMap(({ found }) => [...found.alive[team], ...found.tokens.filter(token => token.kind === 'agent' && side(token) === team).map(token => token.what)]));
    const list = [...seen].flatMap(id => core.KITS[id] || []).filter(ability => ['line', 'bar', 'lane'].includes(ability.shape) && (HUES[ability.id] || given[ability.id])).map(ability => {
      const hues = HUES[ability.id], past = !hues ? 24 : Math.max(0, hues[0] - tone, tone - hues[1]); let off = Math.abs(Math.log((wide + .6) / (Math.max(DRAWN[ability.id] || ability.wide, 1.1) + .6))) - Math.min(.3, (given[ability.id] || 0) / group.spots.length * .3);
      off += team === 'foe' ? 0 : past > 4 ? 1.5 + Math.min(6, past / 4) : past / 8; off += Math.max(0, long / ability.size - 1.12) * 6; if (bent > 2.4 && !ability.bends) off += Math.min(2, bent / 3); if (sure.some(cast => cast.what === ability.id && team === 'team' && Math.abs(cast.t - group.from) < 2.5)) off -= 1.5; return { id: ability.id, off };
    }).sort((a, b) => a.off - b.off); return list.length ? list[0].id : group.what;
  };
  // Whose smoke it is. They look alike, so what counts is how large it is, how long it stays, who just used one, who was alive to throw
  // it, how many one agent can have up at once, and an icon if it had one on its way there.
  const STAYS = { 'jett.0': 2.5, 'cypher.1': 7.3, 'omen.2': 15, 'clove.2': 13.5, 'brimstone.2': 19.3, 'astra.2': 14.3, 'harbor.2': 19.8, 'miks.2': 14 }, MOST = { 'brimstone.2': 3, 'astra.2': 4, 'harbor.2': 1, 'viper.1': 1, 'viper.3': 1 }, RANK = ['omen.2', 'clove.2', 'brimstone.2', 'astra.2', 'viper.1', 'harbor.2', 'miks.2', 'jett.0', 'cypher.1', 'viper.3'];
  const nameSmoke = (group, named, all, sure, metre, people, cut) => {
    const given = {}; for (const { name, cloud } of group.spots) if (!cloud) given[name] = (given[name] || 0) + 1; const reach = group.spots.map(spot => spot.reach).filter(Boolean), wide = reach.length ? middle(reach) : 0, long = group.to - (group.start ?? group.from), whole = !cut(group), list = [];
    for (const team of ['team', 'foe']) { const seen = new Set(all.flatMap(({ found }) => [...found.alive[team], ...found.tokens.filter(token => token.kind === 'agent' && side(token) === team).map(token => token.what)]));
      for (const id of seen) for (const ability of core.KITS[id] || []) { if (ability.shape !== 'smoke') continue; const what = ability.id, stays = STAYS[what] || 60; let off = Math.max(0, RANK.indexOf(what)) * .06 + (team === 'foe' ? .75 : 0);
        if (given[what] && (group.sides.foe > group.sides.team) === (team === 'foe')) off -= Math.min(2.4, given[what]); if (wide) off += Math.min(2.2, Math.max(0, Math.abs(Math.log(wide / ability.size / 1.06)) - .08) * 9); off += Math.max(0, long - stays - 1.2) * .8; if (whole && long < stays * .5) off += .5;
        if (sure.some(cast => cast.what === what && team === 'team' && Math.abs(cast.t - group.from) < 3)) off -= 1.6; const owner = people.filter(person => person.id === id && person.side === team), gone = id !== 'clove' && owner.length && owner.every(person => person.dead !== null && person.dead < group.from - 2.5); if (gone && !cut(group, true)) off += 2.2;
        off += Math.max(0, named.filter(other => other.what === what && other.team === team && Math.min(other.to, group.to) - Math.max(other.from, group.from) > 1 && near(other.spots[0], group.spots[0]) > metre * 3).length + 1 - (MOST[what] || 2)) * 1.3; list.push({ what, team, off }); } }
    const best = list.sort((a, b) => a.off - b.off)[0]; if (best) { group.what = best.what; group.team = best.team; group.sides = { team: 0, foe: 0, [best.team]: 1 }; }
  };
  // Some ultimates roll across the map as one bar. Every reading shows it further on, side on to the way it goes.
  const WAVES = ['fade.3', 'harbor.3', 'breach.3', 'waylay.3', 'iso.0'];
  const waves = (looked, metre, before) => {
    const runs = []; for (const { t, found } of looked) for (const token of found.tokens) {
      if (!token.path || !(token.wide > 1.9)) continue; const line = points(token), a = line[0], b = line.at(-1), wide = near(a, b), item = { t, token, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, long: wide, way: Math.atan2(b.y - a.y, b.x - a.x) }; if (bow(line) > metre * 1.6) continue;
      const run = runs.find(list => { const last = list.at(-1), gone = near(last, item), time = t - last.t; return time > 0 && time < 1.8 && side(last.token) === side(token) && Math.abs(Math.log(last.long / wide)) < .5 && Math.abs(Math.sin(last.way - item.way)) < .3 && gone > metre * 2.4 * time && gone < metre * (16 * time + 3) && Math.abs(Math.cos(Math.atan2(item.y - last.y, item.x - last.x) - item.way)) < .6; }); if (run) run.push(item); else runs.push([item]);
    }
    return runs.filter(run => run.length > 2 && near(run[0], run.at(-1)) > metre * 6).flatMap(run => {
      const team = side(run[0].token), who = new Set(looked.flatMap(({ found }) => [...found.alive[team], ...found.tokens.filter(token => token.kind === 'agent' && side(token) === team).map(token => token.what)])), long = Math.max(...run.map(item => item.long)) / metre, what = WAVES.filter(id => who.has(id.split('.')[0])).sort((a, b) => Math.abs(core.abilityOf(a).wide - long) - Math.abs(core.abilityOf(b).wide - long))[0]; if (!what) return [];
      const base = run.reduce((a, b) => b.long > a.long ? b : a), x = Math.cos(base.way) * base.long / 2, y = Math.sin(base.way) * base.long / 2, from = run[0], to = run.at(-1), time = to.t - from.t, vx = (to.x - from.x) / time, vy = (to.y - from.y) / time, spot = t => ({ t, x: from.x + vx * (t - from.t) - x, y: from.y + vy * (t - from.t) - y, path: [[0, 0], [x * 2, y * 2]] }), start = from.t - .25, end = to.t + .25;
      const was = before.find(old => old.what === what && old.side === team && Math.abs(old.from - start) < 3); return [{ what, side: team, from: start, to: end, seen: run.length, way: [spot(start), spot(end)], key: was?.key || what + '@' + from.t.toFixed(1), used: run.map(item => item.token) }];
    });
  };
  // Harbor's wall starts right in front of where he stood. A smoke can hide that first stretch on the minimap.
  const fromCaster = (way, at, metre, smokes) => {
    const line = way.path.map(([x, y]) => ({ x: way.x + x, y: way.y + y })), flip = near(line.at(-1), at) < near(line[0], at); if (flip) line.reverse(); const [end, next] = [line[0], line.find(p => near(p, line[0]) > metre * 3) || line.at(-1)], far = near(end, at), gone = far - metre * 1.6; if (gone < metre * 2 || gone > metre * 18) return way;
    const dx = at.x - end.x, dy = at.y - end.y, on = { x: end.x + dx / far * metre * 1.5, y: end.y + dy / far * metre * 1.5 }; if (!smokes.some(smoke => near(smoke, on) < metre * 4.8)) return way; const ox = end.x - next.x, oy = end.y - next.y; if ((dx * ox + dy * oy) / (far * (Math.hypot(ox, oy) || 1)) < .7) return way; const start = { x: end.x + dx * gone / far, y: end.y + dy * gone / far }, path = [start, ...line]; return { ...way, x: start.x, y: start.y, path: path.map(p => [p.x - start.x, p.y - start.y]) };
  };
  const tools = (all, metre, step, before, sure = [], people = []) => {
    const groups = [], looked = all.filter(({ found }) => !found.people), gap = looked.length > 1 ? Math.min(1, (looked.at(-1).t - looked[0].t) / (looked.length - 1)) : step, first = all[0].t, last = all.at(-1).t;
    const rolling = waves(looked, metre, before), rolled = new Set(rolling.flatMap(wave => wave.used)); for (const wave of rolling) delete wave.used;
    looked.forEach(({ t, found }, i) => {
      const taken = new Set(); for (const token of found.tokens) {
        if (token.kind !== 'utility' || !token.what || rolled.has(token)) continue; const fly = flies(token), ability = core.abilityOf(token.what), roams = fly || ROAMS.has(token.what), line = points(token), puff = !token.path && !fly && (ability?.shape === 'smoke' || token.what === 'smoke'), solid = !token.path && !roams && !puff, straight = token.path ? bow(line) < metre * 1.6 : !!ability && !roams, wait = roams ? 1.6 : solid || STANDS.has(token.what) ? 14 : 5;
        let best = null, off = Infinity; for (const group of groups) { if (group.fly !== fly || group.puff !== puff || (puff && !token.cloud && STAYS[token.what] && group.spots.some(spot => spot.cloud) && t - group.to > .9) || (token.path ? !group.path || !group.sides[side(token)] || (group.tone !== undefined && token.tone !== undefined && Math.abs((group.tone - token.tone + 540) % 360 - 180) > 13) : solid ? !group.solid || (group.what !== token.what && near(group.last, token) > metre * 1.7) : !puff && group.what !== token.what) || t - group.to > wait) continue; const far = roams ? near(group.last, token) - metre * (fly ? 32 : 14) * (t - group.to) : Math.min(apart(group.line, line, straight), apart(group.near, line, straight)), room = metre * (roams ? 3 : 2.6), old = puff ? (t - group.to) * metre * .6 : 0; if (far < room && far + old < off && (!taken.has(group) || (token.path && far < metre * 1.8))) { best = group; off = far + old; } }
        if (!best) groups.push(best = { what: token.what, path: !!token.path, solid, fly, puff, sides: { team: 0, foe: 0 }, from: t, seen: 0, spots: [], line, near: line, times: new Set() }); taken.add(best); best.sides[side(token)]++; best.to = t; if (token.whole) best.whole = true; if (token.tone !== undefined) best.tone = best.tone === undefined ? token.tone : best.tone + ((token.tone - best.tone + 540) % 360 - 180) * .2; best.last = token; best.near = line; if (!best.times.has(i)) { best.times.add(i); best.seen++; } best.spots.push({ t, x: token.x, y: token.y, name: token.what, ...(puff ? { cloud: !!token.cloud, reach: token.reach } : {}), ...(token.path ? { path: token.path, what: token.what, tone: token.tone, wide: token.wide } : {}), ...(token.turn === undefined ? {} : { turn: token.turn }) }); if (spread(line) > spread(best.line) && spread(line) < metre * 1.25 * (ability?.size || 60)) best.line = line;
      }
    });
    // One thing on one spot has one name. An icon read wrong now and then takes the name it had most, unless it clearly became something else, like a star.
    for (const group of [...groups]) if (group.solid) {
      const top = list => { const count = {}; for (const { name } of list) count[name] = (count[name] || 0) + 1; return Object.entries(count).sort((a, b) => b[1] - a[1])[0]; }, { spots } = group, [what, n] = top(spots); group.what = what; if (n / spots.length > .8 || spots.length < 8) continue;
      let cut = null; for (let k = 4; k <= spots.length - 4; k++) { const a = top(spots.slice(0, k)), b = top(spots.slice(k)), pure = (a[1] + b[1]) / spots.length; if (a[0] !== b[0] && pure > .9 && pure > (cut?.pure || 0)) cut = { k, pure, a: a[0], b: b[0] }; } if (!cut) continue;
      const late = spots.slice(cut.k), old = spots.slice(0, cut.k); groups.push({ ...group, what: cut.b, spots: late, from: late[0].t, seen: new Set(late.map(spot => spot.t)).size, times: new Set([...group.times].filter(i => looked[i].t >= late[0].t)) }); Object.assign(group, { what: cut.a, spots: old, to: old.at(-1).t, seen: new Set(old.map(spot => spot.t)).size, times: new Set([...group.times].filter(i => looked[i].t < late[0].t)) });
    }
    for (const group of groups) if (group.path) group.what = nameWall(group, groups, all, sure, metre);
    // What is left over of something that rolled across the map is not a wall.
    for (const group of [...groups]) if (group.path && rolling.some(wave => !!group.sides.foe === (wave.side === 'foe') && group.from < wave.to + 1 && wave.from < group.to + 1 && group.spots.some(spot => { const at = spotAt(wave.way, spot.t, 2), end = wave.way[0].path[1]; return at && toLine({ x: spot.x + (spot.path?.at(-1)[0] || 0) / 2, y: spot.y + (spot.path?.at(-1)[1] || 0) / 2 }, [at, { x: at.x + end[0], y: at.y + end[1] }]) < metre * 9; }))) groups.splice(groups.indexOf(group), 1);
    // Nobody has two of these up at once, so pieces of one at about the same time are the same wall, and all of it goes at once.
    for (const group of [...groups].sort((a, b) => a.from - b.from)) { const lasts = LASTS[group.what]; if (!lasts || !group.path || !groups.includes(group)) continue; const team = group.sides.foe > group.sides.team; for (const other of [...groups]) { if (other === group || other.what !== group.what || !other.path || (other.sides.foe > other.sides.team) !== team || other.from < group.from || other.from > group.to + (lasts > 12 ? 9 : 5) || Math.max(other.to, group.to) - group.from > lasts + (lasts > 12 ? 2.5 : 5)) continue; group.spots = [...group.spots, ...other.spots].sort((a, b) => a.t - b.t); group.times = new Set([...group.times, ...other.times]); group.seen = group.times.size; group.to = Math.max(group.to, other.to); if (spread(other.line) > spread(group.line)) group.line = other.line; groups.splice(groups.indexOf(other), 1); } }
    // An icon that travels has to travel. One that sits still was read wrong.
    for (const group of [...groups]) if (group.fly && group.what === 'harbor.1' && group.to - group.from > 1.4 && Math.max(...group.spots.map(spot => near(spot, group.spots[0]))) < metre * 3) groups.splice(groups.indexOf(group), 1);
    // Whoever stands in a smoke hides it on the minimap. It is still the same smoke when it shows again on that spot in time.
    for (const group of [...groups].sort((a, b) => a.from - b.from)) { if (!group.puff || !groups.includes(group)) continue; for (const other of [...groups]) { if (other === group || !other.puff || other.from < group.from || (!other.spots[0].cloud && STAYS[other.spots[0].name] && group.spots.some(spot => spot.cloud)) || other.from > group.to + 12 || Math.max(other.to, group.to) - group.from > 15.6 || near(other.spots[0], group.spots[0]) > metre * 1.8 || [...other.times].some(i => group.times.has(i))) continue; group.spots = [...group.spots, ...other.spots]; group.times = new Set([...group.times, ...other.times]); group.seen = group.times.size; group.to = Math.max(group.to, other.to); for (const team of ['team', 'foe']) group.sides[team] += other.sides[team]; groups.splice(groups.indexOf(other), 1); } }
    // Harbor's icon travels ahead of his wall. Once the wall is there, the wall has it.
    for (const group of [...groups]) if (group.fly && group.what === 'harbor.1') { const wall = groups.find(other => other.path && other.what === 'harbor.1' && !!other.sides.foe === !!group.sides.foe && other.from < group.to + 1 && group.from < other.to); if (!wall) continue; wall.cast = Math.min(wall.cast ?? Infinity, group.from); group.spots = group.spots.filter(spot => spot.t < wall.from); if (group.spots.length < 2) groups.splice(groups.indexOf(group), 1); else group.to = group.spots.at(-1).t; }
    // Where Omen's smoke lands, it is there from then on, even if something covers it. It always opens, and stays its full time.
    for (const orb of [...groups]) { if (orb.what !== 'omen.orb') continue; const at = orb.spots.at(-1), next = groups.filter(group => group.puff && group.start === undefined && near(group.spots[0], at) < metre * 4 && group.from > orb.to - .5 && group.to - orb.to < 16.8).sort((a, b) => a.from - b.from)[0]; const before = orb.spots.at(-2), landed = orb.seen > 2 && near(before, at) < metre * 2.5; if (!next) { const from = orb.to + .2, to = Math.min(from + STAYS['omen.2'], last); if (landed && to - from > .5) { const spot = { t: from, x: at.x, y: at.y, name: 'omen.2', cloud: false }; groups.push({ what: 'omen.2', puff: true, landed: true, sides: { ...orb.sides }, from, to, seen: orb.seen, spots: [spot, { ...spot }], line: [spot], near: [spot], last: spot, times: new Set() }); } continue; } if (landed) { next.landed = true; if (next.what === 'smoke') next.what = 'omen.2'; } next.start = Math.min(next.from, orb.to + .2); next.spots.unshift({ ...next.spots[0], name: 'omen.2', cloud: false }, { ...next.spots[0], name: 'omen.2', cloud: false }); }
    const cut = (group, start) => group.from < first + gap * 1.5 || (!start && group.to > last - gap * 1.5), puffs = groups.filter(group => group.puff && group.seen > 1).sort((a, b) => a.from - b.from); puffs.forEach((group, i) => nameSmoke(group, puffs.slice(0, i), all, sure, metre, people, cut));
    // Two names for one round thing on one spot, never both at once, are one thing: the name it had more often.
    const round = group => ['smoke', 'circle'].includes(core.abilityOf(group.what)?.shape); for (const group of [...groups].sort((a, b) => a.seen - b.seen)) { if (!round(group)) continue; const same = groups.find(other => other !== group && round(other) && other.seen >= group.seen && other.what !== group.what && near(other.spots[0], group.spots[0]) < metre * 1.6 && group.from < other.to + 1.5 && other.from < group.to + 1.5 && ![...group.times].some(i => other.times.has(i))); if (same) { same.from = Math.min(same.from, group.from); same.to = Math.max(same.to, group.to); groups.splice(groups.indexOf(group), 1); } }
    // Once all five of a team have been seen, whatever is named after anyone else was read wrong.
    const crew = { team: new Set(), foe: new Set() }; for (const team of ['team', 'foe']) { const count = {}; for (const { found } of all) for (const id of found.alive[team]) count[id] = (count[id] || 0) + 1; for (const id in count) if (count[id] > Math.max(2, all.length * .02)) crew[team].add(id); }
    for (const group of [...groups]) { const team = group.sides.foe > group.sides.team ? 'foe' : 'team', mine = what => crew[team].has(what.split('.')[0]); if (crew[team].size !== 5 || group.what === 'omen.orb' || !core.abilityOf(group.what) || mine(group.what)) continue; const names = {}; for (const { name } of group.spots) if (name !== 'omen.orb' && core.abilityOf(name) && mine(name)) names[name] = (names[name] || 0) + 1; const [next] = Object.entries(names).sort((a, b) => b[1] - a[1]); if (next) group.what = next[0]; else groups.splice(groups.indexOf(group), 1); }
    const list = []; for (const group of groups) {
      const ability = core.abilityOf(group.what) || {}, roams = group.fly || ROAMS.has(group.what), edge = group.from < first + gap * 1.5 || group.to > last - gap * 1.5, share = group.seen / Math.max(1, (group.to - group.from) / gap + 1);
      // Something seen a single time among many readings, or only now and then, was read wrong. A ring seen whole twice is real.
      if (looked.length > 3 && !group.landed && (group.seen < 2 || (!edge && group.to - group.from < (group.whole ? .3 : .5)) || share < (ability.shape ? .2 : .12))) continue; const team = group.sides.foe > group.sides.team ? 'foe' : 'team';
      const thing = { what: group.what === 'omen.orb' ? 'omen.2' : group.what, ...(group.fly ? { fly: true } : {}), side: team, from: (group.start ?? group.from) - gap / 2, to: group.to + gap / 2, seen: group.seen }; thing.way = roams ? smooth(group.spots.map(({ name, what, tone, wide, cloud, reach, ...spot }) => spot)) : [{ t: group.from, ...settled(group.spots, ability, metre) }];
      if (group.path && thing.what === 'harbor.1' && thing.way[0].path && group.from > first + gap * 1.5) { const cast = group.cast ?? group.from - gap, owner = people.find(person => person.id === 'harbor' && person.side === team && during(person, cast)), at = owner && spotAt(owner.way, cast, 1.5); if (at) thing.way[0] = fromCaster(thing.way[0], at, metre, groups.filter(other => other.puff && other.from < group.to && other.to > group.from).map(other => other.spots[0])); }
      const was = before.find(old => old.what === thing.what && !!old.fly === !!thing.fly && old.from < thing.to + 1 && thing.from < old.to + 1 && (roams ? Math.abs(old.from - thing.from) < 2 : apart(points(old.way[0]), points(thing.way[0]), !ability.bends) < metre * 3)); thing.key = was?.key || thing.what + (group.fly ? '~' : '@') + group.from.toFixed(1);
      // Two smokes put down at once are two things, each with its own name, or only one of them would be drawn.
      while (list.some(other => other.key === thing.key && other.side === thing.side)) thing.key += '+';
      // It was already on the board: it stays as it was, unless it has now been seen far more often.
      if (was) { if (was.from < thing.from) thing.from = Math.max(was.from, first - gap); const long = way => way[0].path ? spread(points(way[0])) : 0; if (!roams && was.seen >= 4 && thing.seen < was.seen * 1.8 && long(thing.way) < long(was.way) * 1.15) thing.way = was.way; thing.seen = Math.max(thing.seen, roams ? 0 : thing.way === was.way ? was.seen : 0); }
      list.push(thing);
    } return [...list, ...rolling].sort((a, b) => a.from - b.from);
  };
  // What points somewhere points away from whoever used it, from where they stood right then.
  const aim = (things, people) => { for (const thing of things) { const ability = core.abilityOf(thing.what), spot = thing.way[0]; if (!ability?.shape || spot.path || spot.turn !== undefined || ['smoke', 'circle'].includes(ability.shape)) continue; const owner = people.find(person => person.id === ability.agent && person.side === thing.side && during(person, thing.from)), at = owner && spotAt(owner.way, thing.from, 4); if (at) spot.turn = Math.round(near(at, spot) > UNIT * .02 ? Math.atan2(spot.y - at.y, spot.x - at.x) * 180 / Math.PI : at.look ?? 270); } };
  const long = points => points.slice(1).reduce((sum, point, i) => sum + Math.hypot(point[0] - points[i][0], point[1] - points[i][1]), 0);

  // The line under an ability of whoever is on screen goes grey when a charge is used. That is a cast, by them, right then.
  // Something bright behind that line can hide it for a moment, so the readings before and after are compared, not neighbours.
  const casts = all => {
    const list = [], middle = values => [...values].sort((a, b) => a - b)[values.length >> 1], calm = values => Math.max(...values) - Math.min(...values) < .28; for (let slot = 0; slot < 4; slot++) {
      let run = []; const close = () => {
        for (let i = 2; i < run.length - 1; i++) {
          const before = run.slice(Math.max(0, i - 4), i).filter(item => run[i].t - item.t < 2.5).map(item => item.v), after = run.slice(i, i + 4).filter(item => item.t - run[i].t < 2.5).map(item => item.v);
          if (before.length < 2 || after.length < 2 || !calm(before) || !calm(after) || middle(before) - middle(after) < .3) continue; const t = (run[i - 1].t + run[i].t) / 2; if (!list.some(cast => cast.slot === slot && Math.abs(t - cast.t) < .7)) list.push({ t, id: run[i].id, slot, what: run[i].id + '.' + slot });
        } run = [];
      };
      for (const { t, found } of all) { const id = found.eyes, v = found.charges?.[slot]; if (!id) continue; if (run.length && (run.at(-1).id !== id || t - run.at(-1).t > 4)) close(); if (v !== null && v !== undefined) run.push({ t, v, id }); } close();
    }
    // At the start of a round, or when the view changes, everything moves at once. Nobody casts three things in one instant.
    return list.filter(cast => list.filter(other => Math.abs(other.t - cast.t) < .5).length < 3).sort((a, b) => a.t - b.t);
  };
  // Everything that appears on the map was used by someone: its agent, on that side. The bar at the bottom only tells this for whoever is on screen.
  const used = (sure, things, people, all) => {
    const list = sure.map(cast => ({ ...cast, side: 'team' })); for (const thing of things) {
      if (thing.fly) continue; const { from: t, what, side: team } = thing, [id, slot] = what.split('.'), spot = thing.way[0]; if (t < all[0].t + .6 || !all.some(item => item.t < t - .1 && item.t > t - 1.3 && !item.found.people) || Number(slot) > 3 || !people.some(person => person.id === id && person.side === team && (person.born === null || t > person.born - 1) && (person.dead === null || t < person.dead + 1.5))) continue;
      const known = list.find(cast => cast.what === what && cast.side === team && Math.abs(cast.t - t) < (slot === '3' ? 14 : 3)); if (known) { if (known.at === undefined && !core.abilityOf(what)?.shape) known.at = { x: spot.x, y: spot.y }; continue; }
      list.push({ t, id, slot: Number(slot), what, side: team, at: { x: spot.x, y: spot.y } });
    } return list.sort((a, b) => a.t - b.t);
  };
  const flashed = (all, step) => { const list = []; for (const { t, found } of all) if (found.flashed) { const last = list.at(-1); if (last && t - last.to < step * 2.5) last.to = t; else list.push({ from: t, to: t, id: found.eyes || '' }); } return list; };
  // The spike is with someone, or it lies on one spot. With someone it hangs beside their icon, on a side that turns with the minimap,
  // so where it is drawn says who has it, never where it is. Gives stretches of time: `by` whom, or the spot.
  const spike = (all, metre, people, before = [], down = []) => {
    // One reading alone can take scenery for it, so another one close in time has to say the same: the same carrier, or the same place.
    const agree = (a, b) => a !== b && Math.abs(a.t - b.t) < 2.6 && (a.by && a.by === b.by || near(a, b) < metre * (a.by || b.by ? 2 + PACE * Math.abs(a.t - b.t) : 2)), marks = all.flatMap(({ t, found }) => { const token = found.tokens.find(item => item.kind === 'spike'); return token ? [{ t, x: token.x, y: token.y, by: token.by }] : []; }), seen = marks.filter(item => all.length < 3 || marks.some(other => agree(item, other))); if (!seen.length) return [];
    const spots = []; for (const one of seen) { if (spots.some(spot => near(spot, one) < metre * 1.2)) continue; const by = seen.filter(other => near(one, other) < metre * 1.2 && Math.abs(other.t - one.t) < 12); if (by.length > 1 && by.at(-1).t - by[0].t > .15 && by.filter(item => item.by).length < by.length * .7) spots.push({ x: middle(by.map(item => item.x)), y: middle(by.map(item => item.y)) }); }
    const crew = people.filter(person => person.side === 'team'), states = [...crew.map(person => ({ person })), ...spots.map(spot => ({ spot }))]; if (!states.length) return [];
    const was = (state, t) => before.some(old => old.from <= t && t <= old.to && (state.spot ? old.x !== undefined && near(old, state.spot) < metre * 2 : old.by === state.person.id)), cost = (state, item) => { let off; if (state.spot) off = Math.max(0, near(state.spot, item) / metre - .8) + (item.by ? 1.1 : .35); else if (item.by === state.person.id) off = 0; else { const at = during(state.person, item.t) && spotAt(state.person.way, item.t, 60); if (!at) return 9; const far = near(at, item) / metre; off = Math.max(0, far - 3.7) + Math.max(0, 1.4 - far) * .4 + (item.by ? 1 : .7); } return Math.min(5, off) - (was(state, item.t) ? .6 : 0); };
    const sums = [], from = []; seen.forEach((item, i) => { const top = i ? Math.min(...sums[i - 1]) : 0; sums.push([]); from.push([]); states.forEach((state, k) => { const stay = i ? sums[i - 1][k] : 0, move = top + 4.5; from[i][k] = !i || stay <= move ? k : sums[i - 1].indexOf(top); sums[i][k] = Math.min(stay, move) + cost(state, item); }); });
    let k = sums.at(-1).indexOf(Math.min(...sums.at(-1))); const order = []; for (let i = seen.length - 1; i >= 0; i--) { order[i] = k; k = from[i][k]; }
    const list = []; seen.forEach(({ t }, i) => { const last = list.at(-1), state = states[order[i]]; const fits = cost(state, seen[i]) < 2.5 ? 1 : 0; if (last && last.state === state && t - last.to < 25) { last.to = t; last.n += fits; return; } list.push({ state, from: t, to: t, n: fits }); });
    // A stretch that hardly any reading agrees with is nobody's. The less often it was seen, the sooner it is let go of.
    if (all.length > 2) for (let i = list.length; i--;) if (list[i].n < 2) list.splice(i, 1); const keeps = (n, most) => all.length < 3 ? most : Math.min(most, 2 + n * 2);
    return pinned(list.flatMap(({ state, from: start, to, n }, i) => {
      const next = list[i + 1], left = list[i - 1], first = i ? Math.max(start - 1.2, (left.to + start) / 2) : start - (seen[0].t - all[0].t < 3 ? 3 : .3); if (state.spot) return [{ from: first, to: next ? Math.min(to + keeps(n, 14), (to + next.from) / 2 + .001) : to + keeps(n, 14), ...state.spot }];
      // Whoever has it keeps it until someone else does. If they die it lies where they fell.
      const { person } = state, end = next ? Math.min(to + keeps(n, 20), Math.max(to, next.from - 1.2, (to + next.from) / 2)) : to + keeps(n, 20), fell = person.dead !== null && person.dead > start && person.dead < end ? person.dead : null, at = fell !== null && spotAt(person.way, fell, 60); return [{ from: first, to: fell ?? end, by: person.id }, ...(at && !(next && next.state.spot) ? [{ from: fell, to: Math.min(end, fell + 14), x: at.x, y: at.y }] : [])];
    }), seen, down, metre, people);
  };
  // How the spike is doing. It takes 4 seconds to plant and blows up 45 seconds later. If it is over sooner while someone who defends
  // is still alive, it was defused, and that takes 7 seconds. When exactly the defuse began is worked out from that, not seen.
  const plants = (all, before = []) => {
    const runs = []; for (const { t, found } of all) if (found.planted) { const run = runs.at(-1); if (run && t - run.to < 3 && t - run.from < 47) { run.to = t; run.n++; } else runs.push({ from: t, to: t, n: 1 }); }
    // A red or orange wall behind the clock can look like it now and then. The real thing stays there.
    const steady = run => run.n > .5 * all.filter(({ t }) => t >= run.from && t <= run.to).length;
    const end = all.at(-1).t; return runs.filter(run => run.n > 2 && steady(run) && run.to - run.from > (end - run.to > 3 ? 3.4 : .8)).map(run => { const old = before.find(item => run.from > item.from - 3 && run.from < item.to + 3), from = old && run.from > old.from ? old.from : run.from, cut = old && from === old.from ? old.start === old.from : all[0].t > from - 4, over = end - run.to > 3, whole = run.to - from, later = all.filter(({ t }) => t > run.to + .9 && t < run.to + 4.5), ours = all.filter(({ t, found }) => t > from - 25 && t <= from && found.tokens.some(item => item.kind === 'spike')).length > 3, held = later.filter(({ found }) => found.alive[ours ? 'foe' : 'team'].length).length; return { from, to: over ? run.to + .4 : Math.max(run.to, end), start: cut ? from : from - 4, ...(over && !cut && whole > 4 && whole < 43 && later.length > 3 && held > later.length * .7 ? { defuse: Math.max(from + .5, run.to - 7) } : {}) }; });
  };
  const downAt = (story, time) => { const plant = (story.plants || []).find(item => time >= item.start && time <= item.to); return !plant ? '' : time < plant.from ? 'planting' : plant.defuse !== undefined && time >= plant.defuse ? 'defusing' : 'planted'; };
  // Once it is down it is in one spot until the end of the round.
  const pinned = (list, seen, plants, metre, people) => {
    for (const plant of plants) {
      const by = seen.filter(item => item.t > plant.from - .5 && item.t < plant.to), base = by.map(item => ({ item, n: by.filter(other => near(item, other) < metre * 1.6).length })).sort((a, b) => b.n - a.n)[0]?.item, group = base ? by.filter(item => near(item, base) < metre * 1.6) : [], holder = list.find(item => item.by !== undefined && item.from <= plant.from && item.to >= plant.from - 5), person = holder && people.find(one => one.id === holder.by && one.side === 'team'), at = person && spotAt(person.way, plant.from, 60), spot = group.length > 2 ? { x: middle(group.map(item => item.x)), y: middle(group.map(item => item.y)) } : at ? { x: at.x, y: at.y } : null;
      // Nobody carries it any more, so where it is stays unknown until it is seen.
      if (!spot) { list = list.flatMap(item => item.by === undefined || item.to <= plant.from || item.from >= plant.to ? [item] : item.from < plant.from ? [{ ...item, to: plant.from }] : []); continue; }
      list = [...list.flatMap(item => item.to <= plant.from || item.from >= plant.to ? [item] : [...(item.from < plant.from ? [{ ...item, to: plant.from }] : []), ...(item.to > plant.to + 1 && item.by !== undefined ? [{ ...item, from: plant.to + .01 }] : [])]), { from: plant.from, to: plant.to, ...spot }].sort((a, b) => a.from - b.from);
    } return list;
  };
  const spikeAt = (story, time, people) => { const now = story.spike.find(item => time >= item.from && time < item.to); if (!now) return null; const how = downAt(story, time), state = how ? { state: how } : {}; if (now.by === undefined) return { x: now.x, y: now.y, ...state }; const who = people.find(person => person.id === now.by && person.side !== 'foe' && !person.dead); return who ? { x: who.x, y: who.y, by: now.by, ...state } : null; };

  // Where something on a way is at a moment, moving evenly from one sighting to the next. Longer gaps are only bridged while alive.
  const spotAt = (way, at, gap = 2.5) => {
    if (!way.length || at < way[0].t - gap || at > way.at(-1).t + gap) return null; let k = 0, end = way.length - 1; while (k < end) { const mid = (k + end + 1) >> 1; if (way[mid].t <= at) k = mid; else end = mid - 1; }
    const a = way[k], b = way[k + 1]; if (at <= a.t || !b) return { ...a, age: Math.max(0, at - a.t) }; const part = (at - a.t) / (b.t - a.t), late = Math.min(at - a.t, b.t - at);
    if (b.leap) return { ...(part < .5 ? a : b), age: 0 }; const look = a.look === undefined ? b.look : b.look === undefined ? a.look : (a.look + (((b.look - a.look) % 360 + 540) % 360 - 180) * part + 360) % 360; const o = way[k - 1], q = way[k + 2], span = b.t - a.t, bend = span < 1, u = part, uu = u * u, uuu = uu * u, slope = key => [o && !a.leap && b.t - o.t < 1.6 ? (b[key] - o[key]) / (b.t - o.t) * span : b[key] - a[key], q && !q.leap && q.t - a.t < 1.6 ? (q[key] - a[key]) / (q.t - a.t) * span : b[key] - a[key]], curve = key => { if (!bend) return a[key] + (b[key] - a[key]) * u; const [m, n] = slope(key); return (2 * uuu - 3 * uu + 1) * a[key] + (uuu - 2 * uu + u) * m + (3 * uu - 2 * uuu) * b[key] + (uuu - uu) * n; };
    return { x: curve('x'), y: curve('y'), ...(a.leg ? { leg: a.leg } : {}), ...(look === undefined ? {} : { look }), age: late > gap ? late : 0 };
  };
  // An opponent is only somewhere while they are seen. After that their last spot stays for a moment, and what they did until the next sighting is unknown.
  const sightAt = (way, at, gap = 2.4) => {
    let k = -1; while (k + 1 < way.length && way[k + 1].t <= at + .05) k++; if (k < 0) return null; const a = way[k], b = way[k + 1];
    if (b && !b.leap && b.t - a.t <= 1.3) return spotAt([a, b], Math.max(at, a.t)); return at - a.t <= gap ? { ...a, age: Math.max(0, at - a.t) } : null;
  };
  const viewer = (story, time) => (story.eyes.filter(item => item.t <= time + 1e-6).at(-1) || story.eyes[0])?.id || '';
  // Everything on the map at one moment.
  const at = (story, time, open = () => true) => {
    const me = viewer(story, time), people = []; for (const { id, side: team, way, born, dead } of story.people) { if (born !== null && time < born - .1) continue;
      if (dead !== null && time >= dead) { const last = way.at(-1); if (last && time - dead < 3) people.push({ id, life: born || 0, side: team, x: last.x, y: last.y, dead: true, age: time - dead }); continue; }
      const spot = team === 'foe' ? sightAt(way, time) : spotAt(way, time, 60); if (spot) people.push({ id, life: born || 0, side: team === 'foe' ? 'foe' : id === me ? 'me' : 'team', ...spot });
    }
    const out = story.tools.filter(thing => time >= thing.from && time <= thing.to).map(thing => { const { t, ...spot } = thing.way.length > 1 ? { ...[...thing.way].reverse().find(item => item.t <= time) || thing.way[0], ...(({ x, y }) => ({ x, y }))(spotAt(thing.way, time, 60)) } : thing.way[0]; return { key: thing.key, ...(thing.fly ? { fly: true } : {}), what: thing.what, side: thing.side, age: time - thing.from, ...spot }; });
    // A flash goes off in front of whoever threw it. Opponents seen there right then were looking at it or walked into it.
    const casts = story.casts.filter(cast => time >= cast.t && time - cast.t < 1.8).map(cast => { const from = story.people.find(person => person.id === cast.id && person.side === cast.side && during(person, cast.t)), spot = from && spotAt(from.way, cast.t, 3); return { ...cast, age: time - cast.t, ...(spot ? { x: spot.x, y: spot.y, look: spot.look } : cast.at || {}), flash: core.abilityOf(cast.what)?.icon === 'flash' }; }), metre = UNIT / spanOf(story.map);
    for (const cast of casts) if (cast.flash && cast.side === 'team' && cast.x !== undefined && cast.age > .3) for (const person of people) if (person.side === 'foe' && !person.dead) {
      const from = cast.at || cast, turn = cast.at || cast.look === undefined ? 0 : Math.abs(((Math.atan2(person.y - cast.y, person.x - cast.x) * 180 / Math.PI - cast.look) % 360 + 540) % 360 - 180);
      if ((cast.at || cast.look !== undefined) && near(person, from) / metre < 30 && turn < 55 && open(from, person)) person.flashed = true;
    }
    const blind = story.flashed.find(item => time >= item.from - .1 && time <= item.to + .15) || null; if (blind) for (const person of people) if (person.side === 'me') person.flashed = true;
    return { map: story.map, me, people, tools: out, spike: spikeAt(story, time, people), casts, blind };
  };
  // One moment as things for the board, in its whole numbers.
  const tokens = state => {
    const whole = value => Math.round(Math.max(0, Math.min(UNIT, value))), step = value => Math.round(Math.max(-UNIT, Math.min(UNIT, value))), list = [], count = { team: 0, foe: 0 };
    for (const { id, side: team, dead, x, y } of [...state.people].sort((a, b) => (b.side === 'me') - (a.side === 'me'))) { const camp = team === 'foe' ? 'foe' : 'team'; if (dead || count[camp] === 5) continue; count[camp]++; list.push({ kind: 'agent', what: id, side: team, x: whole(x), y: whole(y) }); }
    for (const item of state.tools) { const shape = core.abilityOf(item.what)?.shape; if (item.fly && shape !== 'smoke') continue; const path = shape && item.path?.length > 1 && item.path.length < 25 ? item.path.map(point => point.map(step)) : null; list.push({ kind: 'utility', what: item.what, side: item.side === 'foe' ? 'foe' : 'team', x: whole(item.x), y: whole(item.y), ...(path ? { path } : shape && !['circle', 'smoke'].includes(shape) ? { turn: Math.round(((item.turn ?? 270) % 360 + 360) % 360) % 360 } : {}) }); }
    if (state.spike) list.push({ kind: 'spike', x: whole(state.spike.x), y: whole(state.spike.y), ...(state.spike.state ? { state: state.spike.state } : {}) }); return list;
  };
  // Icons on one spot step aside just enough to all show. Each starts from where it stood a moment ago and moves on slowly,
  // so a team that stays close together does not keep swapping places. x and y are pixels, a and b how far it stepped aside.
  const aside = (list, room, passed) => {
    const calm = passed > 0 && passed < 400, fade = calm ? Math.exp(-passed / 1200) : 1, most = calm ? passed * .045 : Infinity; for (const item of list) { item.oldA = item.a; item.oldB = item.b; item.a = (item.a || 0) * fade; item.b = (item.b || 0) * fade; }
    for (let round = 0; round < 12; round++) { let quiet = true; for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const p = list[i], q = list[j]; let dx = q.x + q.a - p.x - p.a, dy = q.y + q.b - p.y - p.b, far = Math.hypot(dx, dy); if (far >= room) continue; if (far < .5) { dx = Math.cos(i * 2.4 + j); dy = Math.sin(i * 2.4 + j); far = 1; } quiet = false; const push = (room - far) / far / 2; p.a -= dx * push; p.b -= dy * push; q.a += dx * push; q.b += dy * push;
    } if (quiet) break; }
    for (const item of list) { if (item.oldA !== undefined) { const dx = item.a - item.oldA, dy = item.b - item.oldB, far = Math.hypot(dx, dy); if (far > most) { item.a = item.oldA + dx / far * most; item.b = item.oldB + dy / far * most; } } delete item.oldA; delete item.oldB; }
  };
  const api = Object.freeze({ weave, at, tokens, path, spotAt, viewer, during, aside });
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else scope.KixotVodLive = api;
})(typeof window === 'undefined' ? globalThis : window);
