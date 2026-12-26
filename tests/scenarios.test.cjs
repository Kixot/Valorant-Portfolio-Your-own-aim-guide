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
test('the knife hits for 50 and 75, twice that from behind, and only up close', () => {
  const duel = (far, away) => { const game = rules.create(core.generate({ map: 'stepwell', side: 'attack', planted: false, enemies: 1, pace: 'plenty', twist: 'none', tactic: 'stay' }, 5), { agent: 'kiran', level: 'easy', seed: 3 }), { player } = game, [enemy] = game.enemies; for (let a = 0; a < 6.3; a += .1) if (game.ray({ x: player.x, y: 1.5, z: player.z }, { x: -Math.sin(a), y: 0, z: -Math.cos(a) }, 9) >= 9) { player.yaw = a; break; } const place = () => { enemy.x = player.x - Math.sin(player.yaw) * far; enemy.z = player.z - Math.cos(player.yaw) * far; enemy.yaw = enemy.watch = player.yaw + (away ? 0 : Math.PI); enemy.react = 1e9; }; place(); return { game, enemy, place }; };
  const attack = (far, away, input) => { const { game, enemy, place } = duel(far, away); assert.equal(game.swap(true), true); for (let i = 0; i < 40; i++) { game.step(1 / 60, {}); place(); } for (let i = 0; i < 40; i++) { game.step(1 / 60, i ? {} : input); if (enemy.alive) place(); } return { left: enemy.hp, ammo: game.player.ammo === game.gun.mag, heard: game.events.some(event => event.type === 'shot') }; };
  assert.deepEqual(attack(1.2, false, { fire: true }), { left: 100, ammo: true, heard: false }); assert.equal(attack(1.2, false, { aim: true }).left, 75); assert.equal(attack(1.2, true, { fire: true }).left, 50); assert.equal(attack(1.2, true, { aim: true }).left, 0); assert.equal(attack(3, true, { aim: true }).left, 150);
});
test('you run faster with the knife out, and the gun needs a moment to come back up', () => {
  const run = knife => { const game = rules.create(core.generate({ map: 'saltworks', side: 'attack', planted: false, enemies: 1, pace: 'plenty', twist: 'none', tactic: 'stay' }, 9), { agent: 'kiran', seed: 3, knife }), { player } = game; for (let a = 0; a < 6.3; a += .1) if (game.ray({ x: player.x, y: .5, z: player.z }, { x: -Math.sin(a), y: 0, z: -Math.cos(a) }, 12) >= 12) { player.yaw = a; break; } let top = 0; for (let i = 0; i < 50; i++) { game.step(1 / 60, { forward: 1, yaw: player.yaw, pitch: 0 }); top = Math.max(top, Math.hypot(player.vx, player.vz)); } return { top, game }; };
  const gun = run(false), knife = run(true); assert.ok(knife.top / gun.top > 1.2 && knife.top / gun.top < 1.3, gun.top + ' and ' + knife.top); knife.game.swap(false); knife.game.step(1 / 60, { fire: true }); assert.equal(knife.game.player.ammo, knife.game.gun.mag); for (let i = 0; i < 40; i++) knife.game.step(1 / 60, { fire: true }); assert.ok(knife.game.player.ammo < knife.game.gun.mag);
});
test('your own round: every map and situation starts from a layout that builds, survives saving, and can be played out', () => {
  const make = require('../js/scen-make.js');
  for (const map of core.maps) for (const mode of Object.keys(make.SITUATIONS)) for (const [plan] of make.PLANS[mode]) {
    const draft = { ...make.fresh(map.id, mode, 3, 11), plan, twist: 'weak', name: 'Test' }, label = map.id + ' ' + mode + ' ' + plan, back = make.tidy(JSON.parse(JSON.stringify(draft))), round = make.build(back), { side, planted } = make.SITUATIONS[mode]; assert.equal(round.enemies.length, 3, label); assert.deepEqual([round.side, round.planted, !!round.charge, round.time, round.own], [side, planted, planted, draft.time, 'Test'], label);
    const game = rules.create(round, { agent: 'moss', level: 'hard', seed: 4 }); assert.ok(Math.abs(rules.turn(game.player.yaw - draft.me.yaw)) < 1e-6, label); game.enemies.forEach((enemy, i) => { assert.ok(Math.hypot(enemy.x - draft.foes[i].x, enemy.z - draft.foes[i].z) < 1e-6, label); assert.ok(Math.abs(rules.turn(enemy.yaw - draft.foes[i].yaw)) < 1e-6, label); }); for (let i = 0; i < 60 * 130 && game.state === 'live'; i++) game.step(1 / 60, {}); assert.notEqual(game.state, 'live', label + ' never ended'); assert.ok(rules.verdict(game).headline, label);
  }
});
test('a damaged save is refused or repaired, never played as it is', () => {
  const make = require('../js/scen-make.js'), good = make.fresh('stepwell', 'retake', 2, 3); for (const bad of [null, 5, 'x', {}, { ...good, map: 'nowhere' }, { ...good, mode: 'x' }, { ...good, me: null }, { ...good, me: { x: -4, z: 2, yaw: 0 } }, { ...good, spot: { x: good.me.x, z: good.me.z } }]) assert.equal(make.tidy(bad), null);
  const fixed = make.tidy({ ...good, time: 9999, twist: 'nope', plan: 'rush', mood: 'x', name: 'n'.repeat(90), foes: [...Array(9).fill(good.foes[0]), { x: NaN }] }); assert.deepEqual([fixed.time, fixed.twist, fixed.plan, fixed.mood, fixed.name.length, fixed.foes.length], [core.FUSE, 'none', 'stay', 'day', 22, 5]);
});
test('a shot at the head lands while they plant or defuse, and one rifle bullet ends it', () => {
  for (const map of core.maps) for (const planted of [false, true]) {
    let done = 0; const label = map.id + (planted ? ' defusing' : ' planting');
    for (let seed = 1; seed < 40 && done < 3; seed++) {
      const scenario = core.generate({ map: map.id, side: planted ? 'attack' : 'defend', planted, enemies: 1 }, seed); if (!scenario) continue; const game = rules.create(scenario, { agent: 'moss', gun: 'monsoon', level: 'hard', seed }), foe = game.enemies[0], { player } = game; player.x = -500; player.z = -500; player.hp = 1e9;
      for (let i = 0; i < 60 * 60 && game.state === 'live' && !(foe.work > .6 && foe.crouch === 1); i++) game.step(1 / 60, {}); if (!(foe.work > .6)) continue;
      for (let a = 0; a < 16; a++) { const x = foe.x + Math.sin(a * Math.PI / 8) * 4.5, z = foe.z + Math.cos(a * Math.PI / 8) * 4.5; if (!game.place.free(x, z) || !core.sees(game.place, { x, z }, foe, core.EYE, 1.3) || !core.sees(game.place, { x, z }, foe, core.EYE, .5)) continue; player.x = x; player.z = z; break; } if (player.x === -500) continue;
      const top = game.skull(foe), flat = Math.hypot(top.x - player.x, top.z - player.z); player.yaw = rules.facing(player, top); player.pitch = Math.atan2(top.y - game.eye(), flat); player.draw = 0; player.scoped = 1; game.step(1 / 240, { fire: true, aim: true });
      assert.ok(game.track.heads === 1 && !foe.alive, label + ' seed ' + seed); done++;
    }
    assert.ok(done >= 1, label + ' was never tried');
  }
});
test('every page with a route is on the upload list', () => {
  const fs = require('node:fs'), path = require('node:path'), root = path.join(__dirname, '..'), listed = fs.readFileSync(path.join(root, '.vercelignore'), 'utf8').split(/\r?\n/), route = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8')).routes.find(({ dest }) => dest === '/$1.html'); for (const page of ['index', ...route.src.match(/\(([^)]+)\)/)[1].split('|')]) assert.ok(listed.includes('!' + page + '.html'), page + '.html is not uploaded');
});
