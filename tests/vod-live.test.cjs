const test = require('node:test'), assert = require('node:assert/strict'), live = require('../js/vod-live.js');
// Readings of a made-up match: everyone is given as a function of time.
const read = (count, make) => Array.from({ length: count }, (_, i) => { const t = i * .2, scene = make(t, i); return { t, found: { map: 'ascent', alive: { team: scene.team || ['clove', 'omen'], foe: scene.foe || [] }, hidden: [], others: [], tokens: scene.tokens || [], eyes: scene.eyes || 'clove', charges: scene.charges || [1, 1, 1, 0], flashed: !!scene.blind, looks: scene.looks || {}, people: i % 2 === 1 } }; });
const agent = (what, x, y, side = 'team') => ({ kind: 'agent', what, side, x, y, sure: .9, ring: .5 }), tool = (what, x, y, side = 'team') => ({ kind: 'utility', what, side, x, y });
const person = (state, id) => state.people.find(item => item.id === id);

test('someone walking is followed evenly, and one false sighting across the map is left out', () => {
  const story = live.weave(read(40, (t, i) => ({ tokens: [agent('clove', i === 20 ? 9000 : 2000 + t * 200, 5000), agent('omen', 7000, 2000)] })));
  for (const t of [1.1, 3.9, 4, 4.1, 6.3]) assert.ok(Math.abs(person(live.at(story, t), 'clove').x - (2000 + t * 200)) < 25, 'at ' + t);
});
test('two people never end up on one icon', () => {
  const story = live.weave(read(30, () => ({ tokens: [agent('clove', 4000, 4000), { ...agent('omen', 4010, 4000), sure: .4 }] })).map(item => ({ ...item, found: { ...item.found, others: [{ id: 'omen', x: 6000, y: 6000, score: .8, ring: .5 }] } })));
  const state = live.at(story, 3); assert.ok(Math.hypot(person(state, 'clove').x - person(state, 'omen').x, person(state, 'clove').y - person(state, 'omen').y) > 1500);
});
test('a death shows for a moment, and the next round brings them back', () => {
  const story = live.weave(read(80, t => ({ team: t > 5 && t < 10 ? ['clove'] : ['clove', 'omen'], tokens: [agent('clove', 3000, 3000), ...(t > 5 && t < 10 ? [] : [agent('omen', t < 6 ? 5000 : 8000, 5000)])] })));
  assert.equal(!!person(live.at(story, 4), 'omen').dead, false); assert.equal(person(live.at(story, 6), 'omen').dead, true); assert.equal(person(live.at(story, 9), 'omen'), undefined); const back = person(live.at(story, 12), 'omen'); assert.equal(!!back.dead, false); assert.equal(back.x, 8000);
});
test('a wall appears when it goes up, exactly as drawn, and leaves when it comes down', () => {
  const path = [[0, 0], [800, 200], [1600, 900]], story = live.weave(read(60, t => ({ team: ['harbor', 'omen'], eyes: 'omen', tokens: [agent('harbor', 3000, 3000), agent('omen', 7000, 7000), ...(t > 4 && t < 8 ? [{ ...tool('harbor.1', 3200, 3000), path }] : [])] })));
  assert.equal(live.at(story, 3).tools.length, 0); assert.deepEqual(live.at(story, 6).tools[0].path, path); assert.equal(live.at(story, 9).tools.length, 0);
  const cast = live.at(story, story.tools[0].from + .2).casts[0]; assert.equal(cast.id, 'harbor'); assert.ok(Math.abs(cast.x - 3000) < 1);
});
test('a charge used by whoever is on screen is their cast, a blinking bar is not', () => {
  const story = live.weave(read(60, (t, i) => ({ charges: [1, t < 6 ? 1 : .5, i === 12 ? 0 : 1, 0], tokens: [agent('clove', 3000, 3000), agent('omen', 7000, 7000)] })));
  assert.deepEqual(story.casts.map(cast => cast.what), ['clove.1']); assert.ok(Math.abs(story.casts[0].t - 6) < .4);
});
test('a flash blinds the opponent in front of it, not the one behind or behind a wall', () => {
  const story = live.weave(read(60, t => ({ team: ['phoenix'], foe: ['jett', 'sova'], eyes: 'phoenix', looks: { phoenix: 0 }, charges: [1, t < 6 ? 1 : 0, 1, 0], tokens: [agent('phoenix', 5000, 5000), agent('jett', 6000, 5000, 'foe'), agent('sova', 4000, 5000, 'foe')] })).map(item => { item.found.charges = item.t < 6 ? [1, 1, 1, 1] : [1, 1, 0, 1]; return item; }));
  const flash = [0, 1, 2, 3].find(slot => require('../js/vod-core.js').abilityOf('phoenix.' + slot)?.icon === 'flash'); for (const cast of story.casts) { cast.slot = flash; cast.what = 'phoenix.' + flash; }
  const time = story.casts[0].t + .6; assert.equal(person(live.at(story, time), 'jett').flashed, true); assert.equal(person(live.at(story, time), 'sova').flashed, undefined); assert.equal(person(live.at(story, time, () => false), 'jett').flashed, undefined); assert.equal(person(live.at(story, time + 3), 'jett').flashed, undefined);
});
test('a white screen marks whoever is on screen as flashed', () => {
  const story = live.weave(read(40, t => ({ blind: t > 3 && t < 4, tokens: [agent('clove', 3000, 3000), agent('omen', 7000, 7000)] }))); assert.equal(person(live.at(story, 3.5), 'clove').flashed, true); assert.equal(person(live.at(story, 5), 'clove').flashed, undefined);
});
test('a smoke belongs to whoever has one that size and that short, not always to the main smoker', () => {
  const smoke = (from, to, reach) => live.weave(read(100, t => ({ team: ['clove', 'jett'], tokens: [agent('clove', 3000, 3000), agent('jett', 7000, 7000), ...(t > from && t < to ? [{ ...tool('clove.2', 5000, 5000), cloud: true, reach }] : [])] }))).tools.map(item => item.what);
  assert.deepEqual(smoke(4, 6.6, 3.55), ['jett.0']); assert.deepEqual(smoke(4, 16, 4.3), ['clove.2']);
});
test('a smoke that starts long after its owner died was thrown by someone else', () => {
  const story = live.weave(read(100, t => ({ team: t < 5 ? ['omen', 'neon'] : ['neon'], foe: ['omen'], tokens: [...(t < 5 ? [agent('omen', 3000, 3000)] : []), agent('neon', 7000, 7000), ...(t > 11 ? [{ ...tool('omen.2', 5000, 5000), cloud: true, reach: 4.4 }] : [])] })));
  assert.equal(story.tools.length, 1); assert.equal(story.tools[0].side, 'foe');
});
test('nobody runs across the map and back within a second', () => {
  const story = live.weave(read(60, t => ({ team: ['fade', 'omen'], tokens: [agent('fade', t > 6 && t < 6.7 ? 3900 : 3000, 3000), agent('omen', 7000, 7000)] })));
  for (let t = 5; t < 8; t += .1) assert.ok(Math.abs(person(live.at(story, t), 'fade').x - 3000) < 120, 'at ' + t.toFixed(1));
});
test('set utility stays put and keeps its shape however roughly it is read', () => {
  const story = live.weave(read(80, (t, i) => ({ team: ['neon', 'omen'], tokens: [agent('omen', 7000, 7000), agent('neon', 3000, 3000), { ...tool('neon.0', 3000 + i % 3 * 20, 4000 - i % 2 * 25), path: [[0, 0], [1500 + i % 5 * 60, i % 2 * 30]], tone: 204, wide: 1.9 }] }))), seen = new Set();
  for (let t = 1; t < 14; t += .3) { const [item] = live.at(story, t).tools; seen.add(JSON.stringify([item.x, item.y, item.path])); } assert.equal(seen.size, 1);
});
test('a paused moment becomes a board that can be saved', () => {
  const core = require('../js/vod-core.js'), story = live.weave(read(60, () => ({ team: ['harbor', 'omen'], foe: ['jett'], eyes: 'omen', tokens: [agent('harbor', 3000.4, 3000), agent('omen', 7000, 7000), agent('jett', 5000, 5000, 'foe'), { ...tool('harbor.1', 3200, 3000), path: [[0, 0], [800.5, 200], [1600, 900]] }, { kind: 'spike', x: 7050, y: 7100 }] }))), tokens = live.tokens(live.at(story, 6)).map((token, i) => ({ id: 't' + i, ...token }));
  assert.deepEqual(tokens.map(token => token.kind + ' ' + (token.what || '') + ' ' + (token.side || '')), ['agent omen me', 'agent harbor team', 'agent jett foe', 'utility harbor.1 team', 'spike  ']); assert.doesNotThrow(() => core.validateBoard({ map: story.map, tokens, happened: [] }));
});
test('the solid blue wall is Neon\'s, the thinner purple one is Harbor\'s, whatever one reading called them', () => {
  const line = (what, y, tone, wide) => ({ ...tool(what, 3000, y), path: [[0, 0], [1500, 0]], tone, wide });
  const story = live.weave(read(60, () => ({ team: ['neon', 'harbor'], eyes: 'neon', tokens: [agent('neon', 2900, 3000), agent('harbor', 7000, 7000), line('harbor.1', 3000, 204, 1.9), line('neon.0', 6000, 235, 1.3)] }))), tools = live.at(story, 5).tools;
  assert.equal(tools.find(item => item.y < 4000).what, 'neon.0'); assert.equal(tools.find(item => item.y > 4000).what, 'harbor.1');
});
test('a bent wall seen in pieces is one wall, and all of it goes at once', () => {
  const part = (x, y, dx, dy) => ({ ...tool('harbor.1', x, y), path: [[0, 0], [dx / 2, dy / 2], [dx, dy]], tone: 236, wide: 1.3 });
  const story = live.weave(read(80, (t, i) => ({ team: ['harbor', 'omen'], eyes: 'omen', tokens: [agent('omen', 7000, 7000), agent('harbor', 1500, 3000), ...(t > 2 && t < 6 ? [part(2000, 3000, 1500, 0)] : []), ...(t > 2 && t < 11 ? [part(3700, 3100, 900, 900)] : [])] }))), walls = story.tools.filter(item => item.what === 'harbor.1');
  assert.equal(walls.length, 1); const [{ way: [wall] }] = walls, xs = wall.path.map(([x]) => wall.x + x); assert.ok(Math.min(...xs) < 2150 && Math.max(...xs) > 4400); assert.equal(live.at(story, 9).tools.length, 1); assert.equal(live.at(story, 13).tools.length, 0);
});
test('a smoke that someone stands in stays up', () => {
  const story = live.weave(read(100, t => ({ team: ['clove', 'omen'], tokens: [agent('clove', 7000, 7000), agent('omen', 3000, 3000), ...((t > 2 && t < 5) || (t > 12 && t < 15.5) ? [{ ...tool('clove.2', 3000, 3000), cloud: true, reach: 4.2 }] : [])] })));
  assert.equal(story.tools.length, 1); for (const t of [3, 8, 11, 14]) assert.equal(live.at(story, t).tools.length, 1, 'at ' + t);
});
test('an icon that should travel but never moves is left out', () => {
  const story = live.weave(read(60, () => ({ team: ['harbor', 'omen'], eyes: 'omen', tokens: [agent('omen', 7000, 7000), agent('harbor', 3000, 3000), tool('harbor.1', 2000, 5000)] }))); assert.equal(story.tools.length, 0);
});
test('the spike is planting for 4 seconds, planted on one spot, and defusing before it ends early', () => {
  const make = (end, killed) => live.weave(read(320, t => ({ foe: killed && t >= end ? [] : ['jett'], tokens: [agent('clove', t < 10 ? 2000 + t * 100 : 3000, 3000), agent('omen', 7000, 7000), ...(t < end ? [{ kind: 'spike', x: (t < 10 ? 2000 + t * 100 : 3000) + 90, y: 3000 + Math.round(Math.sin(t) * 60) }] : [])] })).map(item => { if (item.t >= 10 && item.t < end && Math.floor(item.t) % 4 !== 3) item.found.planted = true; return item; })), state = (story, t) => live.at(story, t).spike?.state;
  const story = make(34); assert.equal(state(story, 4), undefined); assert.equal(state(story, 8), 'planting'); assert.equal(state(story, 15), 'planted'); assert.equal(state(story, 32), 'defusing'); const spots = new Set(); for (let t = 11; t < 33; t += .7) { const { x, y } = live.at(story, t).spike; spots.add(x + ',' + y); } assert.equal(spots.size, 1);
  assert.equal(state(make(55), 52), 'planted'); assert.equal(state(make(34, true), 32), 'planted'); // it blew up, and nobody was left to defuse it
  const core = require('../js/vod-core.js'), tokens = live.tokens(live.at(story, 32)).map((token, i) => ({ id: 't' + i, ...token })); assert.equal(core.validateBoard({ map: story.map, tokens, happened: [] }).tokens.at(-1).state, 'defusing'); assert.throws(() => core.validateBoard({ map: story.map, tokens: [{ id: 'a', kind: 'spike', x: 1, y: 1, state: 'gone' }], happened: [] }));
});
test('someone covered up is not moved onto a teammate who looks like them across the map', () => {
  const story = live.weave(read(80, t => ({ tokens: [t > 3 && t < 12 ? { ...agent('clove', 7020, 7000), sure: .5 } : agent('clove', 2000, 2000), agent('omen', 7000, 7000)].map(item => item.what === 'omen' ? { ...item, sure: 1 } : item) })));
  for (const t of [2, 4, 8, 11, 14]) assert.ok(Math.hypot(person(live.at(story, t), 'clove').x - 2000, person(live.at(story, t), 'clove').y - 2000) < 300, 'at ' + t);
});
// The spike on the ground at a spot, or carried by someone.
const spike = (x, y, by) => ({ kind: 'spike', x, y, ...(by ? { by } : {}) }), duo = [agent('clove', 3000, 3000), agent('omen', 7000, 7000)];
test('a piece of scenery taken for the spike now and then never shows as one', () => {
  const story = live.weave(read(100, (t, i) => ({ tokens: [...duo, ...(i === 20 ? [spike(5200, 1900)] : i === 45 ? [spike(1900, 6300)] : i === 70 ? [spike(8100, 4400)] : [])] })));
  for (let t = 0; t < 20; t += .4) assert.equal(live.at(story, t).spike, null, 'at ' + t);
});
test('a dropped spike shows after two clear sightings, and is let go of soon if it is not seen again', () => {
  const story = live.weave(read(150, t => ({ tokens: [...duo, ...(t > 5.9 && t < 6.7 ? [spike(5000, 5000)] : [])] })));
  const seen = live.at(story, 6.3).spike; assert.ok(seen && Math.hypot(seen.x - 5000, seen.y - 5000) < 60); assert.equal(live.at(story, 28).spike, null);
});
test('the spike stays with its carrier through a false sighting far away', () => {
  const story = live.weave(read(100, (t, i) => ({ tokens: [agent('clove', 2000 + t * 100, 3000), agent('omen', 7000, 7000), i === 50 ? spike(8800, 1500) : spike(2000 + t * 100 - 130, 3130, 'clove')] })));
  for (const t of [4, 9.8, 10, 10.2, 16]) assert.ok(Math.hypot(live.at(story, t).spike.x - (2000 + t * 100), live.at(story, t).spike.y - 3000) < 400, 'at ' + t);
});
test('an orange wall behind the clock is not a plant', () => {
  const story = live.weave(read(150, (t, i) => ({ tokens: [...duo, spike(2870, 3130, 'clove')] })).map((item, i) => { item.found.planted = [25, 32, 35, 48].includes(i); return item; }));
  assert.equal(story.plants.length, 0); assert.equal(live.at(story, 7).spike.state, undefined);
});
const cloud = (what, x, y) => ({ ...tool(what, x, y), cloud: true }), blue = { tone: 232, wide: 1.4 };
test('a smoke is there from the moment it lands, even if nobody can see it on the minimap yet', () => {
  const story = live.weave(read(100, t => ({ team: ['clove', 'omen'], tokens: [...duo, ...(t > 3.9 && t < 5.3 ? [tool('omen.orb', 5000 + (t < 4.5 ? 300 : 0), 5000)] : []), ...(t > 12 && t < 19 ? [cloud('omen.2', 5000, 5000)] : [])] }))), smokes = story.tools.filter(item => !item.fly);
  assert.equal(smokes.length, 1); assert.equal(smokes[0].what, 'omen.2'); assert.ok(smokes[0].from > 4.8 && smokes[0].from < 6, String(smokes[0].from)); assert.ok(smokes[0].to > 18.5);
});
test('the next smoke on the same spot is its own, and belongs to whoever threw it', () => {
  const story = live.weave(read(200, t => ({ team: ['harbor', 'omen'], eyes: 'harbor', tokens: [agent('harbor', 3000, 3000), agent('omen', 7000, 7000), ...((t > 2 && t < 17) || (t > 21 && t < 38) ? [cloud('omen.2', 5000, 5000)] : t > 20 && t < 20.7 ? [tool('harbor.2', 5000, 5000)] : [])] }))), smokes = story.tools.filter(item => !item.fly);
  assert.deepEqual(smokes.map(item => item.what), ['omen.2', 'harbor.2']); assert.ok(smokes[0].to < 17.5 && smokes[1].from > 19.5);
});
test('a wall that cannot be read for a few seconds is still the same wall', () => {
  const story = live.weave(read(150, t => ({ team: ['harbor', 'omen'], eyes: 'omen', tokens: [agent('omen', 7000, 7000), agent('harbor', 2800, 3000), ...((t > 3 && t < 14) || (t > 20 && t < 21.7) ? [{ ...tool('harbor.1', 3000, 3000), path: [[0, 0], [1000, 0], [2000, 300]], ...blue }] : [])] }))), walls = story.tools.filter(item => item.what === 'harbor.1');
  assert.equal(walls.length, 1); assert.ok(walls[0].from < 3.4 && walls[0].to > 21.3);
});
test('the end of a wall that a smoke covers is drawn up to whoever put the wall there', () => {
  const make = smoke => live.weave(read(80, t => ({ team: ['harbor', 'omen'], eyes: 'omen', tokens: [agent('omen', 7000, 7000), agent('harbor', 2000, 3000), ...(t > 4 && t < 14 ? [{ ...tool('harbor.1', 2800, 3000), path: [[0, 0], [1000, 0], [2000, 0]], ...blue }, ...(smoke ? [cloud('omen.2', 2600, 3000)] : [])] : [])] }))).tools.find(item => item.what === 'harbor.1').way[0].x;
  assert.ok(make(true) < 2250, String(make(true))); assert.ok(Math.abs(make(false) - 2800) < 60, String(make(false)));
});
test('a ring seen whole for an instant shows, an icon taken for one does not', () => {
  const make = whole => live.weave(read(60, t => ({ team: ['clove', 'sova'], tokens: [...duo.slice(0, 1), agent('sova', 7000, 7000), ...(t > 5.9 && t < 6.5 ? [{ ...tool('sova.2', 5000, 5000), ...(whole ? { whole } : {}) }] : [])] }))).tools.length;
  assert.equal(make(true), 1); assert.equal(make(false), 0);
});
test('a smoke that was seen landing is on the board for its full time, even if it is never seen again', () => {
  const make = (still, glimpse) => live.weave(read(150, t => ({ team: ['clove', 'omen'], tokens: [...duo, ...(t > 3.9 && t < 5.7 ? [tool('omen.orb', 5000 + (still && t > 4.7 ? 0 : (5.7 - t) * 500), 5000)] : []), ...(glimpse && t > 15.9 && t < 16.1 ? [tool('omen.2', 5000, 5000)] : [])] }))).tools.filter(item => !item.fly);
  const [smoke] = make(true); assert.equal(smoke.what, 'omen.2'); assert.ok(smoke.to - smoke.from > 14.5 && smoke.to - smoke.from < 16); assert.equal(make(false).length, 0);
  const [hidden] = make(true, true); assert.equal(hidden.what, 'omen.2'); assert.ok(hidden.from < 6 && hidden.to > 15.9);
});
test('two smokes put down at the same moment are two things, and keep their names as more is read', () => {
  const all = read(80, t => ({ team: ['clove', 'omen'], tokens: [...duo, ...(t > 3.9 && t < 12 ? [tool('clove.2', 2000, 3000), tool('clove.2', 5000, 6000)] : [])] })), named = story => Object.fromEntries(story.tools.map(item => [Math.round(item.way[0].x / 1000), item.key]));
  const early = live.weave(all.slice(0, 40)), later = live.weave(all, early), keys = named(early); assert.equal(early.tools.length, 2); assert.notEqual(keys[2], keys[5]); assert.deepEqual(named(later), keys);
});
