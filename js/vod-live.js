// Turns many readings of the minimap into one moving picture: where everyone is at any moment, what utility
// is out, from when to when, and who used it. No page and no video in here, so it can be tested on its own.
(function (scope) {
  'use strict';
  const UNIT = 10000, core = scope.KixotVodCore || (typeof require === 'function' ? require('./vod-core.js') : null);
  // Metres a second. The fastest run is a little under seven, sprinting abilities reach about nine.
  const PACE = 9, SLACK = 1.6, LOST = 2.6;
  const spanOf = map => core.MAPS.find(item => item.id === map)?.span || 135, side = token => token.side === 'foe' ? 'foe' : 'team';
  const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  // The most believable way someone moved. Every reading offers a few places, and nobody crosses the map in an instant,
  // so a place that does not fit the ones before and after it is left out. A real jump, like a teleport, stays: it holds.
  const path = (steps, metre) => {
    const list = []; steps.forEach((step, i) => step.spots.forEach(spot => list.push({ ...spot, t: step.t, i })));
    let end = null; for (let n = 0; n < list.length; n++) {
      const spot = list[n]; spot.sum = spot.score; spot.from = null;
      for (let m = n - 1; m >= 0 && spot.i - list[m].i <= 14; m--) {
        const other = list[m]; if (other.i === spot.i) continue; const time = spot.t - other.t, over = Math.max(0, near(spot, other) / metre - PACE * time - SLACK);
        const sum = other.sum + spot.score - (over ? Math.min(LOST, .35 + over * .22) : 0) - near(spot, other) / metre * .004; if (sum > spot.sum) { spot.sum = sum; spot.from = other; spot.leap = over > 4; }
      }
      if (!end || spot.sum > end.sum) end = spot;
    }
    const way = []; for (let spot = end; spot; spot = spot.from) way.push(spot); return way.reverse().map(({ x, y, t, score, leap, look }) => ({ x, y, t, score, ...(leap ? { leap: true } : {}), ...(look === undefined ? {} : { look }) }));
  };

  // A real icon has most of its ring. What only looks like one, such as a barrier beside a teammate, never does.
  const whole = ring => ring === undefined ? 1 : Math.max(.2, Math.min(1, (ring - .1) / .28));

  // From when to when someone was alive. They are back in the next round, and a portrait gone for an instant is not a death.
  const lives = up => { const runs = []; up.forEach((alive, i) => { if (!alive) return; const run = runs.at(-1); if (run && i - run.to < 4) run.to = i + 1; else runs.push({ from: i, to: i + 1 }); }); const list = runs.filter(run => run.to - run.from > 2 || up.length < 8); if (list.length && list[0].from < 4) list[0].from = 0; if (list.length && list.at(-1).to > up.length - 4) list.at(-1).to = up.length; return list.length ? list : [{ from: 0, to: up.length }]; };
  const during = (person, time) => (person.born === null || time >= person.born - .1) && (person.dead === null || time < person.dead);

  // Readings in order of time: { t, found }. Gives everything that happens between the first and the last.
  const weave = readings => {
    const list = readings.filter(item => item.found?.map).sort((a, b) => a.t - b.t); if (!list.length) return null;
    const votes = {}; for (const { found } of list) votes[found.map] = (votes[found.map] || 0) + 1; const map = Object.entries(votes).sort((a, b) => b[1] - a[1])[0][0], all = list.filter(item => item.found.map === map), metre = UNIT / spanOf(map);
    const step = all.length > 1 ? Math.min(...all.slice(1).map((item, i) => item.t - all[i].t).filter(gap => gap > .02)) : .2, people = [], fits = all.map(({ found }) => found.trail?.fit || 0), best = [...fits].sort((a, b) => a - b)[Math.floor(fits.length * .8)] || 1, clarity = fits.map(fit => Math.max(.25, Math.min(1, fit / best / .8)));
    // Who is alive comes from the portraits. A portrait that is misread for an instant does not bring anyone back.
    for (const team of ['team', 'foe']) for (const id of new Set(all.flatMap(({ found }) => [...found.alive[team], ...found.tokens.filter(token => token.kind === 'agent' && side(token) === team).map(token => token.what)]))) {
      if (!id) continue; const seen = [], up = all.map(({ found }) => found.alive[team].includes(id));
      if (up.filter(Boolean).length < Math.max(2, all.length * .02) && !(team === 'foe' && !all.some(({ found }) => found.alive.foe.length))) continue;
      all.forEach(({ t, found }, i) => {
        const token = found.tokens.find(item => item.kind === 'agent' && item.what === id && side(item) === team), hidden = found.hidden.includes(id), spots = [];
        if (token) spots.push({ x: token.x, y: token.y, score: hidden ? .1 : (.55 + .45 * (token.sure ?? .6)) * whole(token.ring), look: hidden ? undefined : found.looks?.[id] });
        if (team === 'team') for (const other of found.others || []) if (other.id === id && !spots.some(spot => near(spot, other) < metre * 1.6) && spots.length < 9) spots.push({ x: other.x, y: other.y, score: Math.max(.04, Math.min(.6, (other.score - .2) * .8)) * whole(other.ring) });
        for (const beam of found.tokens) if (beam.what === id + '.3' && beam.kind === 'utility' && side(beam) === team && core.abilityOf(beam.what)?.shape === 'lane' && !spots.some(spot => near(spot, beam) < metre * 1.6)) spots.push({ x: beam.x, y: beam.y, score: .5 });
        if (spots.length && (team === 'foe' || up[i] || up[i - 1] || up[i + 1])) seen.push({ t, i, spots: spots.map(spot => ({ ...spot, score: spot.score * clarity[i] })) });
      });
      // Dead when the portrait stays away. Between two sightings of an opponent nothing is known, so they fade out.
      for (const life of lives(up)) { const steps = seen.filter(({ i }) => i >= life.from - 1 && i < life.to + 1); if (steps.length < (team === 'foe' ? 1 : 2) && all.length > 2) continue; people.push({ id, side: team, steps, way: path(steps, metre), born: life.from ? all[life.from].t : null, dead: life.to < all.length ? all[life.to].t : null }); }
    }
    // Two faces can look alike, but two people never share one icon for long. Everyone's way is chosen again and again with the others in mind.
    const heft = person => person.way.reduce((sum, spot) => sum + spot.score, 0) / (person.way.length || 1); for (let round = 0; round < 4; round++) for (const person of [...people].filter(item => item.side === 'team').sort((a, b) => heft(a) - heft(b))) {
      const taken = new Map(); for (const other of people) if (other !== person && other.side === 'team') for (const spot of other.way) { if (!taken.has(spot.t)) taken.set(spot.t, []); taken.get(spot.t).push(spot); }
      person.way = path(person.steps.map(({ t, spots }) => ({ t, spots: spots.map(spot => ({ ...spot, score: spot.score - (taken.get(t) || []).reduce((sum, other) => near(spot, other) < metre * 2.4 ? sum + .75 * Math.min(1, other.score / Math.max(.1, spot.score)) : sum, 0) })) })), metre);
    }
    // An opponent is only seen for a moment, so two names on one spot are one person: whoever was seen there more often.
    for (const person of people) if (person.side === 'foe') person.way = person.way.filter(spot => !people.some(other => other !== person && other.side === 'foe' && (other.steps.length > person.steps.length || (other.steps.length === person.steps.length && other.id < person.id)) && other.way.some(item => Math.abs(item.t - spot.t) < 1 && near(item, spot) < metre * 4)));
    for (let i = people.length; i--;) if (!people[i].way.length) people.splice(i, 1);
    for (const person of people) { delete person.steps; person.way = person.way.filter(spot => person.dead === null || spot.t <= person.dead).map(({ score, ...spot }) => spot); }
    const eyes = all.filter(({ found }) => found.eyes).map(({ t, found }) => ({ t, id: found.eyes })).filter((item, i, list) => !i || item.id !== list[i - 1].id);
    const out = joined(tools(all, metre, step), metre); return { map, from: all[0].t, to: all.at(-1).t, step, people, tools: out, casts: used(casts(all), out, people, all), flashed: flashed(all, step), spike: spike(all, metre), eyes };
  };

  // The same piece of utility in reading after reading is one thing, with a beginning and an end.
  // What was only covered for a moment is still the same thing when it shows again.
  const joined = (list, metre) => { const out = []; for (const thing of list.sort((a, b) => a.from - b.from)) { const what = core.abilityOf(thing.what), still = !what?.shape || STILL.includes(what.shape), same = still && out.find(item => item.what === thing.what && item.side === thing.side && thing.from >= item.to && thing.from - item.to < (what?.shape ? 5 : 14) && near(item.way.at(-1), thing.way[0]) < metre * 3.2); if (same) { same.to = thing.to; same.way = same.way.length > 1 || thing.way.length > 1 ? [...same.way, ...thing.way] : same.way; same.seen = (same.seen || 0) + (thing.seen || 0); } else out.push(thing); } return out; };
  const STILL = ['smoke', 'circle', 'bar', 'cross', 'lane', 'cone'], tools = (all, metre, step) => {
    const open = [], done = [], looked = all.filter(({ found }) => !found.people);
    looked.forEach(({ t, found }, i) => {
      for (const token of found.tokens) {
        if (token.kind !== 'utility' || !token.what) continue; const middle = token.path ? { x: token.x + token.path[token.path.length >> 1][0], y: token.y + token.path[token.path.length >> 1][1] } : token;
        const fixed = STILL.includes(core.abilityOf(token.what)?.shape), reach = metre * (token.path ? 14 : fixed ? 3.2 : 5 + 9 * Math.min(1, step * 2)); let best = null; for (const thing of open) if (thing.what === token.what && thing.side === side(token) && thing.last < i && near(thing.middle, middle) < reach && (!best || near(thing.middle, middle) < near(best.middle, middle))) best = thing;
        if (!best) open.push(best = { what: token.what, side: side(token), from: t, seen: 0, way: [] }); best.seen++; best.last = i; best.to = t; best.middle = middle; best.way.push({ t, x: token.x, y: token.y, ...(token.path ? { path: token.path } : {}), ...(token.turn === undefined ? {} : { turn: token.turn }) });
      }
      for (let k = open.length; k--;) if (i - open[k].last > 3) done.push(...open.splice(k, 1));
    });
    const gap = looked.length > 1 ? (looked.at(-1).t - looked[0].t) / (looked.length - 1) : step;
    // Something seen a single time among many readings was read wrong. The end is halfway to the first reading without it.
    return [...done, ...open].filter(thing => thing.seen > 1 || looked.length < 4).map(({ last, middle, seen, ...thing }) => {
      const still = thing.way.every(spot => near(spot, thing.way[0]) < metre * 1.8); if (still) { const mid = key => [...thing.way].map(spot => spot[key]).sort((a, b) => a - b)[thing.way.length >> 1], whole = thing.way.filter(spot => spot.path).sort((a, b) => long(b.path) - long(a.path))[0]; thing.way = [whole ? { ...whole, t: thing.from } : { ...thing.way[0], x: mid('x'), y: mid('y') }]; }
      return { ...thing, from: thing.from - gap / 2, to: thing.to + gap / 2, seen };
    });
  };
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
      const { from: t, what, side: team } = thing, [id, slot] = what.split('.'), spot = thing.way[0]; if (t < all[0].t + .6 || !all.some(item => item.t < t - .1 && item.t > t - 1.3 && !item.found.people) || Number(slot) > 3 || !people.some(person => person.id === id && person.side === team && (person.born === null || t > person.born - 1) && (person.dead === null || t < person.dead + 1.5))) continue;
      const known = list.find(cast => cast.what === what && cast.side === team && Math.abs(cast.t - t) < (slot === '3' ? 14 : 3)); if (known) { if (known.at === undefined && !core.abilityOf(what)?.shape) known.at = { x: spot.x, y: spot.y }; continue; }
      list.push({ t, id, slot: Number(slot), what, side: team, at: { x: spot.x, y: spot.y } });
    } return list.sort((a, b) => a.t - b.t);
  };
  const flashed = (all, step) => { const list = []; for (const { t, found } of all) if (found.flashed) { const last = list.at(-1); if (last && t - last.to < step * 2.5) last.to = t; else list.push({ from: t, to: t, id: found.eyes || '' }); } return list; };
  const spike = (all, metre) => path(all.filter(({ found }) => found.tokens.some(token => token.kind === 'spike')).map(({ t, found }) => ({ t, spots: found.tokens.filter(token => token.kind === 'spike').map(({ x, y }) => ({ x, y, score: .8 })) })), metre).map(({ score, ...spot }) => spot);

  // Where something on a way is at a moment, moving evenly from one sighting to the next. Longer gaps are only bridged while alive.
  const spotAt = (way, at, gap = 2.5) => {
    if (!way.length || at < way[0].t - gap || at > way.at(-1).t + gap) return null; let k = 0, end = way.length - 1; while (k < end) { const mid = (k + end + 1) >> 1; if (way[mid].t <= at) k = mid; else end = mid - 1; }
    const a = way[k], b = way[k + 1]; if (at <= a.t || !b) return { ...a, age: Math.max(0, at - a.t) }; const part = (at - a.t) / (b.t - a.t), late = Math.min(at - a.t, b.t - at);
    if (b.leap) return { ...(part < .5 ? a : b), age: 0 }; const look = a.look === undefined ? b.look : b.look === undefined ? a.look : (a.look + (((b.look - a.look) % 360 + 540) % 360 - 180) * part + 360) % 360; return { x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part, ...(look === undefined ? {} : { look }), age: late > gap ? late : 0 };
  };
  const viewer = (story, time) => (story.eyes.filter(item => item.t <= time + 1e-6).at(-1) || story.eyes[0])?.id || '';
  // Everything on the map at one moment.
  const at = (story, time, open = () => true) => {
    const me = viewer(story, time), people = []; for (const { id, side: team, way, born, dead } of story.people) { if (born !== null && time < born - .1) continue;
      if (dead !== null && time >= dead) { const last = way.at(-1); if (last && time - dead < 3) people.push({ id, life: born || 0, side: team, x: last.x, y: last.y, dead: true, age: time - dead }); continue; }
      const spot = spotAt(way, time, team === 'foe' ? 2.4 : 60); if (spot) people.push({ id, life: born || 0, side: team === 'foe' ? 'foe' : id === me ? 'me' : 'team', ...spot });
    }
    const out = story.tools.filter(thing => time >= thing.from && time <= thing.to).map(thing => { const { t, ...spot } = thing.way.length > 1 ? { ...[...thing.way].reverse().find(item => item.t <= time) || thing.way[0], ...(({ x, y }) => ({ x, y }))(spotAt(thing.way, time, 60)) } : thing.way[0]; return { what: thing.what, side: thing.side, age: time - thing.from, ...spot }; });
    // A flash goes off in front of whoever threw it. Opponents seen there right then were looking at it or walked into it.
    const casts = story.casts.filter(cast => time >= cast.t && time - cast.t < 1.8).map(cast => { const from = story.people.find(person => person.id === cast.id && person.side === cast.side && during(person, cast.t)), spot = from && spotAt(from.way, cast.t, 3); return { ...cast, age: time - cast.t, ...(spot ? { x: spot.x, y: spot.y, look: spot.look } : cast.at || {}), flash: core.abilityOf(cast.what)?.icon === 'flash' }; }), metre = UNIT / spanOf(story.map);
    for (const cast of casts) if (cast.flash && cast.side === 'team' && cast.x !== undefined && cast.age > .3) for (const person of people) if (person.side === 'foe' && !person.dead) {
      const from = cast.at || cast, turn = cast.at || cast.look === undefined ? 0 : Math.abs(((Math.atan2(person.y - cast.y, person.x - cast.x) * 180 / Math.PI - cast.look) % 360 + 540) % 360 - 180);
      if ((cast.at || cast.look !== undefined) && near(person, from) / metre < 30 && turn < 55 && open(from, person)) person.flashed = true;
    }
    const blind = story.flashed.find(item => time >= item.from - .1 && time <= item.to + .15) || null; if (blind) for (const person of people) if (person.side === 'me') person.flashed = true;
    return { map: story.map, me, people, tools: out, spike: spotAt(story.spike, time, 3), casts, blind };
  };
  const api = Object.freeze({ weave, at, path, spotAt, viewer, during });
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else scope.KixotVodLive = api;
})(typeof window === 'undefined' ? globalThis : window);
