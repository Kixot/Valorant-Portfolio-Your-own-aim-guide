const { test } = require('node:test');
const assert = require('node:assert/strict');
const core = require('../js/scen-core.js');
const rules = require('../js/scen-game.js');
const check = require('../js/scen-check.js');
const { agents, guns } = require('../js/scen-agents.js');
test('every map connects both spawns to both sites, with at least two ways into each site', () => {
  for (const map of core.maps) {
    const place = core.world(map.id), middle = name => { const list = place.spots(name); return list[Math.floor(list.length / 2)]; };
    for (const [name, x, z, w, d] of map.rooms) { assert.ok(x >= 0 && z >= 0 && x + w <= map.w && z + d <= map.d, map.id + ' ' + name); assert.ok(core.route(place, middle(map.attack), middle(name)), map.id + ': cannot reach ' + name); }
    for (const [x, z, w, d] of map.crates) for (let j = z; j < z + d; j++) for (let i = x; i < x + w; i++) assert.ok(place.roomAt(i + .5, j + .5), map.id + ': crate outside a room at ' + i + ',' + j);
    for (const site of Object.values(map.sites)) {
      const [, x, z, w, d] = map.rooms.find(room => room[0] === site);
      const doors = map.rooms.filter(([name, rx, rz, rw, rd]) => name !== site && rx <= x + w && x <= rx + rw && rz <= z + d && z <= rz + rd && Math.min(rx + rw, x + w) - Math.max(rx, x) + Math.min(rz + rd, z + d) - Math.max(rz, z) >= 3);
      assert.ok(doors.length >= 2, map.id + ': ' + site + ' has ' + doors.length + ' way in');
    }
  }
});
test('walls block sight, open floor does not, and low crates can be seen over', () => {
  const place = core.world('stepwell');
  assert.equal(core.sees(place, { x: 8, z: 48 }, { x: 60, z: 20 }), false);
  assert.equal(core.sees(place, { x: 8, z: 28 }, { x: 8, z: 44 }), true);
  assert.equal(core.sees(place, { x: 32.5, z: 28 }, { x: 39.5, z: 28 }), true);
  assert.equal(core.sees(place, { x: 32.5, z: 28 }, { x: 39.5, z: 28 }, .8, .8), false);
});
test('every choice on the setup screen gives a round that passes the fairness review', () => {
  let seed = 1;
  for (const map of core.maps) for (const side of ['attack', 'defend']) for (const planted of [true, false]) for (const enemies of [1, 2, 3, 4, 5]) for (const pace of ['tight', 'normal', 'plenty']) {
    const label = [map.id, side, planted ? 'planted' : 'not planted', '1v' + enemies, pace].join(' '), round = core.generate({ map: map.id, side, planted, enemies, pace }, seed++);
    assert.ok(round, 'no fair round for ' + label); assert.equal(round.enemies.length, enemies, label); assert.deepEqual(core.review(round).reasons, [], label);
  }
});
test('the same seed always gives the same round', () => assert.deepEqual(core.generate({}, 77), core.generate({}, 77)));
test('a round is only handed out after the stand-in player has won it', () => {
  core.maps.forEach((map, i) => { const options = { map: map.id, side: i % 2 ? 'attack' : 'defend', planted: i < 2, enemies: i + 1, pace: 'tight', agent: agents[i].id, gun: guns[i].id, level: 'normal' }, round = check.make(options, 40 + i); assert.ok(round, map.id); assert.equal(round.enemies.length, i + 1); assert.equal(check.play(round, options, (round.seed + round.tries * 13) >>> 0).state, 'won'); });
});
test('every piece of utility can be used, runs out, and never breaks a round', () => {
  for (const agent of agents) for (const planted of [true, false]) {
    const game = rules.create(core.generate({ map: 'saltworks', side: 'defend', planted, enemies: 2, pace: 'plenty', twist: 'none', tactic: 'stay' }, 12), { agent: agent.id, seed: 3 }); game.player.hp = 60;
    agent.utility.forEach((item, slot) => { for (let i = 0; i < item.uses; i++) { assert.equal(game.use(slot), true, item.name); for (let k = 0; k < 90 && game.state === 'live'; k++) game.step(1 / 60, {}); if (game.state !== 'live') return; } assert.equal(game.use(slot), false, item.name + ' should be spent'); });
    assert.ok([game.player.x, game.player.z, game.player.hp, ...game.enemies.flatMap(enemy => [enemy.x, enemy.z])].every(Number.isFinite), agent.name);
  }
});
test('planting, the half defuse and the verdict follow the rules', () => {
  const round = { ...core.generate({ map: 'stepwell', side: 'defend', planted: true, enemies: 1, pace: 'plenty' }, 3) }, game = rules.create(round, { seed: 1 }); game.enemies[0].alive = false; Object.assign(game.player, { x: round.charge.x, z: round.charge.z }); const run = (seconds, input) => { for (let i = 0; i < seconds * 60; i++) game.step(1 / 60, input); };
  run(4, { use: true }); run(.2, {}); assert.equal(game.saved, 3.5); run(3.6, { use: true }); assert.equal(game.state, 'won'); const result = rules.verdict(game); assert.equal(result.won, true); assert.ok(result.steps.length >= 3);
});
test('there are eight agents, two for each title', () => {
  const count = {}; agents.forEach(agent => { count[agent.title] = (count[agent.title] || 0) + 1; }); assert.deepEqual(count, { Assassin: 2, Guardian: 2, Smoker: 2, Scanner: 2 }); agents.forEach(agent => assert.equal(agent.utility.length, 3, agent.name));
});
test('hiding places are on open floor, beside something solid, with room to step out', () => {
  for (const map of core.maps) { const place = core.world(map.id); assert.ok(place.nooks.length > 30, map.id); for (const nook of place.nooks) { assert.ok(place.free(nook.x, nook.z) && place.free(nook.out.x, nook.out.z), map.id); assert.ok([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([x, z]) => !place.free(Math.floor(nook.x) + .5 + x, Math.floor(nook.z) + .5 + z)), map.id); } }
});
test('opponents wait at corners, look out and tuck back in', () => {
  let corners = 0, looked = 0; for (let seed = 1; seed < 40; seed++) { const round = core.generate({ map: core.maps[seed % 4].id, side: 'attack', planted: false, enemies: 3, pace: 'plenty', tactic: 'stay', twist: 'none' }, seed); if (!round) continue; const game = rules.create(round, { seed }); game.player.y = -50; const held = game.enemies.filter(enemy => enemy.corner); corners += held.length; const far = held.map(() => 0); for (let i = 0; i < 60 * 9 && game.state === 'live'; i++) { game.step(1 / 60, {}); held.forEach((enemy, k) => { far[k] = Math.max(far[k], Math.hypot(enemy.x - enemy.home.x, enemy.z - enemy.home.z)); }); } looked += far.filter(d => d > .3).length; }
  assert.ok(corners > 20, 'only ' + corners + ' at corners'); assert.ok(looked > corners * .3, looked + ' of ' + corners + ' looked out');
});
test('trying a round again keeps the situation and moves every opponent', () => {
  for (const [i, map] of core.maps.entries()) for (const [side, planted] of [['attack', false], ['defend', true]]) {
    const options = { map: map.id, side, planted, enemies: 2, level: 'easy' }, first = check.make(options, 40 + i), again = check.make({ ...options, tactic: first.tactic, twist: first.twist, mood: first.mood, pace: first.pace, keep: first }, 90 + i); assert.ok(again, map.id);
    assert.deepEqual([again.player, again.site, again.time, again.tactic, again.twist, again.charge, again.dropped], [first.player, first.site, first.time, first.tactic, first.twist, first.charge, first.dropped]); again.enemies.forEach((enemy, k) => assert.ok(core.gap(enemy, first.enemies[k]) > .5, map.id)); assert.equal(core.review(again).ok, true);
  }
});
test('a flash says how many it caught, and only blinds those who could see it', () => {
  const round = core.generate({ map: 'stepwell', side: 'attack', planted: false, enemies: 2, pace: 'plenty', twist: 'none', tactic: 'stay' }, 9); let told = 0;
  for (let turn = 0; turn < 8; turn++) { const game = rules.create(round, { agent: 'kiran', seed: 2 }); game.player.yaw = turn * Math.PI / 4; game.player.pitch = .3; assert.ok(game.use(1)); for (let i = 0; i < 180 && game.state === 'live'; i++) { game.step(1 / 60, {}); for (const event of game.events.splice(0)) if (event.type === 'flashed') { told++; assert.equal(event.caught, game.enemies.filter(enemy => enemy.alive && enemy.blind > 2.2).length); assert.equal(event.of, game.living().length); } } }
  assert.ok(told >= 6, told + ' flashes reported');
});
test('nobody comes into view in the first moments of a round', () => {
  for (let i = 0; i < 24; i++) { const options = { map: core.maps[i % 4].id, side: i % 2 ? 'defend' : 'attack', planted: i % 3 === 0, enemies: 1 + i % 5, level: 'normal' }, round = check.make(options, 700 + i * 13); assert.ok(round); assert.ok(check.calm(round, options), core.maps[i % 4].id + ' ' + i); }
});
