(function (scope) {
  'use strict';
  // Proof that a round can be won: a stand-in player with ordinary reactions has to win it before anyone sees it.
  const node = typeof module !== 'undefined' && module.exports;
  const core = node ? require('./scen-core.js') : scope.KixotScenCore, rules = node ? require('./scen-game.js') : scope.KixotScenGame;
  const play = (scenario, options, seed, limit = 170) => {
    const game = rules.create(scenario, { ...options, seed }), me = game.player, random = core.rng(seed + 5), plan = rules.plan(scenario, game.agent.id), dt = 1 / 60, { turn, facing } = rules;
    let path = null, fresh = 0, saw = 0, miss = 0, used = 0, yaw = me.yaw, pitch = 0; const look = (point, speed) => { yaw += Math.max(-speed * dt, Math.min(speed * dt, turn(facing(me, point) - yaw))); };
    while (game.state === 'live' && game.time < limit) {
      const seen = game.living().filter(enemy => Math.abs(turn(facing(me, enemy) - yaw)) < .9 && game.spots(me, enemy)).sort((a, b) => core.gap(a, me) - core.gap(b, me))[0], input = {};
      if (seen) {
        if (!saw) miss = (random() - .5) * .09; saw += dt; yaw += Math.max(-7 * dt, Math.min(7 * dt, turn(facing(me, seen) + miss - yaw))); miss *= .965; pitch = Math.atan2(1.42 - seen.crouch * .48 - game.eye(), core.gap(seen, me)) - me.kick * .012;
        input.aim = !!game.gun.loose; if (game.gun.pellets && core.gap(seen, me) > 13) { input.forward = 1; } if (saw > (game.gun.loose ? .5 : .3)) input.fire = me.burst < 7 && (game.gun.auto || Math.floor(game.time * 12) % 2 === 0);
      } else {
        saw = 0; const retake = scenario.side === 'defend' && game.planted, attack = scenario.side === 'attack' && !game.planted, goal = retake ? game.charge : attack ? (game.charge.dropped ? game.charge : scenario.site) : plan.spot;
        if (!path || game.time > fresh) { path = core.route(game.place, { x: me.x, z: me.z }, goal)?.points.slice(1) || []; fresh = game.time + 1; } while (path.length > 1 && Math.hypot(path[0].x - me.x, path[0].z - me.z) < .4) path.shift();
        const heard = game.living().find(enemy => core.gap(enemy, me) < 14);
        if (!(attack && game.charge.dropped && core.gap(goal, me) > .5) && Math.hypot(goal.x - me.x, goal.z - me.z) < (retake || attack ? .9 : .7)) { if ((retake || attack) && game.canWork()) input.use = true; const watch = heard || (retake || attack ? null : game.charge.down ? game.charge : scenario.site); if (watch) look(watch, 4); }
        else if (path[0]) { look(path[0], 6); if (Math.abs(turn(facing(me, path[0]) - yaw)) < .7) input.forward = 1; input.walk = !!heard && game.left > 14; }
        pitch *= .9; if (me.ammo < Math.min(8, game.gun.mag * .5)) input.reload = true; if (heard && used < 3 && game.time > used * 2) game.use(used++);
      }
      input.yaw = yaw; input.pitch = pitch; game.step(dt, input); game.events.length = 0;
    }
    return game;
  };
  // Nobody may come into view while you are still getting your bearings.
  const QUIET = 2.5, calm = (scenario, options) => [1, 2, 3].every(seed => { const game = rules.create(scenario, { ...options, seed: scenario.seed + seed * 101 }); while (game.time < QUIET) { game.step(1 / 30, {}); game.events.length = 0; if (game.state !== 'live' || game.living().some(enemy => game.spots(game.player, enemy))) return false; } return true; });
  // Keeps drawing rounds until one has been won. Null only if nothing worked, which the tests rule out.
  const search = function* (options = {}, seed = Math.floor(Math.random() * 4294967296)) {
    for (let draw = 0; draw < 90; draw++) { const scenario = core.generate(options, (seed + draw * 7919) >>> 0); if (!scenario) continue; if (!calm(scenario, options)) { yield; continue; } for (let tries = 1; tries <= 8; tries++) { if (play(scenario, options, (scenario.seed + tries * 13) >>> 0).state === 'won') return { ...scenario, tries, draw }; yield; } }
    return null;
  };
  const make = (options, seed) => { const steps = search(options, seed); for (;;) { const step = steps.next(); if (step.done) return step.value; } };
  const api = Object.freeze({ play, make, search, calm, QUIET }); if (node) module.exports = api; else scope.KixotScenCheck = api;
})(globalThis);
