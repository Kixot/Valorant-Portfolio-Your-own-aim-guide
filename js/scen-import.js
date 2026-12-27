(function (scope) {
  'use strict';
  // Turns a board from a review into a round on one of Kixot's own maps. The spike is put on a site, and everyone
  // keeps their distance and direction from it. The map, turn and size that fit with the least moving are used.
  const node = typeof module !== 'undefined' && module.exports;
  const core = node ? require('./scen-core.js') : scope.KixotScenCore, make = node ? require('./scen-make.js') : scope.KixotScenMake, check = node ? require('./scen-check.js') : scope.KixotScenCheck, { facing } = node ? require('./scen-game.js') : scope.KixotScenGame;
  const UNIT = 10000, WIDTHS = [95, 80, 66], TURNS = [[1, 0], [0, 1], [-1, 0], [0, -1]], MOVED = .5, { gap } = core;
  // For every metre of a map: the closest place somebody can stand. Worked out once per map.
  const known = new Map(), ground = id => {
    if (known.has(id)) return known.get(id); const place = core.world(id), { w, d } = place.map, open = [];
    for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) { const at = { x: x + .5, z: z + .5 }; if (core.clear(place, at, at)) open.push(at); }
    const near = []; for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) { let best = null, far = Infinity; for (const at of open) { const away = (at.x - x - .5) ** 2 + (at.z - z - .5) ** 2; if (away < far) { far = away; best = at; } } near.push(best); }
    const sites = Object.values(place.map.sites).map(name => { const list = open.filter(at => place.roomAt(at.x, at.z) === name), step = Math.max(1, Math.floor(list.length / 14)); return list.filter((_, i) => i % step === 0); });
    const result = { place, w, d, open, near, sites }; known.set(id, result); return result;
  };
  const closest = (here, x, z, taken) => {
    const exact = { x, z }; if (core.clear(here.place, exact, exact) && taken.every(other => gap(other, exact) > 1.1)) return exact;
    const quick = here.near[Math.min(here.d - 1, Math.max(0, Math.floor(z))) * here.w + Math.min(here.w - 1, Math.max(0, Math.floor(x)))]; if (quick && taken.every(other => gap(other, quick) > 1.1)) return quick;
    let best = null, far = Infinity; for (const at of here.open) { const away = gap(at, exact); if (away < far && taken.every(other => gap(other, at) > 1.1)) { far = away; best = at; } } return best;
  };
  const missing = board => { const has = test => board.tokens.some(test), list = []; if (!has(token => token.side === 'me')) list.push('me'); if (!has(token => token.kind === 'agent' && token.side === 'foe')) list.push('an enemy'); if (!has(token => token.kind === 'spike')) list.push('the spike'); return list; };
  const convert = (board, { side = 'attack', planted = false, name = '', id = '', label = () => 'enemy', span = 95 } = {}) => {
    if (missing(board).length) return null;
    const mode = side === 'attack' ? (planted ? 'post' : 'attack') : (planted ? 'retake' : 'hold'), spike = board.tokens.find(token => token.kind === 'spike'), me = board.tokens.find(token => token.side === 'me'), foes = board.tokens.filter(token => token.kind === 'agent' && token.side === 'foe').slice(0, 5), people = [me, ...foes], tries = [];
    // A board already on one of these maps keeps every spot. `span` is how many metres its square shows.
    const own = core.maps.find(map => map.id === board.map);
    if (own) {
      const here = ground(own.id), at = token => ({ x: (token.x / UNIT - .5) * span + here.w / 2, z: (token.y / UNIT - .5) * span + here.d / 2 }), from = at(spike), sites = Object.values(here.place.map.sites);
      const spot = here.open.filter(cell => sites.includes(here.place.roomAt(cell.x, cell.z))).reduce((a, b) => gap(b, from) < gap(a, from) ? b : a); tries.push({ map: own.id, spot, from, c: 1, s: 0, width: span, cost: 0 });
    } else for (const map of core.maps) { const here = ground(map.id); for (const cells of here.sites) for (const spot of cells) for (const [c, s] of TURNS) for (const width of WIDTHS) {
      let cost = (WIDTHS[0] - width) / 40; for (const token of people) { const dx = (token.x - spike.x) / UNIT * width, dz = (token.y - spike.y) / UNIT * width, x = spot.x + dx * c - dz * s, z = spot.z + dx * s + dz * c, at = here.near[Math.min(here.d - 1, Math.max(0, Math.floor(z))) * here.w + Math.min(here.w - 1, Math.max(0, Math.floor(x)))], off = gap(at, { x, z }); if (off > .8) cost += off + 1.5; if (cost > 60) break; }
      tries.push({ map: map.id, spot, c, s, width, cost });
    } }
    tries.sort((a, b) => a.cost - b.cost); const options = [];
    for (const item of tries.slice(0, 40)) {
      const here = ground(item.map), taken = [], put = token => { const dx = (token.x - spike.x) / UNIT * item.width, dz = (token.y - spike.y) / UNIT * item.width, base = item.from || item.spot, want = { x: base.x + dx * item.c - dz * item.s, z: base.z + dx * item.s + dz * item.c }, at = closest(here, want.x, want.z, taken); if (!at) return null; taken.push(at); return { x: at.x, z: at.z, moved: gap(at, want) }; };
      const spots = people.map(put); if (spots.includes(null)) continue; const [mine, ...theirs] = spots, near = theirs.reduce((a, b) => gap(b, mine) < gap(a, mine) ? b : a);
      const [low, high] = make.limits(mode), draft = { id, name, map: item.map, mode, time: high, spot: { x: item.spot.x, z: item.spot.z }, me: { x: mine.x, z: mine.z, yaw: facing(mine, near) }, foes: theirs.map(foe => ({ x: foe.x, z: foe.z, yaw: facing(foe, mine) })), twist: 'none', mood: 'day' };
      let round = make.tidy(draft); if (!round || round.foes.length !== foes.length) continue; const first = core.review(make.build(round)); if (Number.isFinite(first.needed)) round = make.tidy({ ...round, time: Math.min(high, Math.max(low, Math.ceil(first.needed + 12))) });
      const reasons = core.review(make.build(round)).reasons.length, score = item.cost + reasons * 4, moved = spots.map((spot, i) => ({ who: i ? label(people[i]) : 'me', by: Math.round(spot.moved) || 1, far: spot.moved })).concat(item.from ? [{ who: 'the spike', by: Math.round(gap(item.from, item.spot)) || 1, far: gap(item.from, item.spot) }] : []).filter(spot => spot.far >= MOVED).map(({ who, by }) => ({ who, by }));
      options.push({ score, round, moved, mapName: core.maps.find(map => map.id === item.map).name });
    }
    if (!options.length) return null; options.sort((a, b) => a.score - b.score);
    // It has to be a round that can be won, so a stand-in player tries the closest fits, with more time where that helps.
    const wins = round => { const scenario = make.build(round); let won = 0; for (let i = 1; i <= 5; i++) if (check.play(scenario, { agent: 'kiran', gun: 'monsoon', level: 'normal' }, (scenario.seed + i * 13) >>> 0).state === 'won') won++; return won; };
    const [, high] = make.limits(mode), until = Date.now() + 1600; let best = null;
    search: for (const option of options.slice(0, 14)) for (const extra of [0, 10, 25]) {
      const round = make.tidy({ ...option.round, time: Math.min(high, option.round.time + extra) }), won = wins(round); if (!best || won > best.won) best = { ...option, round, won }; if (won >= 2 || Date.now() > until) break search; if (round.time === high) break;
    }
    return { ...best, notes: make.notes(make.build(best.round)) };
  };
  // Saved next to the rounds made by hand. Sending the same mistake again replaces its round.
  const send = round => {
    let store = null; try { store = JSON.parse(localStorage.getItem(make.STORE) || 'null'); } catch { /* start a new list */ }
    const others = (Array.isArray(store?.saved) ? store.saved : []).filter(item => item?.id !== round.id), full = others.length >= make.KEEP, saved = full ? others : [...others, round];
    try { localStorage.setItem(make.STORE, JSON.stringify({ draft: full ? { ...round, id: '' } : round, saved })); return full ? 'full' : 'saved'; } catch { return 'failed'; }
  };
  const api = Object.freeze({ convert, missing, send }); if (node) module.exports = api; else scope.KixotScenImport = api;
})(globalThis);
