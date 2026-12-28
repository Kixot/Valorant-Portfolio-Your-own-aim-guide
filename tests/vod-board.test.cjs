const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../js/vod-core.js');
const minimap = require('../js/vod-minimap.js');
const fx = require('../js/vod-fx.js');
const { convert, missing } = require('../js/scen-import.js');
const art = path.join(__dirname, '..', 'assets', 'valorant', 'board');
const token = (id, kind, extra) => ({ id, kind, x: 5000, y: 5000, ...extra });
const board = (tokens = [], extra = {}) => ({ map: 'ascent', tokens, happened: [], ...extra });
const agent = (id, side, x = 5000, y = 5000, what = 'omen') => token(id, 'agent', { side, what, x, y });

test('every map, agent and ability on the board has its picture', () => {
  for (const map of core.MAPS.filter(item => !item.own)) { assert.ok(fs.existsSync(path.join(art, `map-${map.id}.webp`)), map.id); assert.ok(map.span > 100 && map.span < 200, map.id); assert.ok(map.sites.length >= 2, map.id); }
  for (const { id } of core.AGENTS) { assert.ok(fs.existsSync(path.join(art, `agent-${id}.webp`)), id); assert.equal(core.KITS[id].length, id === 'astra' ? 5 : 4, id); core.KITS[id].forEach((ability, i) => { assert.equal(ability.id, `${id}.${i}`); assert.ok(fs.existsSync(path.join(art, `util-${id}-${i}.webp`)), ability.id); const picture = fx.pictureOf(ability); if (picture) assert.ok(fs.existsSync(path.join(art, picture + '.webp')), picture); }); assert.ok(fx.TONES[id], id); }
  assert.ok(fs.existsSync(path.join(art, 'ICARUS-LICENSE.txt')));
});
test('boards are checked completely', () => {
  const good = board([agent('a', 'me'), agent('b', 'foe', 10, 20, ''), token('c', 'utility', { what: 'omen.1', side: 'team', turn: 270 }), token('d', 'utility', { what: 'cypher.0', side: 'foe', turn: 5, size: 79 }), token('f', 'utility', { what: 'harbor.1', side: 'team', path: [[0, 0], [300, -200], [900, 40]] }), token('e', 'spike')]);
  assert.deepEqual(core.validateBoard(good), good); const line = id => ({ id, time: 0, tool: 'line', color: 0, size: 2, points: [1, 2, 3, 4] });
  assert.deepEqual(core.validateBoard({ ...good, happened: [line('one')], whatif: [line('two')] }).happened.map(item => item.id), ['one', 'two']);
  const bad = [board([], { map: 'nowhere' }), board([agent('a', 'me'), agent('b', 'me')]), board([token('a', 'spike'), token('b', 'spike')]), board([agent('a', 'me'), agent('a', 'foe')]), board([agent('a', 'me', 10001)]), board([agent('a', 'me', 5, 5, 'nobody')]),
    board([token('a', 'utility', { what: 'omen.1', side: 'team', turn: 360 })]), board([token('a', 'utility', { what: 'omen.1', side: 'team', size: 50 })]), board([token('a', 'utility', { what: 'cypher.0', side: 'team', size: 9999 })]), board([token('a', 'utility', { what: 'harbor.1', side: 'team', path: [[0, 0]] })]), board([token('a', 'utility', { what: 'harbor.1', side: 'team', path: [[0, 0], [1.5, 2]] })]), board(Array.from({ length: 6 }, (_, i) => agent('f' + i, 'foe')))];
  bad.forEach((value, i) => assert.throws(() => core.validateBoard(value), 'case ' + i));
});
test('totals put the most frequent mistake first, across every review', () => {
  const made = types => ({ mistakes: types.map(type => ({ type })) }), all = core.totals([made(['Dry peek', 'No info']), made(['Dry peek']), made([])]);
  assert.deepEqual(all.counts[0], ['Dry peek', 2]); assert.equal(all.reviews, 2); assert.equal(all.mistakes, 3);
});
test('a tag knows its round, and its map when there is more than one', () => {
  const rounds = [{ round: 1, map: 1, start: 10, end: 90 }, { round: 2, map: 1, start: 100, end: 190 }, { round: 1, map: 2, start: 600, end: 690 }];
  assert.equal(core.roundAt(rounds, 5), null); assert.equal(core.roundAt(rounds, 150), rounds[1]); assert.equal(core.roundAt(rounds, 400), null);
  assert.equal(core.roundName(rounds, rounds[2]), 'Map 2, round 1'); assert.equal(core.roundName(rounds.slice(0, 2), rounds[1]), 'Round 2');
});
test('a board turns into a round, and says who had to move', () => {
  const full = board([agent('a', 'me', 4000, 5200), agent('b', 'foe', 4600, 4100), token('s', 'spike', { x: 4700, y: 4300 })]);
  assert.ok(missing(board([agent('a', 'me')])).length); assert.equal(convert(board([agent('a', 'me')])), null);
  const made = convert(full, { span: 142.9, side: 'attack', id: 'x', name: 'Test' }); assert.ok(made.round.me && made.round.foes.length === 1); assert.ok(Array.isArray(made.moved)); assert.ok(core.MAPS.some(map => map.own && map.name === made.mapName));
});
test('the minimap is laid onto the right map, at any turn', () => {
  // Two made up floors. A minimap is one of them, turned around its middle.
  const G = minimap.GRID, S = 400, ZOOM = 1.158, floors = { one: (x, y) => (x > 20 && x < 100 && y > 24 && y < 44) || (x > 20 && x < 42 && y > 24 && y < 108) || (x > 60 && x < 104 && y > 84 && y < 104), two: (x, y) => (x > 50 && x < 78 && y > 16 && y < 112) || (x > 16 && x < 112 && y > 52 && y < 70) || (x > 90 && x < 112 && y > 52 && y < 100) };
  const plans = Object.entries(floors).map(([id, inside]) => { const data = new Uint8Array(G * G * 4); for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) if (inside(x, y)) data[(y * G + x) * 4 + 3] = 255; return minimap.planOf(id, data); });
  for (const [id, inside] of Object.entries(floors)) for (const turn of [0, 1.1, 2.9, 4.6]) {
    const data = new Uint8Array(S * S * 4), to = (x, y) => { const dx = (x + .5) / S * G - G / 2, dy = (y + .5) / S * G - G / 2, c = Math.cos(turn) * ZOOM, s = Math.sin(turn) * ZOOM; return [G / 2 - .5 + dx * c - dy * s, G / 2 - .5 + dx * s + dy * c]; };
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const grey = inside(...to(x, y)) ? 117 : 20; data.set([grey, grey, grey, 255], (y * S + x) * 4); }
    const found = minimap.locate(data, S, plans); assert.equal(found?.id, id); const [x, y] = to(260, 150), spot = found.place({ x: 260.5 / S * 10000, y: 150.5 / S * 10000 });
    assert.ok(Math.hypot(spot.x / 10000 * G - .5 - x, spot.y / 10000 * G - .5 - y) < 1.2, id + ' ' + turn);
  }
  assert.equal(minimap.locate(new Uint8Array(S * S * 4), S, plans), null);
});
test('the portraits at the top of the screen name who is alive, mirrored on the enemy side', () => {
  const { HEAD, SLOT } = minimap, paint = seed => { const data = new Uint8Array(HEAD * HEAD * 4); for (let y = 0; y < HEAD; y++) for (let x = 0; x < HEAD; x++) data.set([(x * seed * 7 + y * 3) % 256, (y * seed * 11) % 256, ((x + y) * seed * 5) % 256, Math.hypot(x - 9.5, y - 9.5) < 9 ? 255 : 0], (y * HEAD + x) * 4); return data; };
  const pictures = { one: paint(1), two: paint(2), three: paint(3) }, heads = Object.entries(pictures).map(([id, data]) => minimap.headOf(id, data));
  const slot = (data, flip) => { const out = new Uint8Array(SLOT * SLOT * 4).fill(90); for (let y = 0; data && y < HEAD; y++) for (let x = 0; x < HEAD; x++) { const from = (y * HEAD + x) * 4; if (data[from + 3]) out.set(data.slice(from, from + 4), ((y + 4) * SLOT + (flip ? HEAD - 1 - x : x) + 4) * 4); } return out; };
  for (const [id, data] of Object.entries(pictures)) { assert.equal(minimap.alive(slot(data, false), heads, false), id); assert.equal(minimap.alive(slot(data, true), heads, true), id); }
  assert.equal(minimap.alive(slot(null), heads, false), ''); assert.equal(minimap.slots({ wide: 1, shape: 16 / 9 }).length, 10);
});
test('walls that bend never get longer than in the game', () => {
  assert.deepEqual(Object.values(core.KITS).flat().filter(ability => ability.bends).map(ability => ability.name).sort(), ['Blaze', 'High Tide']);
  const long = points => fx.walk(points).at(-1)[2], start = [[0, 0], [700, 0], [1400, 0], [2100, 0]];
  for (const [index, x, y] of [[1, 700, 500], [2, 1200, -900], [1, 4000, 4000], [3, 9000, 9000], [3, 0, 1500], [2, -3000, 10]]) { const next = fx.bend(start, index, x, y, 2100); assert.equal(next.length, 13); assert.ok(Math.hypot(...next[0]) < 1); assert.ok(long(next) <= 2101, index + ' ' + long(next)); }
  const bent = fx.bend(start, 1, 700, 500, 2100); assert.ok(Math.hypot(bent[4][0] - 700, bent[4][1] - 500) < 1, 'the handle stays under the pointer');
  // Dragged slowly, no step may jump or leave a sharp corner.
  for (const index of [1, 2, 3]) {
    let last = null; for (let step = 0; step <= 60; step++) {
      const next = fx.bend(bent, index, 600 + step * 12, 300 + step * 14, 2100); if (last) next.forEach((point, i) => assert.ok(Math.hypot(point[0] - last[i][0], point[1] - last[i][1]) < 90, 'jump at step ' + step + ' of handle ' + index)); last = next;
      const turns = next.slice(1, -1).map((point, i) => { const one = Math.atan2(point[1] - next[i][1], point[0] - next[i][0]), two = Math.atan2(next[i + 2][1] - point[1], next[i + 2][0] - point[0]); return Math.abs(Math.atan2(Math.sin(two - one), Math.cos(two - one))); }); assert.ok(Math.max(...turns) < 1.2, 'corner of ' + Math.max(...turns).toFixed(2) + ' at step ' + step + ' of handle ' + index);
    }
  }
  assert.equal(fx.knotsOf(Array.from({ length: 9 }, (_, i) => [i * 100, i % 2 * 30])).length, 4);
});

const reading = (tokens, more = {}) => ({ map: 'summit', eyes: 'harbor', alive: { team: ['harbor', 'fade'], foe: ['omen'] }, hidden: [], tokens: tokens.map(([what, x, y, sure = 1, side = 'team']) => ({ kind: 'agent', ring: .5, what, side, x, y, sure })), ...more });

test('frames around a moment outvote one bad reading', () => {
  const good = [['harbor', 5000, 5000, 1, 'me'], ['fade', 3000, 3000]], bad = [['harbor', 5010, 5000, 1, 'me'], ['fade', 8000, 8000, .4]];
  const found = minimap.blend([{ off: 0, found: reading(bad) }, { off: -.12, found: reading(good) }, { off: .12, found: reading(good) }]);
  const fade = found.tokens.find(token => token.what === 'fade'); assert.deepEqual([fade.x, fade.y], [3000, 3000]);
  assert.deepEqual(found.hidden, []); assert.equal(found.tokens.find(token => token.what === 'harbor').side, 'me');
  assert.ok(found.tokens.every(token => !('sure' in token) && !('ring' in token)), 'how sure a spot is stays inside the reader');
});

test('a covered teammate goes between where they were just before and after', () => {
  const at = (x, hidden) => reading([['harbor', 5000, 5000, 1, 'me'], ['fade', x, 4000, hidden ? .12 : 1]], { hidden: hidden ? ['fade'] : [] });
  const found = minimap.blend([{ off: 0, found: at(9000, true) }, { off: -.6, found: at(4000) }, { off: .6, found: at(5000) }]);
  assert.equal(found.tokens.find(token => token.what === 'fade').x, 4500); assert.deepEqual(found.hidden, []);
});

test('an enemy seen in one frame only does not appear', () => {
  const foe = ['', 2000, 2000, 1, 'foe'], us = [['harbor', 5000, 5000, 1, 'me'], ['fade', 3000, 3000]];
  const once = minimap.blend([{ off: 0, found: reading([...us, foe]) }, { off: -.12, found: reading(us) }, { off: .12, found: reading(us) }]);
  const twice = minimap.blend([{ off: 0, found: reading([...us, foe]) }, { off: -.12, found: reading([...us, foe]) }, { off: .12, found: reading(us) }]);
  assert.equal(once.tokens.filter(token => token.side === 'foe').length, 0); assert.equal(twice.tokens.filter(token => token.side === 'foe').length, 1);
});
test('a strategy keeps its name, and a name is checked', () => {
  const core = require('../js/vod-core.js'), source = { type: 'file', name: 'match.mp4', size: 5, lastModified: 5 }, make = extra => ({ version: 1, key: core.key(source), source, updated: new Date().toISOString(), nextRound: 1, rounds: [], mistakes: [], detectedRounds: [], drawings: [], boards: [{ id: 'b1', time: 65, board: { map: 'haven', tokens: [{ id: 't1', kind: 'agent', what: 'omen', side: 'me', x: 10, y: 10 }], happened: [] }, ...extra }] });
  assert.equal(core.validateReview(make({ name: 'A split' })).boards[0].name, 'A split'); assert.equal(core.validateReview(make({})).boards[0].name, undefined); assert.equal(core.strategyName(make({}).boards[0]), 'Strategy on Haven');
  assert.match(core.reviewText(make({ name: 'A split' })), /My strategies\n0?1:05 A split/); for (const name of ['', '  ', 'x'.repeat(61), 5]) assert.throws(() => core.validateReview(make({ name })));
});
// A made up minimap: grey floor, and whatever is painted on it.
const floor = paint => { const S = minimap.SIZE, data = new Uint8Array(S * S * 4); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) data.set([...(paint(x, y) || [122, 122, 122]), 255], (y * S + x) * 4); return data; };
test('a ring the other side put down is found whole, and a piece of one is not a ring', () => {
  const ring = part => floor((x, y) => { const far = Math.hypot(x - 210, y - 190); return Math.abs(far - 72) < 1.6 && Math.atan2(y - 190, x - 210) < part ? [236, 212, 40] : null; });
  const found = minimap.halos(ring(4), [78]); assert.equal(found.length, 1); assert.ok(Math.hypot(found[0].x - 210, found[0].y - 190) < 3 && Math.abs(found[0].r - 72) < 3); assert.equal(minimap.halos(ring(0), [78]).length, 0); assert.equal(minimap.halos(floor(() => null), [78]).length, 0);
});
test('a smoke with a red cross on it is still a smoke, and a dark room is not', () => {
  const smoke = cross => floor((x, y) => { const dx = x - 200, dy = y - 200; if (cross && Math.abs(Math.abs(dx + 5) - Math.abs(dy - 4)) < 2.6 && Math.abs(dx + 5) < 8) return [225, 45, 60]; return Math.hypot(dx, dy) < 12 ? [48, 50, 52] : null; });
  for (const cross of [false, true]) { const found = minimap.read(smoke(cross), true).smokes; assert.equal(found.length, 1, String(cross)); assert.ok(Math.hypot(found[0].x - 200, found[0].y - 200) < 5); }
  assert.equal(minimap.read(floor((x, y) => Math.max(Math.abs(x - 200), Math.abs(y - 200)) < 12 ? [48, 50, 52] : Math.max(Math.abs(x - 200), Math.abs(y - 200)) < 14 ? [250, 250, 250] : null), true).smokes.length, 0);
});
test('where a teammate died next to a wall is not a part of that wall', () => {
  const X = (x, y, cx, cy) => Math.abs(Math.abs(x - cx) - Math.abs(y - cy)) < 1.6 && Math.abs(x - cx) < 5 && Math.abs(y - cy) < 5, map = { place: spot => spot, onFloor: () => true };
  const { walls } = minimap.strips(floor((x, y) => X(x, y, 196, 208) || X(x, y, 196, 220) ? [30, 130, 240] : x > 120 && x < 196 && Math.abs(y - 200) < 2.6 ? [116, 128, 246] : null), map, [], false, true);
  assert.equal(walls.length, 1); assert.ok(walls[0].line.every(([, y]) => y < 205), JSON.stringify(walls[0].line));
});
test('a pale wall is still read when Harbor is there, and my own team\'s wide ring is found', () => {
  const map = { place: spot => spot, onFloor: () => true }, pale = floor((x, y) => x > 120 && x < 230 && Math.abs(y - 200) < 2.6 ? [118, 124, 166] : null);
  assert.equal(minimap.strips(pale, map, [], false, true).walls.length, 1); assert.equal(minimap.strips(pale, map, [], false, false).walls.length, 0);
  const ring = minimap.halos(floor((x, y) => Math.abs(Math.hypot(x - 210, y - 210) - 72) < 1.6 ? [82, 144, 128] : null), [83], true); assert.equal(ring.length, 1); assert.equal(ring[0].foe, false); assert.ok(Math.hypot(ring[0].x - 210, ring[0].y - 210) < 3);
});
test('a turning door on Lotus is a door, not somebody\'s utility', () => {
  const map = id => ({ id, unplace: spot => spot }), x = 8437 / 25, y = 5235 / 25, disc = glyph => floor((u, v) => { const far = Math.hypot(u - x, v - y); return far > 11.4 ? null : glyph && Math.abs(u - x) < 5 && Math.abs(v - y) < 5 && (Math.abs(u - x) > 3 || v - y > 3) ? [255, 255, 255] : [0, 0, 0]; });
  assert.deepEqual(minimap.doors(disc(true), map('lotus')), [{ kind: 'utility', what: 'door', side: 'team', x: 8437, y: 5235 }]);
  assert.equal(minimap.doors(disc(false), map('lotus')).length, 0); assert.equal(minimap.doors(disc(true), map('haven')).length, 0); assert.equal(minimap.doors(floor(() => null), map('lotus')).length, 0);
  const core = require('../js/vod-core.js'); assert.equal(core.validateBoard({ map: 'lotus', tokens: [{ id: 'd', kind: 'utility', what: 'door', side: 'team', x: 8437, y: 5235 }], happened: [] }).tokens[0].what, 'door');
});
