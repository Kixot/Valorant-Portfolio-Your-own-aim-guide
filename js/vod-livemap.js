// The live board: the map beside the video, with everyone moving on it as the video plays.
(() => {
  'use strict';
  const core = window.KixotVodCore, fx = window.KixotVodFx, live = window.KixotVodLive, UNIT = 10000, ART = 'assets/valorant/board/', $ = id => document.getElementById(id), NS = 'http://www.w3.org/2000/svg';
  const element = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; };
  const vector = (tag, attributes) => { const node = document.createElementNS(NS, tag); for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value); return node; };
  const art = name => { const node = new Image(); node.alt = ''; node.draggable = false; node.decoding = 'async'; node.src = ART + name + '.webp'; return node; };
  const nameOf = id => core.AGENTS.find(agent => agent.id === id)?.name || 'Agent', spanOf = id => core.MAPS.find(map => map.id === id)?.span || 155, long = path => path.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - path[i][0], y - path[i][1]), 0);

  const create = ({ jump }) => {
    const field = $('liveField'), sheet = $('liveMap'), ground = $('liveGround'), folk = $('liveFolk'), trails = $('liveTrails'), picture = $('livePicture'), sites = $('liveSites'), feed = $('liveFeed'), status = $('liveStatus');
    let map = '', size = 0, floor = null, people = new Map(), things = new Map(), sparks = new Map(), fed = '', last = 0, spike = null;
    const lay = () => { size = Math.max(120, Math.floor(Math.min(field.clientWidth, field.clientHeight) - 16)); sheet.style.width = sheet.style.height = size + 'px'; sheet.style.setProperty('--token', Math.max(18, Math.min(30, size / 23)).toFixed(1) + 'px'); };
    new ResizeObserver(() => { if (field.clientWidth) lay(); }).observe(field);
    const wipe = () => { for (const list of [people, things, sparks]) { for (const item of list.values()) item.node.remove(); list.clear(); } trails.replaceChildren(); spike?.remove(); spike = null; fed = ''; feed.replaceChildren(); };
    // The floor of the map, small, to know whether a wall stands between two places.
    const readFloor = () => { try { const n = 128, canvas = document.createElement('canvas'), pen = canvas.getContext('2d', { willReadFrequently: true }); canvas.width = canvas.height = n; pen.drawImage(picture, 0, 0, n, n); const data = pen.getImageData(0, 0, n, n).data; floor = new Uint8Array(n * n); for (let i = 0; i < floor.length; i++) floor[i] = data[i * 4 + 3] > 110 ? 1 : 0; } catch { floor = null; } };
    picture.addEventListener('load', () => { picture.hidden = false; readFloor(); });
    const open = (a, b) => { if (!floor) return true; let shut = 0; const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / UNIT * 128); for (let i = 2; i < steps - 1; i++) { const x = Math.floor((a.x + (b.x - a.x) * i / steps) / UNIT * 128), y = Math.floor((a.y + (b.y - a.y) * i / steps) / UNIT * 128); if (!floor[y * 128 + x] && ++shut > 1) return false; } return true; };
    const setMap = id => { if (id === map) return; map = id; wipe(); picture.hidden = true; floor = null; picture.src = ART + 'map-' + id + '.webp'; sites.replaceChildren(...(core.MAPS.find(item => item.id === id)?.sites || []).map(({ letter, x, y }) => { const node = element('span', '', letter); node.style.left = x + '%'; node.style.top = y + '%'; return node; })); lay(); };
    const put = (node, x, y, more = '') => { node.style.transform = `translate(${(x / UNIT * size).toFixed(1)}px, ${(y / UNIT * size).toFixed(1)}px)${more}`; };
    // What is gone fades out for a moment before it is taken away.
    const sweep = (list, now) => { for (const [key, item] of list) if (item.now !== now && !item.gone) { item.gone = true; item.node.classList.add('is-gone'); const { node } = item; list.delete(key); setTimeout(() => node.remove(), 260); } };

    const person = id => {
      const node = element('div', 'mover'), cone = element('i', 'mover__cone'), body = element('div', 'mover__body'), face = element('span', 'mover__face', core.AGENTS.find(agent => agent.id === id)?.short || '?'), image = art('agent-' + id); image.addEventListener('load', () => face.replaceChildren(image)); body.append(face, element('em', 'mover__eye')); node.append(cone, body); folk.append(node); return { node, cone, body, x: null, y: null, look: null };
    };
    const drawPeople = (state, now, time, calm) => {
      const size2 = [...state.people].sort((a, b) => (a.side === 'me') - (b.side === 'me'));
      for (const item of size2) {
        const key = (item.side === 'foe' ? 'foe.' : '') + item.id + '.' + item.life + (item.leg ? '/' + item.leg : ''); let mover = people.get(key); if (!mover) people.set(key, mover = person(item.id)); mover.now = now; mover.id = item.id; mover.foe = item.side === 'foe';
        // Small corrections are eased into. After a jump in the video, or a teleport, everyone is simply there.
        const far = mover.x === null ? Infinity : Math.hypot(item.x - mover.x, item.y - mover.y), ease = far > UNIT * .09 || !calm ? 1 : 1 - Math.exp(-calm / 70); mover.x = mover.x === null ? item.x : mover.x + (item.x - mover.x) * ease; mover.y = mover.y === null ? item.y : mover.y + (item.y - mover.y) * ease;
        const old = item.side === 'foe' ? Math.max(0, item.age || 0) : 0, fade = item.dead ? Math.max(.25, 1 - item.age / 3) : Math.max(.3, 1 - old / 2.6); put(mover.node, mover.x, mover.y); mover.node.dataset.side = item.side; mover.node.style.opacity = fade.toFixed(2); mover.node.classList.toggle('is-dead', !!item.dead); mover.node.classList.toggle('is-blind', !!item.flashed);
        const seen = item.look !== undefined && !item.dead; mover.cone.style.opacity = seen ? '' : '0'; if (seen) { const turn = mover.look === null ? 0 : ((item.look - mover.look) % 360 + 540) % 360 - 180; mover.look = mover.look === null || !calm ? item.look : mover.look + turn * (1 - Math.exp(-calm / 90)); mover.cone.style.transform = `rotate(${mover.look.toFixed(1)}deg)`; }
      }
      // Two agents on one spot step aside just enough to both show.
      const list = [...people.values()].filter(item => item.now === now), room = parseFloat(sheet.style.getPropertyValue('--token')) * .56; const shifts = list.map(item => ({ x: item.x / UNIT * size, y: item.y / UNIT * size, a: item.a, b: item.b })); live.aside(shifts, room, calm); list.forEach((item, i) => { item.a = shifts[i].a; item.b = shifts[i].b; });
      for (const item of list) item.body.style.transform = `translate(calc(-50% + ${item.a.toFixed(1)}px), calc(-50% + ${item.b.toFixed(1)}px))`; sweep(people, now);
      if (state.spike) { if (!spike) { spike = element('div', 'mover mover--spike'); const icon = new Image(); icon.alt = ''; icon.draggable = false; icon.src = ART + 'spike.svg'; spike.append(icon); folk.append(spike); } const holder = state.spike.by && list.find(item => item.id === state.spike.by && !item.foe); put(spike, holder ? holder.x : state.spike.x, holder ? holder.y : state.spike.y, holder ? ` translate(${holder.a.toFixed(1)}px, ${holder.b.toFixed(1)}px)` : ''); spike.classList.toggle('is-carried', !!holder); const look = ART + 'spike' + ({ planting: '-set', planted: '-set', defusing: '-defuse' }[state.spike.state] || '') + '.svg'; if (spike.look !== look) { spike.look = look; spike.dataset.state = state.spike.state || ''; spike.title = { planting: 'Planting', planted: 'Planted', defusing: 'Defusing' }[state.spike.state] || 'Spike'; spike.firstChild.src = look; } } else if (spike) { spike.remove(); spike = null; }
    };
    // Utility, exactly as large and as long as it is on the map, in the colour of whoever used it.
    const drawTools = (state, now) => {
      for (const item of state.tools) {
        // Drawn once and left alone. It is only drawn again when more of it turns out to be there.
        const ability = core.abilityOf(item.what); if (item.what === 'door') { let thing = things.get(item.key); if (!thing) { const node = element('div', 'thing thing--door'), picture = new Image(); picture.alt = ''; picture.draggable = false; picture.src = ART + 'door.svg'; node.title = 'Door turning'; node.append(picture); ground.append(node); things.set(item.key, thing = { node, sketch: '' }); } thing.now = now; put(thing.node, item.x, item.y); continue; }
        if (!ability) continue; const span = spanOf(map), name = item.side + item.key; let thing = things.get(name); const shape = !item.fly && (item.path || (ability.shape && !['line', 'bar'].includes(ability.shape))), sketch = item.path ? item.path.join() : '';
        if (!thing || thing.sketch !== sketch) {
          thing?.node.remove(); const node = element('div', 'thing' + (ability.shape === 'smoke' ? ' thing--smoke' : '')); node.dataset.side = item.side; node.style.setProperty('--tone', fx.toneOf(ability, item.side === 'foe'));
          if (shape) { const made = fx.make(ability, { foe: item.side === 'foe', ...(item.path ? { path: item.path.map(point => point.map(value => value / UNIT * span)) } : {}) }), hold = element('div', 'thing__shape'); hold.append(made.node); hold.style.width = made.w / span * 100 + 'cqw'; hold.style.height = made.h / span * 100 + 'cqw'; hold.style.left = -made.x / span * 100 + 'cqw'; hold.style.top = -made.y / span * 100 + 'cqw'; hold.style.transformOrigin = made.x / made.w * 100 + '% ' + made.y / made.h * 100 + '%'; node.append(hold); node.hold = hold; }
          if ((item.fly || !(ability.shape === 'smoke' && fx.pictureOf(ability))) && !(shape && fx.badged(ability) && !item.path)) { const token = element('span', 'thing__icon'); token.append(art('util-' + item.what.replace('.', '-'))); node.append(token); }
          node.style.setProperty('--late', thing ? '0s' : ''); if (thing) node.classList.add('is-kept'); ground.append(node); things.set(name, thing = { node, sketch });
        }
        thing.now = now; put(thing.node, item.x, item.y);
        // What points somewhere points away from whoever used it.
        if (thing.node.hold && !item.path && !['smoke', 'circle'].includes(ability.shape)) thing.node.hold.style.rotate = (item.turn ?? 270) + 'deg';
      } sweep(things, now);
    };
    // A cast shows as a pulse with the ability's icon on whoever used it. A flash lights up what is in front of them.
    const drawCasts = (state, now) => {
      for (const cast of state.casts) {
        if (cast.x === undefined) continue; const key = cast.side + cast.what + cast.t.toFixed(1); let spark = sparks.get(key); if (!spark) { const node = element('div', 'castmark' + (cast.flash ? ' castmark--flash' : '') + (cast.slot === 3 ? ' castmark--ult' : '')); node.style.setProperty('--tone', fx.toneOf(core.abilityOf(cast.what) || {}, cast.side === 'foe')); if (cast.flash) node.append(element('i', 'castmark__light' + (cast.at ? ' castmark__light--round' : ''))); const token = element('span', 'castmark__icon'); token.append(art('util-' + cast.what.replace('.', '-'))); node.append(element('i', 'castmark__ring'), token); folk.append(node); sparks.set(key, spark = { node }); }
        const who = state.people.find(item => item.id === cast.id && (item.side === 'foe') === (cast.side === 'foe')), spot = cast.flash && cast.at ? cast.at : who || cast; spark.now = now; put(spark.node, spot.x, spot.y); if (cast.flash) spark.node.style.setProperty('--turn', (cast.look ?? who?.look ?? 270) + 'deg');
      } sweep(sparks, now);
    };
    // The last seconds of everyone's way, as a fine line that fades out behind them.
    const drawTrails = (story, time) => {
      const wanted = story.people.filter(item => item.side === 'team' && live.during(item, time)); while (trails.children.length < wanted.length) trails.append(vector('polyline', { class: 'trail' })); while (trails.children.length > wanted.length) trails.lastChild.remove();
      wanted.forEach((item, i) => { const points = item.way.filter(spot => spot.t > time - 3 && spot.t < time), end = live.spotAt(item.way, time, 60); if (end) points.push(end); const from = points.findLastIndex(spot => spot.leap); trails.children[i].setAttribute('points', points.slice(Math.max(0, from)).map(spot => (spot.x / 100).toFixed(2) + ',' + (spot.y / 100).toFixed(2)).join(' ')); });
    };
    // What just happened, newest first. A click goes back to it.
    const drawFeed = (story, time) => {
      const all = [...story.casts.map(cast => ({ t: cast.t, what: cast.what, side: cast.side })), ...story.people.filter(item => item.dead !== null).map(item => ({ t: item.dead, dead: item.id, side: item.side }))].filter(item => item.t <= time && item.t > time - 25).sort((a, b) => b.t - a.t).slice(0, 4), key = all.map(item => item.t.toFixed(1) + (item.what || item.dead)).join(); if (key === fed) return; fed = key;
      feed.replaceChildren(...all.map(item => { const ability = core.abilityOf(item.what), who = item.dead || ability?.agent, node = element('button', 'news'); node.type = 'button'; node.dataset.side = item.side; node.title = 'Go to ' + core.stamp(item.t); const face = element('span', 'news__pic'); face.append(art('agent-' + who)); node.append(face, element('b', '', nameOf(who)), element('span', 'news__what', item.dead ? 'died' : ability?.name || ''), element('time', '', core.stamp(item.t))); node.addEventListener('click', () => jump(Math.max(0, item.t - 1))); return node; }));
    };
    return {
      // `calm` is how many milliseconds passed since the last picture, or 0 right after a jump.
      draw(story, time) {
        const now = performance.now(), passed = now - last; last = now; const calm = passed < 400 ? passed : 0; if (!size) lay(); setMap(story.map); const state = live.at(story, time, open); sheet.classList.toggle('is-blind', !!state.blind); drawTools(state, now); drawPeople(state, now, time, calm); drawCasts(state, now); drawTrails(story, time); drawFeed(story, time);
      },
      say(text) { if (status.textContent !== text) status.textContent = text; status.hidden = !text; }, stale(on) { sheet.classList.toggle('is-stale', on); }, wipe() { wipe(); map = ''; picture.hidden = true; sites.replaceChildren(); }, lay
    };
  };
  window.KixotVodLiveMap = Object.freeze({ create });
})();
