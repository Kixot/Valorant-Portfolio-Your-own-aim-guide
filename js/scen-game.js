(function (scope) {
  'use strict';
  // One scenario being played. No graphics and no page in here: the view draws `game` and reads its events,
  // and tests can play whole rounds. Angles follow the camera: yaw 0 looks down -z, pitch up is positive.
  const node = typeof module !== 'undefined' && module.exports;
  const core = node ? require('./scen-core.js') : scope.KixotScenCore, { agents, guns } = node ? require('./scen-agents.js') : scope.KixotScenAgents;
  const { RUN, PLANT, DEFUSE, FUSE, gap } = core, WALK = 2.9, CROUCH = 2.5, GRAVITY = 17, JUMP = 6.4, RADIUS = .34;
  // How far a head really comes down in a crouch, measured on the models.
  const STOOP = .31;
  const LEVELS = { easy: { react: .8, aim: .2, head: .04 }, normal: { react: .55, aim: .29, head: .07 }, hard: { react: .36, aim: .4, head: .12 } };
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value)), turn = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
  const facing = (a, b) => Math.atan2(a.x - b.x, a.z - b.z), ahead = (yaw, pitch = 0) => ({ x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) });

  // How each thrown piece flies: speed in m/s, seconds until it goes off, bounce, and whether it goes off on landing or sticks.
  const THROW = { flash: { speed: 18, fuse: .9, bounce: .5 }, grenade: { speed: 16, fuse: 1.7, bounce: .42 }, smoke: { speed: 18, fuse: 3, bounce: .4, land: true }, slow: { speed: 16, fuse: 3, bounce: .35, land: true }, decoy: { speed: 17, fuse: 3, bounce: .35, land: true }, reveal: { speed: 32, fuse: 3, bounce: 0, stick: true, fall: .35 } }, BALL = .07;

  // The knife: run faster, but you have to reach them. Damage doubles from behind.
  const KNIFE = { pace: 1.25, reach: 1.9, draw: .4, light: { damage: 50, hit: .1, time: .5 }, heavy: { damage: 75, hit: .3, time: .95 } }, DRAW = .5;

  const create = (scenario, options = {}) => {
    const world = core.world(scenario.map), random = core.rng((options.seed ?? scenario.seed) ^ 0x51ed), level = LEVELS[options.level || 'normal'];
    const agent = agents.find(item => item.id === options.agent) || agents[0], gun = guns.find(item => item.id === options.gun) || guns[0], sites = Object.values(world.map.sites);
    // A private copy of the map, so a raised wall only exists in this round.
    const blocked = new Set(), place = { ...world, boxes: [...world.boxes], at: (x, z) => blocked.has(z * world.w + x) ? 2 : world.at(x, z) }; place.free = (x, z) => place.at(Math.floor(x), Math.floor(z)) === 1;
    const nearest = point => { if (place.free(point.x, point.z)) return { x: point.x, z: point.z }; for (let r = 1; r < 6; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (place.free(point.x + i, point.z + j)) return { x: Math.floor(point.x + i) + .5, z: Math.floor(point.z + j) + .5 }; return { x: scenario.site.x, z: scenario.site.z }; };
    const you = scenario.you || { hp: 100, armour: 50, slot: -1, spare: 99 }, tactic = scenario.tactic || 'stay', start = core.route(place, scenario.player, scenario.dropped || (scenario.planted ? scenario.charge : scenario.site)), look = start.points[1] || scenario.site;
    const player = { ...scenario.player, y: 0, vx: 0, vy: 0, vz: 0, yaw: scenario.player.yaw ?? facing(scenario.player, look), pitch: 0, hp: you.hp, armour: you.armour, spare: you.spare, brace: 0, braceTime: 0, crouch: 0, ground: true, ammo: gun.mag, cool: 0, reload: 0, kick: 0, sway: 0, burst: 0, blind: 0, slow: 0, dash: 0, mend: 0, knife: !!options.knife, draw: 0, stab: null, uses: agent.utility.map((item, slot) => you.slot < 0 ? item.uses : slot === you.slot ? 1 : 0), alive: true };
    const enemies = scenario.enemies.map((spot, id) => ({ id, x: spot.x, z: spot.z, y: 0, home: { x: spot.x, z: spot.z }, job: spot.job || '', post: spot.post, feint: spot.feint, corner: spot.corner, nook: null, ducks: 0, limit: 4 + Math.floor(random() * 6), out: false, turnAt: random() * 2.5, yaw: 0, hp: spot.hp || 150, alive: true, crouch: 0, speed: 0, aware: 0, react: level.react * (.8 + random() * .5), cool: 0, burst: 0, blind: 0, stun: 0, held: 0, shown: 0, last: null, wait: random() * 2.5, sway: random() * 6, path: null, work: 0, sees: false }));
    const game = { scenario, agent, gun, place, player, enemies, effects: [], events: [], time: 0, left: scenario.time, state: 'live', reason: '', planted: scenario.planted, work: 0, saved: scenario.twist === 'half' ? DEFUSE / 2 : 0,
      charge: scenario.planted ? { ...scenario.charge, down: true, by: scenario.side === 'attack' ? 'you' : 'them' } : { x: 0, z: 0, ...scenario.dropped, dropped: !!scenario.dropped, down: false, by: scenario.side === 'attack' ? 'you' : 'them', carrier: scenario.side === 'defend' ? 0 : -1 },
      track: { shots: 0, hits: 0, heads: 0, kills: [], exposed: 0, noisy: 0, moving: 0, used: [], openReload: 0, stabs: 0, behind: 0, work: null, death: null, path: [{ x: scenario.player.x, z: scenario.player.z }] } };
    const say = (type, data = {}) => game.events.push({ type, at: game.time, ...data }), living = () => enemies.filter(enemy => enemy.alive), eye = body => body.y + core.EYE - body.crouch * .48;
    // Attackers hold the charge once it is down; defenders have to stop it.
    const guarding = () => scenario.side === 'attack' && game.planted, retaking = () => scenario.side === 'defend' && game.planted;
    enemies.forEach(enemy => { const way = core.route(place, enemy, scenario.player); enemy.yaw = enemy.watch = way ? facing(enemy, way.points[1]) : 0; if (enemy.corner) enemy.yaw = enemy.watch = enemy.corner.look; const { yaw } = scenario.enemies[enemy.id]; if (Number.isFinite(yaw)) enemy.yaw = enemy.watch = yaw; });
    if (tactic === 'rush' || tactic === 'stick') enemies.forEach(enemy => { enemy.wait = .3 + random() * .5; }); if (tactic === 'hunt' || tactic === 'chase') enemies.forEach(enemy => { enemy.wait = 1 + random() * 3; });
    if (tactic === 'split') { const far = enemies.map(enemy => core.route(place, enemy, scenario.site)?.length || 0), most = Math.max(...far); enemies.forEach((enemy, i) => { enemy.wait = (most - far[i]) / 4.8 + .3; }); }

    const foggy = (a, b, ay, by) => game.effects.some(effect => {
      if (effect.kind !== 'smoke') return false; const dx = b.x - a.x, dy = by - ay, dz = b.z - a.z, cx = effect.x - a.x, cy = 1.5 - ay, cz = effect.z - a.z, t = clamp((cx * dx + cy * dy + cz * dz) / (dx * dx + dy * dy + dz * dz || 1), 0, 1);
      return Math.hypot(cx - dx * t, cy - dy * t, cz - dz * t) < effect.radius * .88;
    });
    const spots = (a, b) => { const ay = eye(a), by = eye(b); return core.sees(place, a, b, ay, by) && !foggy(a, b, ay, by); };
    const ray = (from, dir, max = 90) => {
      let best = dir.y < 0 ? Math.min(max, -from.y / dir.y) : max;
      for (const box of place.boxes) { let near = 0, far = best; for (const [o, d, low, high] of [[from.x, dir.x, box.x, box.x + box.w], [from.y, dir.y, 0, box.h], [from.z, dir.z, box.z, box.z + box.d]]) { if (Math.abs(d) < 1e-9) { if (o < low || o > high) { far = -1; break; } continue; } const a = (low - o) / d, b = (high - o) / d; near = Math.max(near, Math.min(a, b)); far = Math.min(far, Math.max(a, b)); } if (near < far) best = near; }
      return best;
    };
    const noise = (x, z, reach, known = false) => living().forEach(enemy => { if (Math.hypot(enemy.x - x, enemy.z - z) < reach) enemy.last = { x: x + (known ? 0 : (random() - .5) * 3), z: z + (known ? 0 : (random() - .5) * 3), at: game.time }; });
    const end = (won, reason) => { if (game.state !== 'live') return; game.state = won ? 'won' : 'lost'; game.reason = reason; say('end', { won, reason }); };

    // Where a bullet lands on someone. The head sits where the model draws it: a little in front of the feet, lower when crouched, upright again over the charge.
    const skull = enemy => { const busy = enemy.work > 0, front = busy ? .065 : .13 + enemy.crouch * .035, side = busy ? 0 : .04 + enemy.crouch * .02, s = Math.sin(enemy.yaw), c = Math.cos(enemy.yaw); return { x: enemy.x + side * c - front * s, y: 1.63 - enemy.crouch * STOOP + (busy ? enemy.crouch * .03 : -Math.min(.035, enemy.speed * .008)), z: enemy.z - side * s - front * c }; };
    const struck = (from, dir, wall) => {
      let best = null; for (const enemy of living()) {
        const top = skull(enemy), hx = top.x - from.x, hy = top.y - from.y, hz = top.z - from.z, t = hx * dir.x + hy * dir.y + hz * dir.z;
        if (t > 0 && t < wall && t < (best?.t ?? 999) && Math.hypot(hx - dir.x * t, hy - dir.y * t, hz - dir.z * t) < .16) { best = { t, enemy, head: true }; continue; }
        const bx = enemy.x - from.x, bz = enemy.z - from.z, flat = dir.x * dir.x + dir.z * dir.z || 1e-9, s = (bx * dir.x + bz * dir.z) / flat, y = from.y + dir.y * s;
        if (s > 0 && s < wall && s < (best?.t ?? 999) && Math.hypot(bx - dir.x * s, bz - dir.z * s) < .27 && y > .03 && y < 1.5 - enemy.crouch * STOOP) best = { t: s, enemy, head: false };
      } return best;
    };
    const wound = (enemy, damage, head, blow = {}) => {
      if (!enemy.alive) return; enemy.hp -= damage; enemy.last = { x: player.x, z: player.z, at: game.time }; enemy.aware = Math.max(enemy.aware, enemy.react * .5); enemy.scared = game.time; say('hit', { id: enemy.id, head, damage, dir: blow.dir, spot: blow.at });
      if (enemy.hp > 0) return; enemy.alive = false; enemy.work = 0; game.track.kills.push({ id: enemy.id, at: game.time, far: gap(enemy, player), head, hp: player.hp }); say('kill', { id: enemy.id, head, dir: blow.dir, blast: blow.blast });
      if (game.charge.carrier === enemy.id && !game.planted) { game.charge.x = enemy.x; game.charge.z = enemy.z; game.charge.carrier = -1; game.charge.dropped = true; }
    };
    const hurt = (damage, enemy, head) => {
      if (!player.alive || game.state !== 'live') return; const extra = Math.min(player.brace, damage); player.brace -= extra; damage -= extra; const soak = Math.min(player.armour, damage * .6); player.armour -= soak; player.hp -= damage - soak; say('hurt', { from: enemy ? { x: enemy.x, z: enemy.z } : null, damage });
      if (player.hp > 0) return; player.hp = 0; player.alive = false;
      game.track.death = { by: enemy?.id ?? -1, far: enemy ? gap(enemy, player) : 0, head, seers: living().filter(other => other.sees).length, running: Math.hypot(player.vx, player.vz) > 3.2, reloading: player.reload > 0, working: game.work > 0, blind: player.blind > .2, unseen: enemy ? Math.abs(turn(facing(player, enemy) - player.yaw)) > 1 : false, at: game.time };
      const soonest = Math.min(...living().map(other => (core.route(place, nearest(other), nearest(game.charge))?.length ?? 999) / RUN));
      if (guarding() && soonest + DEFUSE > game.left) end(true, 'The charge went off before they could defuse it.'); else end(false, 'You were taken out.');
    };
    const fire = () => {
      const speed = Math.hypot(player.vx, player.vz), loose = gun.spread * (1 - player.crouch * .25) + clamp((speed - 1.6) / RUN, 0, 1) * 5 + (player.ground ? 0 : 7) + (gun.loose ? gun.loose * (1 - player.scoped) : player.aiming ? 0 : .12), landed = [], hurtBy = new Map(); for (let pellet = 0; pellet < (gun.pellets || 1); pellet++) {
      const angle = random() * Math.PI * 2, off = Math.sqrt(random()) * loose * Math.PI / 180;
      const dir = ahead(player.yaw + player.sway * Math.PI / 180 + Math.cos(angle) * off, clamp(player.pitch + player.kick * Math.PI / 180 + Math.sin(angle) * off, -1.5, 1.5)), from = { x: player.x, y: eye(player), z: player.z }, wall = ray(from, dir); let best = null;
      best = struck(from, dir, wall);
      const reach = best ? best.t : wall; landed.push({ x: from.x + dir.x * reach, y: from.y + dir.y * reach, z: from.z + dir.z * reach, struck: !!best, dir }); if (best) { const sum = hurtBy.get(best.enemy) || { damage: 0, head: false, dir, at: landed.at(-1) }, far = gun.pellets ? clamp(1.25 - best.t / 26, .25, 1) : 1; sum.damage += gun.damage[best.head ? 1 : 0] * far; if (best.head) { sum.head = true; sum.at = landed.at(-1); } hurtBy.set(best.enemy, sum); } }
      game.track.shots++; player.ammo--; player.burst++; player.cool = 1 / gun.rate; player.kick = Math.min(7, player.kick + gun.kick * (1 - player.crouch * .2)); if (player.burst > 5) player.sway = clamp(player.sway + (random() - .5) * 1.5, -2.4, 2.4);
      say('shot', { to: landed[0], all: landed, struck: hurtBy.size > 0 }); noise(player.x, player.z, 42);
      if (hurtBy.size) { game.track.hits++; if ([...hurtBy.values()].some(sum => sum.head)) game.track.heads++; hurtBy.forEach((sum, enemy) => wound(enemy, sum.damage, sum.head, sum)); }
    };

    // ---- the knife ----
    const swap = (to = !player.knife) => { if (game.state !== 'live' || !player.alive || to === player.knife) return false; if (player.reload > 0) { player.reload = 0; player.spare++; } Object.assign(player, { knife: to, draw: to ? KNIFE.draw : DRAW, stab: null, burst: 0, scoped: 0 }); say('swap', { knife: to }); return true; };
    const strike = heavy => {
      const from = { x: player.x, y: eye(player), z: player.z }, near = living().map(enemy => ({ enemy, far: gap(enemy, player) })).filter(({ enemy, far }) => { if (far > KNIFE.reach || Math.abs(enemy.y - player.y) > 1.4 || Math.abs(turn(facing(player, enemy) - player.yaw)) > (far < .8 ? 1.25 : .62)) return false; const dir = { x: (enemy.x - from.x) / (far || 1), y: 0, z: (enemy.z - from.z) / (far || 1) }; return ray(from, dir, far) >= far - .05; }).sort((a, b) => a.far - b.far)[0], dir = ahead(player.yaw, player.pitch);
      if (!near) { const far = ray(from, dir, KNIFE.reach); say('cut', { struck: false, wall: far < KNIFE.reach - .01, x: from.x + dir.x * far, y: from.y + dir.y * far, z: from.z + dir.z * far, dir }); return; }
      const { enemy, far } = near, behind = Math.abs(turn(facing(enemy, player) - enemy.yaw)) > 1.75, at = { x: enemy.x - (enemy.x - player.x) / (far || 1) * .2, y: 1.2 - enemy.crouch * .4, z: enemy.z - (enemy.z - player.z) / (far || 1) * .2 }; game.track.stabs++; if (behind) game.track.behind++; say('cut', { struck: true, behind, ...at, dir }); wound(enemy, KNIFE[heavy ? 'heavy' : 'light'].damage * (behind ? 2 : 1), false, { dir, at });
    };
    const runKnife = (dt, input, working) => {
      const { stab } = player; if (stab) { const kind = KNIFE[stab.heavy ? 'heavy' : 'light']; stab.time += dt; if (!stab.done && stab.time >= kind.hit) { stab.done = true; strike(stab.heavy); } if (stab.time >= kind.time) player.stab = null; }
      if (!player.stab && !working && player.draw <= 0 && (input.fire || input.aim)) { player.stab = { heavy: !input.fire, time: 0, done: false }; say('stab', { heavy: !input.fire, turn: player.swings = (player.swings || 0) + 1 }); }
    };

    // ---- utility ----
    const target = max => { const dir = ahead(player.yaw, player.pitch), from = { x: player.x, y: eye(player), z: player.z }, reach = Math.max(0, ray(from, dir, max) - .4); return nearest({ x: from.x + dir.x * reach, z: from.z + dir.z * reach }); };
    const toss = kind => { const dir = ahead(player.yaw, player.pitch), { speed } = THROW[kind], side = ahead(player.yaw - Math.PI / 2); return { x: player.x + dir.x * .25 - side.x * .1, y: eye(player) - .1, z: player.z + dir.z * .25 - side.z * .1, vx: dir.x * speed + player.vx * .4, vy: dir.y * speed + 2.2, vz: dir.z * speed + player.vz * .4 }; };
    // Moves a thrown piece one small step. Says 'floor' or 'wall' when it touched something.
    const fly = (ball, kind, dt) => {
      const rule = THROW[kind]; ball.vy -= 14 * (rule.fall ?? 1) * dt; const x = ball.x + ball.vx * dt, y = ball.y + ball.vy * dt, z = ball.z + ball.vz * dt; let touched = '';
      const box = place.boxes.find(item => x > item.x - BALL && x < item.x + item.w + BALL && z > item.z - BALL && z < item.z + item.d + BALL && y < item.h + BALL);
      if (box) {
        const outs = [[Math.abs(ball.x - (box.x - BALL)), ball.x <= box.x - BALL, 'x', -1], [Math.abs(ball.x - (box.x + box.w + BALL)), ball.x >= box.x + box.w + BALL, 'x', 1], [Math.abs(ball.z - (box.z - BALL)), ball.z <= box.z - BALL, 'z', -1], [Math.abs(ball.z - (box.z + box.d + BALL)), ball.z >= box.z + box.d + BALL, 'z', 1], [Math.abs(ball.y - (box.h + BALL)), ball.y >= box.h + BALL, 'y', 1]], side = outs.filter(item => item[1]).sort((a, b) => a[0] - b[0])[0] || outs[4];
        if (side[2] === 'y') { ball.y = box.h + BALL + .001; ball.vy = Math.abs(ball.vy) * rule.bounce; ball.vx *= .62; ball.vz *= .62; touched = 'floor'; } else { const key = 'v' + side[2]; ball[key] = Math.abs(ball[key]) * side[3] * rule.bounce; ball.vx *= .85; ball.vz *= .85; ball.wall = side; touched = 'wall'; }
      } else { ball.x = x; ball.y = y; ball.z = z; }
      if (ball.y < BALL) { ball.y = BALL; ball.vy = Math.abs(ball.vy) * rule.bounce; if (ball.vy < .6) ball.vy = 0; ball.vx *= .62; ball.vz *= .62; touched = 'floor'; }
      return touched;
    };
    const settled = (kind, touched) => (THROW[kind].stick && touched) || (THROW[kind].land && touched === 'floor');
    // Where a throw would go if you let go now: the line you see while holding the key.
    const arc = slot => { const kind = agent.utility[slot]?.kind; if (!THROW[kind]) return null; const ball = toss(kind), points = [{ x: ball.x, y: ball.y, z: ball.z }], bounces = []; for (let t = 0; t < THROW[kind].fuse; t += 1 / 90) { const touched = fly(ball, kind, 1 / 90); if (touched) bounces.push({ x: ball.x, y: ball.y, z: ball.z }); if (Math.round(t * 90) % 3 === 0) points.push({ x: ball.x, y: ball.y, z: ball.z }); if (settled(kind, touched)) break; } points.push({ x: ball.x, y: ball.y, z: ball.z }); return { kind, points, bounces, end: points.at(-1) }; };
    const later = (kind, data = {}) => { const { fuse } = THROW[kind]; game.effects.push({ kind: 'thrown', becomes: kind, ...toss(kind), life: fuse, full: fuse, ...data }); };
    const use = slot => {
      const item = agent.utility[slot]; if (!item || !player.uses[slot] || !player.alive || game.state !== 'live' || game.work > 0) return false;
      if (item.kind === 'heal' && player.hp >= 100) { say('note', { text: 'Already at full health.' }); return false; }
      const done = { slot, name: item.name, kind: item.kind, at: game.time, worked: 0 }; player.uses[slot]--; game.track.used.push(done); say('use', { kind: item.kind, name: item.name, slot });
      const add = (kind, at, life, data = {}) => game.effects.push({ kind, name: item.name, look: item.look, x: at.x, z: at.z, life, full: life, done, ...data });
      if (item.kind === 'dash') { const speed = Math.hypot(player.vx, player.vz), front = ahead(player.yaw), way = item.back ? { x: -front.x, z: -front.z } : speed > .6 ? { x: player.vx / speed, z: player.vz / speed } : front; player.dash = .26; player.vx = way.x * 17; player.vz = way.z * 17; done.worked = 1; }
      if (item.kind === 'leap') { player.vy = 10.2; player.ground = false; done.worked = 1; }
      if (item.kind === 'heal') { player.mend = 60; done.worked = 1; }
      if (item.kind === 'armour') { player.brace = 50; player.braceTime = 8; done.worked = 1; }
      if (THROW[item.kind]) later(item.kind, { done, name: item.name, look: item.look });
      if (item.kind === 'sensor' || item.kind === 'trap') add(item.kind, nearest(target(6)), 60, { radius: item.kind === 'sensor' ? 5 : 1.5 });
      if (item.kind === 'hologram') { const way = ahead(player.yaw); add('hologram', { x: player.x + way.x * .8, z: player.z + way.z * .8 }, 6, { yaw: player.yaw, y: 0, crouch: 0 }); }
      if (item.kind === 'stun') { living().forEach(enemy => { if (gap(enemy, player) < 18 && Math.abs(turn(facing(player, enemy) - player.yaw)) < .4) { enemy.stun = 2.6; enemy.aware = 0; done.worked++; } }); say('boom', { x: player.x, z: player.z, yaw: player.yaw, kind: 'stun' }); }
      // A pulse that only goes the way you look.
      if (item.kind === 'sweep') { add('sweep', { x: player.x, z: player.z }, 1.5, { yaw: player.yaw, radius: 26 }); living().forEach(enemy => { if (gap(enemy, player) < 26 && Math.abs(turn(facing(player, enemy) - player.yaw)) < .6) { enemy.shown = 4; done.worked++; } }); }
      if (item.kind === 'watch') add('watch', nearest(target(5)), 14, { radius: 15, found: new Set() });
      if (item.kind === 'spring') add('spring', nearest(target(2.5)), 8, { radius: 2.6 });
      if (item.kind === 'wall' || item.kind === 'cover') {
        const low = item.kind === 'cover', far = low ? 1.9 : 3, long = low ? 4 : 6, h = low ? 1.12 : 2.7, way = ahead(player.yaw), across = Math.abs(way.x) < Math.abs(way.z), x = Math.round(player.x + way.x * far), z = Math.round(player.z + way.z * far), box = across ? { x: x - long / 2, z: z - .5, w: long, d: 1, h } : { x: x - .5, z: z - long / 2, w: 1, d: long, h }, cells = [];
        for (let j = Math.floor(box.z); j < box.z + box.d; j++) for (let i = Math.floor(box.x); i < box.x + box.w; i++) { cells.push(j * world.w + i); blocked.add(j * world.w + i); } place.boxes.push(box); add(item.kind, { x, z }, low ? 20 : 12, { box, cells }); done.worked = 1;
      }
      return true;
    };
    const land = effect => {
      const { done } = effect, add = (kind, life, data) => game.effects.push({ kind, name: effect.name, look: effect.look, x: effect.x, y: Math.max(0, effect.y - BALL), z: effect.z, life, full: life, done, ...data }); say('pop', { kind: effect.becomes, x: effect.x, y: effect.y, z: effect.z });
      if (effect.becomes === 'smoke') { add('smoke', 14, { radius: 3.6 }); done.worked = 1; } if (effect.becomes === 'slow') add('slow', 8, { radius: 3.6 });
      if (effect.becomes === 'decoy') { noise(effect.x, effect.z, 45, true); done.worked = living().length; add('decoy', 3, { radius: 1 }); }
      if (effect.becomes === 'reveal') { add('dart', 5, { radius: 16, y: effect.y, wall: effect.wall }); living().forEach(enemy => { if (gap(enemy, effect) < 16) { enemy.shown = 5; done.worked++; } }); }
      if (effect.becomes === 'flash') { const seen = body => core.sees(place, body, effect, eye(body), Math.max(.5, effect.y)) && Math.abs(turn(facing(body, effect) - body.yaw)) < 1.15 && gap(body, effect) < 32; let caught = 0; living().forEach(enemy => { if (seen(enemy)) { enemy.blind = 2.3; enemy.aware = 0; done.worked++; caught++; } }); const you = seen(player); if (you) player.blind = 1.7; say('flashed', { caught, of: living().length, you }); }
      if (effect.becomes === 'grenade') { for (const body of [...living(), player]) { const far = gap(body, effect); if (far > 5.2 || !core.sees(place, effect, body, .6, 1)) continue; const damage = 175 * (1 - far / 6); if (body === player) hurt(damage * .7, null, false); else { done.worked++; wound(body, damage, false, { blast: { x: effect.x, z: effect.z } }); } } noise(effect.x, effect.z, 30); }
    };
    const runEffects = dt => {
      for (const effect of [...game.effects]) {
        effect.life -= dt; if (effect.kind === 'thrown') { for (let k = 0; k < 2 && effect.life > 0; k++) { const touched = fly(effect, effect.becomes, dt / 2); if (touched && !effect.quiet) { effect.quiet = .12; say('bounce', { x: effect.x, y: effect.y, z: effect.z }); } if (settled(effect.becomes, touched)) effect.life = 0; } effect.quiet = Math.max(0, (effect.quiet || 0) - dt); } const over = effect.life <= 0;
        if (effect.kind === 'slow') { if (gap(player, effect) < effect.radius) player.slow = .2; living().forEach(enemy => { if (gap(enemy, effect) < effect.radius) { if (!enemy.slow) effect.done.worked++; enemy.slow = .2; } }); }
        if (effect.kind === 'sensor' || effect.kind === 'trap') { const caught = living().find(enemy => gap(enemy, effect) < effect.radius); if (caught) { effect.life = 0; effect.done.worked++; caught.shown = 3; if (effect.kind === 'trap') { caught.held = 3.5; caught.shown = 3.5; caught.aware = 0; } say('ring', { kind: effect.kind, x: effect.x, z: effect.z, id: caught.id }); } }
        if (effect.kind === 'watch') living().forEach(enemy => { if (gap(enemy, effect) < effect.radius && core.sees(place, effect, enemy, .95, eye(enemy)) && !foggy(effect, enemy, .95, eye(enemy))) { enemy.shown = Math.max(enemy.shown || 0, .5); if (!effect.found.has(enemy.id)) { effect.found.add(enemy.id); effect.done.worked++; say('ring', { kind: 'watch', x: effect.x, z: effect.z, id: enemy.id }); } } });
        if (effect.kind === 'spring' && player.alive && gap(player, effect) < effect.radius && player.hp < 100) { player.hp = Math.min(100, player.hp + 10 * dt); effect.done.worked = 1; }
        if (effect.kind === 'hologram') { const way = ahead(effect.yaw), x = effect.x + way.x * 4.6 * dt, z = effect.z + way.z * 4.6 * dt; if (place.free(x, z)) { effect.x = x; effect.z = z; } }
        if (over && effect.kind === 'thrown') land(effect); if (over && effect.cells) { place.boxes.splice(place.boxes.indexOf(effect.box), 1); effect.cells.forEach(cell => blocked.delete(cell)); }
      }
      game.effects = game.effects.filter(effect => effect.life > 0);
    };

    // ---- you ----
    const hits = (x, y, z, tall) => place.boxes.find(box => x + RADIUS > box.x && x - RADIUS < box.x + box.w && z + RADIUS > box.z && z - RADIUS < box.z + box.d && y < box.h - .001 && y + tall > 0);
    const slide = (body, dx, dy, dz) => {
      const tall = 1.75 - body.crouch * .45; let box = hits(body.x + dx, body.y, body.z, tall); if (box) { if (dx) body.x = dx > 0 ? Math.min(body.x + dx, Math.max(body.x, box.x - RADIUS - .001)) : Math.max(body.x + dx, Math.min(body.x, box.x + box.w + RADIUS + .001)); body.vx = 0; } else body.x += dx;
      box = hits(body.x, body.y, body.z + dz, tall); if (box) { if (dz) body.z = dz > 0 ? Math.min(body.z + dz, Math.max(body.z, box.z - RADIUS - .001)) : Math.max(body.z + dz, Math.min(body.z, box.z + box.d + RADIUS + .001)); body.vz = 0; } else body.z += dz;
      body.ground = false; const y = body.y + dy; box = hits(body.x, y, body.z, tall); if (box && dy <= 0) { body.y = Math.min(body.y, box.h) === body.y && body.y < box.h ? body.y : box.h; body.vy = 0; body.ground = true; } else if (y <= 0) { body.y = 0; body.vy = 0; body.ground = true; } else body.y = y;
    };
    const canWork = () => { if (!player.alive || !player.ground) return ''; if (scenario.side === 'attack' && !game.planted) return !game.charge.dropped && sites.includes(world.roomAt(player.x, player.z)) ? 'plant' : ''; return retaking() && gap(player, game.charge) < 1.9 ? 'defuse' : ''; };
    const runPlayer = (dt, input) => {
      if (Number.isFinite(input.yaw)) player.yaw = input.yaw; if (Number.isFinite(input.pitch)) player.pitch = clamp(input.pitch, -1.5, 1.5);
      const job = canWork(), working = !!(input.use && job); const armed = !player.knife && player.draw <= 0; player.aiming = !!input.aim && armed; player.scoped = input.aim && armed && player.reload <= 0 ? Math.min(1, (player.scoped || 0) + dt / (gun.settle || .16)) : 0; player.crouch = clamp(player.crouch + (input.crouch || working ? dt : -dt) * 8, 0, 1);
      const pace = (input.crouch ? CROUCH : input.walk ? WALK : player.aiming ? 3.6 : RUN) * (player.knife ? KNIFE.pace : 1) * (player.slow > 0 ? .5 : 1), f = working ? 0 : (input.forward || 0), r = working ? 0 : (input.right || 0), size = Math.hypot(f, r) || 1, way = ahead(player.yaw);
      if (player.dash > 0) player.dash -= dt; else { const wantX = (way.x * f - way.z * r) / size * pace, wantZ = (way.z * f + way.x * r) / size * pace, grip = (player.ground ? 44 : 9) * dt, dx = wantX - player.vx, dz = wantZ - player.vz, d = Math.hypot(dx, dz); if (d <= grip) { player.vx = wantX; player.vz = wantZ; } else { player.vx += dx / d * grip; player.vz += dz / d * grip; } }
      if (input.jump && player.ground && !working && player.slow <= 0) { player.vy = JUMP; player.ground = false; say('jump'); } player.vy -= GRAVITY * dt; const air = !player.ground; slide(player, player.vx * dt, player.vy * dt, player.vz * dt); if (air && player.ground) say('land');
      const speed = Math.hypot(player.vx, player.vz); if (player.ground && speed > 3.8) { game.track.moving += dt; player.stride = (player.stride || 0) + speed * dt; if (player.stride > 2.3) { player.stride = 0; say('step'); if (living().some(enemy => gap(enemy, player) < 15 && !enemy.sees)) game.track.noisy++; noise(player.x, player.z, 15); } }
      player.cool -= dt; player.draw = Math.max(0, player.draw - dt); player.blind = Math.max(0, player.blind - dt); player.slow = Math.max(0, player.slow - dt); player.braceTime -= dt; if (player.braceTime <= 0) player.brace = 0; if (player.mend > 0) { const add = Math.min(player.mend, 20 * dt); player.mend -= add; player.hp = Math.min(100, player.hp + add); }
      if (player.reload > 0) { player.reload -= dt; if (living().some(enemy => enemy.sees)) game.track.openReload += dt; if (player.reload <= 0) { player.ammo = gun.mag; say('loaded'); } } else if (armed && player.spare > 0 && ((input.reload && player.ammo < gun.mag) || (!player.ammo && input.fire))) { player.spare--; player.reload = gun.reload; say('reload'); }
      if (player.knife) runKnife(dt, input, working); if (input.fire && armed && !working && player.reload <= 0 && player.ammo > 0 && player.cool <= 0 && (gun.auto || !player.held)) fire(); player.held = !!input.fire; if (!input.fire) player.burst = 0; const calm = (player.cool <= 0 || !input.fire ? 9 : 1.5) * dt; player.kick = Math.max(0, player.kick - calm); player.sway -= clamp(player.sway, -calm * .6, calm * .6);
      if (working) {
        if (!game.work) { say(job); game.track.work ||= { at: game.time, left: game.left, alive: living().length }; if (job === 'defuse') game.work = game.saved; noise(player.x, player.z, 40, true); } game.work += dt; if (job === 'defuse' && game.work >= DEFUSE / 2) game.saved = DEFUSE / 2;
        if (job === 'plant' && game.work >= PLANT) { game.planted = true; game.left = FUSE; game.work = 0; Object.assign(game.charge, { x: player.x, z: player.z, down: true }); say('planted', { by: 'you' }); enemies.forEach(enemy => { enemy.wait = game.time + 1 + random() * 4; }); }
        if (job === 'defuse' && game.work >= DEFUSE) end(true, 'You defused the charge.');
      } else game.work = 0;
      if (game.charge.dropped && game.charge.by === 'you' && gap(player, game.charge) < 1.3) { game.charge.dropped = false; say('pick'); }
      const last = game.track.path.at(-1); if (Math.hypot(last.x - player.x, last.z - player.z) > 1) game.track.path.push({ x: player.x, z: player.z });
    };

    // ---- them ----
    // A straight step to an exact spot, for tucking in behind a corner.
    const slip = (enemy, to, pace, dt) => { const dx = to.x - enemy.x, dz = to.z - enemy.z, far = Math.hypot(dx, dz); if (far < .04 || enemy.held > 0) { enemy.speed = 0; return far < .04; } const step = Math.min(far, pace * (enemy.slow > 0 ? .45 : 1) * dt), x = enemy.x + dx / far * step, z = enemy.z + dz / far * step; if (!place.free(x, z)) { enemy.speed = 0; return true; } enemy.x = x; enemy.z = z; enemy.speed = step / dt; return false; };
    // Out of a fight and behind something. Only when there is still time to finish the job.
    const duck = enemy => {
      if (enemy.nook || enemy.ducks >= 3 || enemy.held > 0 || enemy.blind > 0 || enemy.stun > 0 || enemy.work > 0) return; const goal = game.planted ? game.charge : scenario.site;
      if ((guarding() || scenario.side === 'defend' && !game.planted) && game.left < gap(enemy, goal) / 3 + DEFUSE + 6) return; let best = null, most = 7.5;
      for (const nook of world.nooks) { const far = gap(nook, enemy); if (far >= most || !place.free(nook.x, nook.z) || core.sees(place, player, nook, eye(player), nook.low ? 1.1 : 1.6) || !core.clear(place, enemy, nook, .3)) continue; most = far; best = nook; }
      enemy.ducks++; if (best) enemy.nook = { ...best, phase: 'go', until: game.time + 2.5 };
    };
    // Running to cover, waiting there, then stepping back out. True while it is busy with that.
    const hide = (enemy, dt) => {
      const { nook } = enemy; if (!nook) return false; if (enemy.blind > 0 || enemy.stun > 0 || enemy.held > 0) { enemy.nook = null; return false; } const back = enemy.last ? facing(enemy, enemy.last) : nook.look; enemy.burst = 0;
      if (nook.phase === 'go') { enemy.want = back; if (slip(enemy, nook, 5, dt)) { nook.phase = 'wait'; nook.until = game.time + .7 + random() * 1.7; } else if (game.time > nook.until) enemy.nook = null; return true; }
      if (nook.phase === 'wait') { enemy.speed = 0; enemy.want = nook.look; if (enemy.sees) { enemy.nook = null; return false; } if (game.time > nook.until) { nook.phase = 'look'; nook.until = game.time + 1.8; } return true; }
      enemy.want = back; if (enemy.sees) { enemy.nook = null; enemy.aware = Math.max(enemy.aware, enemy.react * .35); return false; } slip(enemy, nook.out, 2.6, dt); if (game.time > nook.until) enemy.nook = null; return true;
    };
    // Waiting at a corner: tucked in, then out for a look, then back.
    const lurkAt = (enemy, dt, heard) => { const { corner } = enemy; enemy.sway += dt; if (game.time > enemy.turnAt) { enemy.peek = !enemy.peek; enemy.turnAt = game.time + (enemy.peek ? 1.1 + random() * 1.6 : 1.5 + random() * 2.6); } if (heard && !enemy.peek && gap(enemy, heard) < 13 && enemy.turnAt > game.time + .8) enemy.turnAt = game.time + .3 + random() * .5; slip(enemy, enemy.peek ? corner.out : enemy.home, 2.2, dt); enemy.want = heard && enemy.peek ? facing(enemy, heard) : corner.look + Math.sin(enemy.sway * .8) * (enemy.peek ? .45 : .12); };
    const walkTo = (enemy, goal, pace, dt) => {
      if (enemy.held > 0) { enemy.speed = 0; return false; } const there = nearest(goal); if (Math.hypot(enemy.x - there.x, enemy.z - there.z) < .45) { enemy.speed = 0; return true; }
      if (!enemy.path || game.time > enemy.fresh || gap(enemy.goal, there) > 1.2) { const way = core.route(place, nearest(enemy), there); enemy.path = way ? way.points.slice(1) : null; enemy.goal = there; enemy.fresh = game.time + 1.5 + random(); } if (!enemy.path?.length) { enemy.speed = 0; return false; }
      while (enemy.path.length > 1 && Math.hypot(enemy.path[0].x - enemy.x, enemy.path[0].z - enemy.z) < .2) enemy.path.shift(); const next = enemy.path[0], d = Math.hypot(next.x - enemy.x, next.z - enemy.z) || 1, step = Math.min(d, pace * (enemy.slow > 0 ? .45 : 1) * (enemy.stun > 0 ? .35 : 1) * dt), x = enemy.x + (next.x - enemy.x) / d * step, z = enemy.z + (next.z - enemy.z) / d * step;
      if (!place.free(x, z) && place.free(enemy.x, enemy.z)) { enemy.path = null; enemy.speed = 0; return false; } enemy.x = x; enemy.z = z; enemy.speed = step / dt; enemy.want = facing(enemy, next); return false;
    };
    const shoot = (enemy, body, fake) => {
      const far = gap(enemy, body), speed = fake ? 5 : Math.hypot(player.vx, player.vz); let chance = level.aim * clamp(1.2 - far / 48, .3, 1.1); if (speed > 3) chance *= .62; if (enemy.stun > 0) chance *= .25; if (enemy.speed > 1) chance *= .55; if (!enemy.burst) chance *= .8; enemy.burst++; enemy.cool = enemy.burst % 4 ? .125 : .42 + random() * .2;
      const struck = !fake && random() < chance, head = struck && random() < level.head / level.aim; say('enemyShot', { id: enemy.id, struck }); if (struck) hurt(head ? 78 : 26, enemy, head);
    };
    const runEnemy = (enemy, dt) => {
      enemy.cool -= dt; enemy.blind = Math.max(0, enemy.blind - dt); enemy.stun = Math.max(0, enemy.stun - dt); enemy.held = Math.max(0, enemy.held - dt); enemy.shown = Math.max(0, enemy.shown - dt); enemy.slow = Math.max(0, (enemy.slow || 0) - dt);
      const inView = body => enemy.blind <= 0 && gap(enemy, body) < 60 && Math.abs(turn(facing(enemy, body) - enemy.yaw)) < (enemy.aware > 0 ? 1.4 : .95) && spots(enemy, body); enemy.sees = player.alive && inView(player);
      const fake = !enemy.sees && game.effects.find(effect => effect.kind === 'hologram' && inView(effect)), body = enemy.sees ? player : fake; if (fake && !fake.fooled?.has(enemy.id)) { (fake.fooled ||= new Set()).add(enemy.id); fake.done.worked++; }
      if (hide(enemy, dt)) { /* behind cover */ } else if (body) {
        enemy.aware += dt * (enemy.stun > 0 ? .4 : 1); enemy.last = { x: body.x, z: body.z, at: game.time }; enemy.want = facing(enemy, body); if (enemy.aware > enemy.react * .6) { enemy.speed = 0; enemy.work = 0; enemy.path = null; } else if (enemy.path) drive(enemy, dt);
        if (enemy.aware > enemy.react && enemy.cool <= 0 && Math.abs(turn(enemy.want - enemy.yaw)) < .14) shoot(enemy, body, !!fake); if (!fake && (enemy.burst >= enemy.limit || (enemy.scared && game.time - enemy.scared < .05 && random() < .5))) { duck(enemy); enemy.limit = 4 + Math.floor(random() * 6); enemy.burst = 0; }
      } else { enemy.aware = Math.max(0, enemy.aware - dt * .8); enemy.burst = 0; drive(enemy, dt); }
      const swing = turn((enemy.want ?? enemy.watch) - enemy.yaw); enemy.yaw += clamp(swing, -5.5 * dt, 5.5 * dt); enemy.crouch = clamp(enemy.crouch + (enemy.work > 0 || (enemy.job === 'camp' && !body && enemy.speed === 0) || (enemy.nook?.low && enemy.nook.phase === 'wait') || (enemy.corner?.low && !enemy.peek && !body && enemy.speed === 0 && gap(enemy, enemy.home) < .3) ? dt : -dt) * 5, 0, 1);
    };
    // Goes looking for you: only a rough idea of where you are, refreshed every few seconds.
    const stalk = (enemy, pace, dt, heard) => { if (!enemy.quarry || game.time > enemy.asked) { enemy.asked = game.time + 3; enemy.quarry = nearest({ x: player.x + (random() - .5) * 7, z: player.z + (random() - .5) * 7 }); } if (walkTo(enemy, heard || enemy.quarry, pace, dt)) hold(enemy, dt, heard); };
    const drive = (enemy, dt) => {
      const heard = enemy.last && game.time - enemy.last.at < 4 ? enemy.last : null, site = scenario.site, alive = living();
      if (enemy.job === 'lurk' && alive.length > 1 && !game.planted && game.charge.carrier !== enemy.id && game.time > 3) { stalk(enemy, 2.9, dt, heard); return; }
      if (tactic === 'clear' && guarding() && game.time > enemy.wait) { const first = alive.reduce((best, other) => gap(other, game.charge) < gap(best, game.charge) ? other : best, alive[0]); if (enemy.need === undefined || game.time > enemy.checked) { enemy.checked = game.time + 1; enemy.need = (core.route(place, nearest(enemy), nearest(game.charge))?.length || 0) / 4.6 + DEFUSE + 3; } if (enemy !== first || game.left > enemy.need) { stalk(enemy, 4.2, dt, heard); return; } }
      if (guarding()) {
        // One goes for the defuse, the rest take a spot around the charge and watch.
        const lead = alive.reduce((best, other) => gap(other, game.charge) < gap(best, game.charge) ? other : best, alive[0]); if (game.time < enemy.wait) { hold(enemy, dt, heard); return; }
        if (enemy === lead && enemy.bait > game.time) { hold(enemy, dt, heard); return; }
        if (enemy === lead && tactic === 'tap' && !enemy.bait && enemy.work > 1.1) { enemy.bait = game.time + 3.2; enemy.work = 0; enemy.watch = facing(enemy, player) + (random() - .5) * .8; return; }
        if (enemy === lead) { if (gap(enemy, game.charge) < 1.5 || walkTo(enemy, game.charge, 4.6, dt)) { enemy.speed = 0; if (!enemy.work) say('defuse', { by: 'them' }); enemy.work += dt; if (enemy.work >= DEFUSE) end(false, 'They defused the charge.'); } else enemy.work = 0; return; }
        const angle = enemy.id * 2.4, cover = { x: game.charge.x + Math.cos(angle) * 6, z: game.charge.z + Math.sin(angle) * 6 }; if (walkTo(enemy, cover, 4.4, dt)) hold(enemy, dt, heard); return;
      }
      if (scenario.side === 'defend' && !game.planted) {
        if (game.time < enemy.wait) { hold(enemy, dt, heard); return; } const { charge } = game, quick = tactic === 'slow' ? 2.9 : tactic === 'rush' ? 5.2 : 4.6;
        if (enemy.feint) { if (walkTo(enemy, enemy.feint, 5, dt)) { enemy.feint = null; enemy.wait = game.time + 1; } return; }
        if (charge.dropped) { const lead = alive.reduce((best, other) => gap(other, charge) < gap(best, charge) ? other : best, alive[0]); if (enemy === lead) { if (walkTo(enemy, charge, 4.8, dt)) { charge.dropped = false; charge.carrier = enemy.id; } return; } }
        if (charge.carrier === enemy.id) { if (walkTo(enemy, site, quick, dt)) { if (!enemy.work) say('plant', { by: 'them' }); enemy.work += dt; if (enemy.work >= PLANT) { enemy.work = 0; game.planted = true; game.left = FUSE; Object.assign(charge, { x: enemy.x, z: enemy.z, down: true, carrier: -1 }); alive.forEach(other => { other.home = nearest({ x: enemy.x + Math.cos(other.id * 2) * 6, z: enemy.z + Math.sin(other.id * 2) * 6 }); }); say('planted', { by: 'them' }); } } return; }
        const angle = enemy.id * 2.1; if (walkTo(enemy, { x: site.x + Math.cos(angle) * 5, z: site.z + Math.sin(angle) * 5 }, quick, dt)) hold(enemy, dt, heard); return;
      }
      // Guards. A defuse or plant pulls them in; otherwise they look towards what they heard.
      if (game.work > .8 && gap(enemy, player) < 45) { walkTo(enemy, player, 4.4, dt); return; } if (heard && enemy.id % 2 && gap(enemy, heard) > 4 && game.time - heard.at < 2.5) { walkTo(enemy, heard, 2.9, dt); return; } if (enemy.job === 'hunt' && game.time > enemy.wait) { stalk(enemy, 4.2, dt, heard); return; }
      if (enemy.corner && enemy.job !== 'roam' && gap(enemy, enemy.home) < 1.2) { lurkAt(enemy, dt, heard); return; } if (walkTo(enemy, enemy.job === 'roam' && enemy.out ? enemy.post : enemy.home, enemy.job === 'roam' ? 3.9 : 3.4, dt)) { hold(enemy, dt, heard); if (enemy.job === 'roam') { enemy.leaves ||= game.time + 1.5 + random() * 3; if (game.time > enemy.leaves) { enemy.out = !enemy.out; enemy.leaves = 0; } } }
    };
    const hold = (enemy, dt, heard) => { if (enemy.corner && gap(enemy, enemy.home) < 1.2) { lurkAt(enemy, dt, heard); return; } enemy.speed = 0; enemy.sway += dt; enemy.want = heard ? facing(enemy, heard) : enemy.watch + Math.sin(enemy.sway * .8) * .5; };

    game.step = (dt, input = {}) => {
      if (game.state !== 'live') return; game.time += dt; game.left -= dt; runEffects(dt); runPlayer(dt, input); if (game.state !== 'live') return;
      for (const enemy of living()) { runEnemy(enemy, dt); if (game.state !== 'live') return; } const seers = living().filter(enemy => enemy.sees).length; if (seers > 1) game.track.exposed += dt;
      if (!living().length && !retaking()) end(true, enemies.length > 1 ? 'You took out all ' + enemies.length + '.' : 'You won the duel.');
      if (game.left > 0) return; game.left = 0; if (game.planted) { say('boom', { x: game.charge.x, z: game.charge.z, kind: 'charge' }); end(scenario.side === 'attack', 'The charge went off.'); } else end(scenario.side === 'defend', 'Time ran out.');
    };
    Object.assign(game, { skull, struck, swap, use, arc, ray, canWork, spots, eye: () => eye(player), living }); return game;
  };

  // ---- the better way to play it ----
  const TIPS = { dash: 'to cross the open part of the way in', flash: 'just before you swing, looking away as it pops', leap: 'to land somewhere they are not aiming', heal: 'after the first fight, behind cover', slow: 'on the way they have to come through', wall: 'to shut one angle, so you only fight one side', smoke: 'to block one angle, so you only fight one side', decoy: 'to turn them the wrong way before you swing', reveal: 'before you swing, so you know which corner to clear first', sensor: 'on the way behind you', grenade: 'on the closest corner you cannot see', armour: 'right before you swing', stun: 'through the wall, then swing while they are shaken', hologram: 'first, then swing while they shoot it', trap: 'on the way behind you', sweep: 'before you swing, so you know which corner to clear first', watch: 'on the way behind you', cover: 'in the open, then crouch between shots', spring: 'behind cover after the first fight' };
  const plan = (scenario, agentId) => {
    const place = core.world(scenario.map), agent = agents.find(item => item.id === agentId) || agents[0], goal = scenario.planted ? scenario.charge : scenario.site, leg = scenario.dropped ? core.route(place, scenario.player, scenario.dropped) : null, onward = leg ? core.route(place, scenario.dropped, goal) : null, walk = leg && onward ? { points: [...leg.points, ...onward.points.slice(1)], length: leg.length + onward.length } : core.route(place, scenario.player, goal), known = core.TACTICS[scenario.tactic], defuse = scenario.twist === 'half' ? DEFUSE / 2 : DEFUSE, holding = scenario.side === 'attack' && scenario.planted, waiting = scenario.side === 'defend' && !scenario.planted, count = scenario.enemies.length, steps = [], letter = scenario.site.letter;
    const through = points => [...new Set(core.along(points).map(point => place.roomAt(point.x, point.z)).filter(Boolean))], order = scenario.enemies.map((spot, id) => ({ id, far: core.route(place, scenario.player, spot)?.length ?? 999, room: place.roomAt(spot.x, spot.z) })).sort((a, b) => a.far - b.far); let spot = goal;
    if (holding || waiting) {
      // The best place to wait sees the goal and is seen from as little of their way in as possible.
      const ways = scenario.enemies.flatMap(enemy => core.along(core.route(place, enemy, goal)?.points || [enemy], 2)), choices = []; for (let z = Math.max(0, Math.floor(goal.z) - 18); z < goal.z + 18; z += 2) for (let x = Math.max(0, Math.floor(goal.x) - 18); x < goal.x + 18; x += 2) { const at = { x: x + .5, z: z + .5 }, far = gap(at, goal); if (place.free(at.x, at.z) && far > 6 && far < 18 && core.sees(place, at, goal)) choices.push({ ...at, far, open: ways.filter(point => gap(point, goal) > 5 && core.sees(place, point, at)).length }); }
      choices.sort((a, b) => a.open - b.open || a.far - b.far); spot = choices.find(choice => (core.route(place, scenario.player, choice)?.length ?? 999) < Math.max(14, scenario.time * 1.6)) || choices[0] || goal; steps.push('Hold ' + letter + ' from ' + place.roomAt(spot.x, spot.z) + ', about ' + Math.round(gap(spot, goal)) + ' m from ' + (holding ? 'the charge' : 'the plant spot') + '. It is the angle they can check from the fewest places.');
      steps.push(holding ? 'Let them come. Shoot when you hear the defuse start, because they cannot shoot back while they work.' : 'Let them walk in. Take the first one, then move before the next one swings.');
      steps.push(holding ? 'You do not need every kill: a full defuse takes ' + DEFUSE + ' s, so with less than that left you only have to stay alive.' : 'Time is on your side. You never have to chase.');
    } else {
      const spare = Math.floor(scenario.time - walk.length / RUN - (scenario.planted ? defuse : PLANT)); if (leg) steps.push('Pick up the charge in ' + place.roomAt(scenario.dropped.x, scenario.dropped.z) + '.'); steps.push('Go ' + through(walk.points).join(', ') + '. Run at first, then walk the last 15 m so they do not hear you.');
      if (scenario.tactic !== 'open') steps.push(count > 1 ? 'Fight them one at a time: ' + order.map(item => item.room).filter((room, i, list) => list.indexOf(room) === i).join(', then ') + '.' : 'Clear ' + order[0].room + ' before you touch anything else.'); steps.push('You had ' + scenario.time + ' s: about ' + Math.round(walk.length / RUN) + ' to get there and ' + (scenario.planted ? defuse + ' to defuse' : PLANT + ' to plant') + ', which leaves ' + spare + ' s to fight.');
    }
    const order2 = holding || waiting ? ['sensor', 'watch', 'trap', 'cover', 'slow', 'smoke', 'wall', 'grenade', 'flash', 'heal'] : ['reveal', 'sweep', 'flash', 'smoke', 'stun', 'hologram', 'wall', 'grenade', 'dash', 'armour', 'heal', 'cover', 'spring'], best = order2.map(kind => agent.utility.find(item => item.kind === kind)).filter(Boolean).slice(0, 2); best.forEach(item => steps.push('Use ' + item.name + ' ' + TIPS[item.kind] + '.'));
    if (known) steps.unshift(known.read); return { steps, spot, did: known?.did || '', route: (leg ? null : core.route(place, scenario.player, spot)?.points) || walk.points };
  };
  // Won or lost, say plainly what went well, what did not, and what the better play was.
  const verdict = game => {
    const { track, scenario, player, agent } = game, won = game.state === 'won', good = [], bad = [], add = (list, weight, text) => list.push({ weight, text }), count = scenario.enemies.length, accuracy = track.shots ? track.hits / track.shots : 0, death = track.death, worked = track.used.filter(item => item.worked), wasted = track.used.filter(item => !item.worked);
    if (death) { if (death.working) add(bad, 30, 'You were hit while ' + (scenario.side === 'attack' ? 'planting' : 'defusing') + '. Stop as soon as you hear them, then finish it.'); if (death.seers > 1) add(bad, 28, death.seers + ' of them could see you when you died. Use cover so only one can.'); if (death.reloading) add(bad, 22, 'You were reloading in the open.'); if (death.running) add(bad, 18, 'You were running when they shot you, so you could not shoot back straight.'); if (death.blind) add(bad, 16, 'You were blinded by your own flash.'); if (death.unseen) add(bad, 16, 'The shot came from the side. That corner was not cleared.'); if (!bad.length) add(bad, 10, 'You lost a straight duel at ' + Math.round(death.far) + ' m. Pre-aim head height before you swing.'); }
    if (!won && !death) add(bad, 30, scenario.side === 'attack' && !scenario.planted && !game.planted ? 'You ran out of time before planting. Go earlier, even without a kill.' : scenario.side === 'defend' ? 'A defuse takes ' + DEFUSE + ' s, so you had to start it with at least that much left.' : 'They got a full defuse. Peek as soon as you hear it start.');
    if (track.exposed > 1) add(bad, Math.min(20, track.exposed * 6), 'Two or more could shoot you at once for ' + track.exposed.toFixed(1) + ' s.'); else if (count > 1 && track.kills.length > 1) add(good, 10, 'You kept every fight one at a time.'); if (track.noisy > 5) add(bad, 9, 'You ran close to them, so they heard you coming. Walk the last 15 m.'); else if (track.kills.length && track.noisy < 3) add(good, 6, 'You stayed quiet on the way in.');
    if (track.behind) add(good, 7, track.behind > 1 ? 'You got behind ' + track.behind + ' of them with the knife.' : 'You got behind one of them with the knife.'); if (track.openReload > .4 && !death?.reloading) add(bad, 8, 'You reloaded while someone could see you.'); if (track.shots > 8 && accuracy < .22) add(bad, 8, Math.round(accuracy * 100) + '% of your shots hit. Stop moving before you fire, and use shorter bursts.'); else if (track.shots > 2 && accuracy > .4) add(good, 6, Math.round(accuracy * 100) + '% of your shots hit.'); if (track.heads > 1 || (track.heads && count === 1)) add(good, 4, track.heads + (track.heads > 1 ? ' headshots.' : ' headshot.'));
    if (!track.used.length && count > 1) add(bad, 10, 'You never used your utility. ' + agent.name + ' had ' + agent.utility.map(item => item.name).join(', ') + '.'); worked.slice(0, 2).forEach(item => { if (!['dash', 'leap'].includes(item.kind)) add(good, 5, item.name + ' did its job.'); }); if (wasted.length) add(bad, 6, wasted[0].name + ' did not catch anyone.');
    if (won && track.work && track.work.alive > 1) add(bad, 12, 'You ' + (scenario.side === 'attack' ? 'planted' : 'defused') + ' with ' + track.work.alive + ' still alive. It worked, but it was a gamble.'); if (won && scenario.side === 'defend' && scenario.planted && game.left < 1.5) add(bad, 6, 'You finished with ' + game.left.toFixed(1) + ' s left. Start the defuse sooner.'); if (won && player.hp > 70) add(good, 5, 'You finished on ' + Math.round(player.hp) + ' health.');
    bad.sort((a, b) => b.weight - a.weight); good.sort((a, b) => b.weight - a.weight); const best = won && bad.reduce((sum, item) => sum + item.weight, 0) < 14;
    return { won, best, headline: best ? 'That was the best way to play it.' : won ? 'You won, but there was a safer way.' : 'Here is what would have won it.', good: good.slice(0, 3).map(item => item.text), bad: bad.slice(0, 3).map(item => item.text), ...plan(scenario, agent.id) };
  };
  const api = Object.freeze({ create, plan, verdict, LEVELS, THROW, KNIFE, facing, turn });
  if (node) module.exports = api; else scope.KixotScenGame = api;
})(globalThis);
