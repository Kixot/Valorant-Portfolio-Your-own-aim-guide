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
  const cast = live.at(story, story.tools[0].from + .2).casts[0]; assert.equal(cast.id, 'harbor'); assert.equal(cast.x, 3000);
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
