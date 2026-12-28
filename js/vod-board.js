// The board behind a mistake: a map from above with everyone on it, to move around and
// draw on. It starts from the minimap in the recording.
(() => {
  'use strict';
  const core = window.KixotVodCore, ink = window.KixotVodDraw, fx = window.KixotVodFx, $ = id => document.getElementById(id);
  const UNIT = 10000, SIDES = [['me', 'Me'], ['team', 'My team'], ['foe', 'Enemy']];
  const clamp = value => Math.round(Math.min(UNIT, Math.max(0, value)));
  const element = (tag, text, className) => { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; if (className) node.className = className; return node; };
  const icon = name => { const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), use = document.createElementNS('http://www.w3.org/2000/svg', 'use'); svg.setAttribute('class', 'ico'); svg.setAttribute('aria-hidden', 'true'); use.setAttribute('href', '#i-' + name); svg.appendChild(use); return svg; };
  const small = { gadget: 'Utility', door: 'Door turning' }, agentOf = id => core.AGENTS.find(agent => agent.id === id), toolOf = id => core.UTILITY.find(item => item.id === id);
  const nameOf = token => token.kind === 'spike' ? 'Spike' : token.kind === 'utility' ? (core.abilityOf(token.what) || toolOf(token.what))?.name || small[token.what] || small.gadget : agentOf(token.what)?.name || 'Agent';

  // Until a picture has loaded, and if it cannot, an agent shows initials and an ability its kind.
  const ART = 'assets/valorant/board/', painted = (node, name) => { const picture = new Image(); picture.alt = ''; picture.draggable = false; picture.decoding = 'async'; picture.addEventListener('load', () => node.replaceChildren(picture)); picture.src = ART + name + '.webp'; return node; };
  const bomb = (state = '') => { const picture = new Image(); picture.alt = ''; picture.draggable = false; picture.className = 'bomb'; picture.src = ART + 'spike' + ({ planting: '-set', planted: '-set', defusing: '-defuse' }[state] || '') + '.svg'; return picture; };
  const face = id => { const agent = agentOf(id), node = element('span', agent ? agent.short : '?', 'face'); return agent ? painted(node, 'agent-' + id) : node; };
  const door = () => { const picture = new Image(); picture.alt = ''; picture.draggable = false; picture.className = 'doorway'; picture.src = ART + 'door.svg'; return picture; };
  const glyph = what => { if (what === 'door') return door(); const ability = core.abilityOf(what), node = element('span', undefined, 'glyph'); node.append(icon('u-' + (ability ? ability.icon : what))); return ability ? painted(node, 'util-' + what.replace('.', '-')) : node; };


  const create = ({ uid, prefs, savePrefs, inkButtons, change, closed, capture, held = () => false, play }) => {
    const root = $('board'), field = $('boardField'), sheet = $('boardMap'), tokens = $('boardTokens'), picture = $('boardPicture'), bench = $('boardBench');
    let beside = false, board = null, tool = 'pointer', side = 'me', armed = null, chosen = null, past = [], future = [], drag = null, turn = 0;
    const blank = () => ({ map: prefs.map, tokens: [], happened: [] }), find = id => board.tokens.find(token => token.id === id);
    const say = text => { $('boardStatus').textContent = text; };
    const filled = () => !!(board.tokens.length || board.happened.length);
    // Every change replaces the board, so going back is one step however big the change was.
    const put = (next, step = true) => { if (step) { past.push(board); if (past.length > 100) past.shift(); future = []; } board = { ...board, ...next }; render(); change(filled() ? board : null); };
    // Saves what is on it now, even when nothing was changed by hand.
    const keep = () => { if (!filled()) return false; change(board); return true; };
    const travel = (from, to) => { const next = from.pop(); if (!next) return; to.push(board); board = next; chosen = find(chosen) ? chosen : null; render(); change(filled() ? board : null); };

    const strokes = ink.create({ canvas: $('boardInk'), holder: sheet, uid, items: () => board?.happened || [], time: () => 0, playing: () => false, shown() {},
      begin() { if (board.happened.length >= core.MOST_STROKES) { say('That is a lot of drawing. Erase some first.'); return false; } return true; }, change: next => put({ happened: next }) });

    /* ---------- tokens ---------- */
    const smoky = token => token.kind === 'utility' && core.abilityOf(token.what)?.shape === 'smoke';
    const CLOSE = 7, tight = token => { const ability = token.kind === 'utility' && core.abilityOf(token.what); return !!ability && (ability.shape === 'circle' || ability.shape === 'smoke') && ability.size <= CLOSE; };
    const place = (node, { x, y }) => { node.style.left = x / 100 + '%'; node.style.top = y / 100 + '%'; };
    const tokenNode = token => {
      const node = element('button', undefined, 'token token--' + token.kind + (smoky(token) ? ' token--smoke' + (fx.pictureOf(core.abilityOf(token.what)) ? '' : ' is-plain') : '')); node.type = 'button'; node.dataset.id = token.id; node.dataset.side = token.side || 'none'; if (token.kind === 'utility') { const ability = core.abilityOf(token.what); if (ability) node.style.setProperty('--tone', fx.toneOf(ability, token.side === 'foe')); if (smoky(token)) node.style.setProperty('--wide', ability.size * 200 / spanOf(board.map) + '%'); } node.setAttribute('aria-pressed', String(token.id === chosen));
      const who = token.side === 'me' ? 'Me, ' : token.side === 'foe' ? 'Enemy ' : ''; node.setAttribute('aria-label', who + nameOf(token)); node.title = nameOf(token);
      node.append(token.kind === 'agent' ? face(token.what) : token.kind === 'spike' ? bomb(token.state) : glyph(token.what)); if (token.side === 'me') node.append(element('b', 'me')); if (token.what === 'door') node.classList.add('token--door'); place(node, token); if (token.kind === 'utility' && fx.badged(core.abilityOf(token.what) || {})) node.classList.add('token--point'); return node;
    };
    // What an ability covers, to the scale of the map. Circles, bars and crosses sit around the icon, the rest starts at it.
    const START = { lane: 1, line: 1, cone: 1 }, covers = token => core.abilityOf(token.what)?.shape, traced = token => !!token.path && !!covers(token), long = token => token.size ? token.size / 10 : core.abilityOf(token.what).size;
    const reshape = (node, token) => {
      const span = spanOf(board.map), size = traced(token) ? 0 : long(token), key = [token.what, size, span, token.side, token.path].join(); let art = node.art;
      if (!art || art.key !== key) { art = node.art = { key, ...fx.make(core.abilityOf(token.what), { foe: token.side === 'foe', ...(traced(token) ? { path: token.path.map(point => point.map(value => value / UNIT * span)) } : { long: size }) }) }; node.replaceChildren(art.node); }
      const x = art.x / art.w * 100, y = art.y / art.h * 100; node.style.width = art.w / span * 100 + '%'; node.style.height = art.h / span * 100 + '%'; node.style.left = token.x / 100 + '%'; node.style.top = token.y / 100 + '%'; node.style.transformOrigin = x + '% ' + y + '%'; node.style.transform = 'translate(-' + x + '%, -' + y + '%) rotate(' + (traced(token) ? 0 : token.turn || 0) + 'deg)';
      const emblem = node.querySelector('.emblem'); if (emblem) { emblem.dataset.id = token.id; emblem.setAttribute('transform', 'rotate(' + -(token.turn || 0) + ' ' + emblem.dataset.x + ' ' + emblem.dataset.y + ')'); } // the icon stays upright
    };
    const shapeNode = token => { const node = element('span', undefined, 'shape'); node.dataset.side = token.side; node.dataset.shape = token.id; reshape(node, token); return node; };
    // The handle turns what points somewhere. Only utility that can be shorter in the game changes length.
    const turns = token => { const shape = covers(token); return !!shape && !traced(token) && shape !== 'circle' && shape !== 'smoke'; }, end = token => { const reach = Math.min(long(token) / (START[covers(token)] ? 1 : 2), covers(token) === 'cross' ? 5 : 26) / spanOf(board.map) * UNIT, whole = core.abilityOf(token.what).least ? long(token) / spanOf(board.map) * UNIT : Math.max(420, reach), angle = (token.turn || 0) * Math.PI / 180; return { x: token.x + Math.cos(angle) * whole, y: token.y + Math.sin(angle) * whole }; };
    // Walls that bend have two more handles between their ends.
    const bends = token => !!covers(token) && core.abilityOf(token.what).bends, knots = token => { if (token.path) return fx.rope(token.path); const angle = (token.turn || 0) * Math.PI / 180, whole = long(token) / spanOf(board.map) * UNIT; return fx.rope([[0, 0], [Math.cos(angle) * whole, Math.sin(angle) * whole]]); };
    const grips = token => bends(token) ? fx.knotsOf(knots(token)).slice(1).map(([x, y]) => ({ x: token.x + x, y: token.y + y })) : turns(token) ? [end(token)] : [];
    const gripNodes = token => grips(token).map((at, i, all) => { const node = element('span', undefined, 'grip' + (i < all.length - 1 ? ' grip--mid' : '')); node.dataset.knot = i + 1; node.title = i < all.length - 1 ? 'Drag to bend' : core.abilityOf(token.what).least || bends(token) ? 'Drag to turn and set the length' : 'Drag to turn'; place(node, at); return node; });
    const straighten = token => { const [x, y] = token.path.at(-1), { path, ...rest } = token; put({ tokens: board.tokens.map(item => item.id === token.id ? { ...rest, turn: (Math.round(Math.atan2(y, x) * 180 / Math.PI) + 360) % 360, ...(core.abilityOf(token.what).least ? { size: Math.round(Math.min(core.abilityOf(token.what).size, Math.max(core.abilityOf(token.what).least, Math.hypot(x, y) / UNIT * spanOf(board.map))) * 10) } : {}) } : item) }); };
    const move = (token, node) => { place(node, token); const shape = tokens.querySelector('[data-shape="' + token.id + '"]'); if (shape) { reshape(shape, token); if (token.id === chosen) { const spots = grips(token); tokens.querySelectorAll('.grip').forEach((grip, i) => { if (spots[i]) place(grip, spots[i]); }); } } };
    // Two agents on one spot would hide each other, so they step aside just enough to both show. Their real spots stay saved.
    const nodes = new Map(), spread = () => {
      const size = sheet.clientWidth, near = parseFloat(sheet.style.getPropertyValue('--near')) || 1, items = board.tokens.map(token => ({ token, node: nodes.get(token.id), x: token.x / UNIT * size, y: token.y / UNIT * size, still: smoky(token), r: (token.kind === 'agent' ? 13.5 : tight(token) ? 7 : 11) * near })).filter(item => item.node && !item.still); items.forEach(item => { item.a = item.x; item.b = item.y; });
      for (let round = 0; round < 24; round++) { let calm = true; for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) { const one = items[i], two = items[j], both = one.token.kind === 'agent' && two.token.kind === 'agent', room = (one.r + two.r) * (both ? .62 : .5); let dx = two.a - one.a, dy = two.b - one.b, far = Math.hypot(dx, dy); if (far >= room) continue; if (far < .5) { dx = Math.cos(i * 2.4 + j); dy = Math.sin(i * 2.4 + j); far = 1; } calm = false; const push = (room - far) / far * .52, a = both || one.token.kind !== 'agent' ? 1 : .25, b = both || two.token.kind !== 'agent' ? 1 : .25, all = a + b; one.a -= dx * push * a / all; one.b -= dy * push * a / all; two.a += dx * push * b / all; two.b += dy * push * b / all; } if (calm) break; }
      items.forEach(item => { item.node.off = [item.a - item.x, item.b - item.y]; item.node.style.setProperty('--dx', item.node.off[0].toFixed(1) + 'px'); item.node.style.setProperty('--dy', item.node.off[1].toFixed(1) + 'px'); });
    };
    const renderTokens = () => {
      const focus = document.activeElement?.closest?.('.token')?.dataset.id; const held = find(chosen); nodes.clear(); tokens.replaceChildren(...board.tokens.filter(token => token.kind === 'utility' && covers(token)).map(shapeNode), ...board.tokens.map(token => { const node = tokenNode(token); nodes.set(token.id, node); return node; }), ...(held?.kind === 'utility' && tool === 'pointer' ? gripNodes(held) : [])); if (focus) tokens.querySelector('[data-id="' + focus + '"]')?.focus({ preventScroll: true });
      spread(); const token = find(chosen), bar = $('tokenBar'); bar.hidden = !token || tool !== 'pointer'; if (bar.hidden) return;
      const sides = token.kind === 'agent' ? SIDES : token.kind === 'utility' && token.what !== 'door' ? SIDES.slice(1) : [];
      bar.replaceChildren(element('b', token.kind === 'agent' && !token.what ? 'Who is this? Pick them below' : nameOf(token)), ...sides.map(([id, label]) => { const node = element('button', label, 'seg__btn'); node.type = 'button'; node.setAttribute('aria-pressed', String(token.side === id)); node.addEventListener('click', () => setSide(token, id)); return node; }));
      if (token.path && bends(token)) { const node = element('button', 'Straight', 'seg__btn'); node.type = 'button'; node.title = 'Make it straight'; node.addEventListener('click', () => straighten(token)); bar.append(node); }
      const bin = element('button', undefined, 'ink-btn'); bin.type = 'button'; bin.title = 'Remove (Delete)'; bin.setAttribute('aria-label', 'Remove ' + nameOf(token)); bin.append(icon('trash')); bin.addEventListener('click', () => removeToken(token.id)); bar.append(bin);
    };
    const enemy = token => token.side === 'foe', squad = (list, foe) => list.filter(token => token.kind === 'agent' && enemy(token) === foe).length;
    // One me, one spike, five a side. The same agent on the same side moves instead of appearing twice.
    const settle = (list, added) => list.map(token => token !== added && added.side === 'me' && token.side === 'me' ? { ...token, side: 'team' } : token);
    const room = (list, token) => { if (token.kind === 'agent' && squad(list, enemy(token)) > core.SQUAD) { say('Five a side is the most.'); return false; } if (token.kind === 'utility' && list.filter(item => item.kind === 'utility').length > core.MOST_UTILITY) { say('That is all the utility that fits.'); return false; } return true; };
    const setSide = (token, to) => { if (token.side === to) return; const next = { ...token, side: to }, list = settle(board.tokens.map(item => item.id === token.id ? next : item), next); if (room(list, next)) put({ tokens: list }); };
    const removeToken = id => { chosen = null; put({ tokens: board.tokens.filter(token => token.id !== id) }); root.focus({ preventScroll: true }); };
    const addToken = (what, x, y) => {
      const token = { id: uid(), ...what, x: clamp(x), y: clamp(y) }, same = board.tokens.find(item => item.kind === token.kind && (token.kind === 'spike' || (token.kind === 'agent' && item.what === token.what && enemy(item) === enemy(token))));
      const list = same ? board.tokens.map(item => item.id === same.id ? { ...item, x: token.x, y: token.y, ...(token.side === 'me' ? { side: 'me' } : {}) } : item) : [...board.tokens, token], added = list.find(item => item.id === (same || token).id), next = settle(list, added);
      if (!room(next, added)) return; chosen = added.id; armed = null; if (added.kind === 'agent') side = added.side; put({ tokens: next }); say('');
    };
    const make = item => item.kind === 'spike' ? { kind: 'spike' } : item.kind === 'agent' ? { kind: 'agent', what: item.what, side: side === 'me' && board.tokens.some(token => token.side === 'me' && token.what !== item.what) ? 'team' : side } : { kind: 'utility', what: item.what, side: side === 'foe' ? 'foe' : 'team', ...(core.abilityOf(item.what)?.shape ? { turn: core.abilityOf(item.what).shape === 'bar' ? 0 : 270 } : {}) };

    /* ---------- agents along the bottom, their utility on the right ---------- */
    const shelf = []; let kit = null;
    const seat = (item, label, ...inside) => {
      const node = element('button', undefined, 'seat seat--' + item.kind); node.type = 'button'; node.title = label; node.setAttribute('aria-label', label); node.append(...inside); shelf.push({ node, item });
      node.addEventListener('pointerdown', event => { if (event.button || event.pointerType === 'touch') return; event.preventDefault(); if (item.kind === 'agent') { showKit(item.what); renderBench(); } drag = { from: 'bench', id: event.pointerId, item, x: event.clientX, y: event.clientY, node }; });
      node.addEventListener('click', () => pickSeat(item)); return node;
    };
    // A token read from the video may not know who it is. With it selected, a click on an agent or ability names it.
    const pickSeat = item => {
      const token = find(chosen); setTool('pointer'); if (item.kind === 'agent') showKit(item.what);
      if (token && token.kind === item.kind && ((item.kind === 'agent' && !token.what) || (item.kind === 'utility' && token.what === 'gadget'))) {
        const { kind, side: _, ...named } = make(item); put({ tokens: board.tokens.filter(other => !(item.kind === 'agent' && other.id !== token.id && other.what === item.what && other.kind === 'agent' && enemy(other) === enemy(token))).map(other => other.id === token.id ? { ...other, ...named } : other) }); return;
      }
      armed = armed && armed.kind === item.kind && armed.what === item.what ? null : item; chosen = null; renderBench(); renderTokens(); say(armed ? 'Click the map to place it, or drag it there.' : '');
    };
    const sideRow = element('div', undefined, 'seg seg--side'); sideRow.setAttribute('role', 'group'); sideRow.setAttribute('aria-label', 'Side'); SIDES.forEach(([id, label]) => { const node = element('button', label, 'seg__btn'); node.type = 'button'; node.dataset.side = id; node.addEventListener('click', () => { side = id; renderBench(); }); sideRow.append(node); });
    const crew = element('div', undefined, 'bench__agents'); crew.append(...core.AGENTS.map(agent => seat({ kind: 'agent', what: agent.id }, agent.name, element('span', agent.short, 'face'), element('span', agent.name, 'seat__name'))));
    bench.append(sideRow, crew, seat({ kind: 'spike' }, 'Spike', bomb(), element('span', 'Spike', 'seat__name')));
    const kitHost = $('boardKit'), showKit = id => {
      if (kit === id || !core.KITS[id]) return; kit = id; const agent = agentOf(id), head = element('div', undefined, 'kit__head'); for (let i = shelf.length; i--;) if (shelf[i].item.kind === 'utility') shelf.splice(i, 1);
      head.append(face(id), element('b', agent.name)); kitHost.replaceChildren(head, ...core.KITS[id].map(ability => seat({ kind: 'utility', what: ability.id }, ability.name, glyph(ability.id), element('span', ability.name, 'seat__label')))); prefs.kit = id; savePrefs();
    };
    let dressed = false; const dress = () => { if (dressed) return; dressed = true; shelf.filter(({ item }) => item.kind === 'agent').forEach(({ node, item }) => node.querySelector('.face').replaceWith(face(item.what))); };
    const renderBench = () => {
      [...sideRow.children].forEach(node => node.setAttribute('aria-pressed', String(node.dataset.side === side))); root.dataset.side = side;
      shelf.forEach(({ node, item }) => { node.setAttribute('aria-pressed', String(!!armed && armed.kind === item.kind && armed.what === item.what)); node.classList.toggle('is-kit', item.kind === 'agent' && item.what === kit); node.classList.toggle('is-out', item.kind !== 'utility' && board.tokens.some(token => token.kind === item.kind && token.what === item.what && (item.kind === 'spike' || enemy(token) === (side === 'foe')))); }); sheet.classList.toggle('is-armed', !!armed);
    };

    /* ---------- the map ---------- */
    const select = $('boardMapPick'), plan = $('boardPlan'), group = (label, list) => { const node = document.createElement('optgroup'); node.label = label; list.forEach(map => node.append(new Option(map.name, map.id))); return node; };
    select.append(group('Valorant', core.MAPS.filter(map => !map.own)), group('Kixot', core.MAPS.filter(map => map.own)));
    const mapOf = id => core.MAPS.find(map => map.id === id);
    // Kixot's own maps are drawn from the same plans Scenarios is played on.
    let plans = null; const loadPlans = () => plans ||= new Promise((done, fail) => { if (window.KixotScenMaps) { done(window.KixotScenMaps); return; } const script = document.createElement('script'); script.src = 'js/scen-maps.js'; script.onload = () => done(window.KixotScenMaps); script.onerror = () => { plans = null; fail(new Error('maps')); }; document.head.append(script); });
    const planOf = id => window.KixotScenMaps?.find(map => map.id === id), spanOf = id => { const map = planOf(id); return map ? Math.max(map.w, map.d) + 4 : mapOf(id)?.span || 155; };
    const paintPlan = () => {
      const map = board && planOf(board.map); plan.hidden = !map; if (!map || !plan.clientWidth) return;
      const ratio = Math.min(2, devicePixelRatio || 1, 2800 / plan.clientWidth), size = Math.round(plan.clientWidth * ratio), g = plan.getContext('2d'), scale = size / spanOf(map.id), X = x => size / 2 + (x - map.w / 2) * scale, Z = z => size / 2 + (z - map.d / 2) * scale; plan.width = plan.height = size;
      const sites = Object.entries(map.sites), rooms = (grow, fill) => { for (const [name, x, z, w, d] of map.rooms) { g.fillStyle = fill(name); g.fillRect(X(x - grow), Z(z - grow), (w + grow * 2) * scale, (d + grow * 2) * scale); } };
      rooms(.45, () => '#8d8d8d'); rooms(0, name => sites.some(([, site]) => site === name) ? '#484848' : name === map.attack || name === map.defend ? '#2e2e2e' : '#353535');
      for (const [x, z, w, d, h] of map.crates) { g.fillStyle = h > 1.5 ? '#8a8a8a' : '#646464'; g.fillRect(X(x), Z(z), w * scale, d * scale); g.strokeStyle = 'rgba(0, 0, 0, .45)'; g.lineWidth = ratio; g.strokeRect(X(x), Z(z), w * scale, d * scale); }
      g.textAlign = 'center'; g.textBaseline = 'middle'; const write = (text, name, font, fill) => { const [, x, z, w, d] = map.rooms.find(room => room[0] === name); g.font = font; if (g.measureText(text).width > w * scale - 6 * ratio) return; g.fillStyle = fill; g.fillText(text, X(x + w / 2), Z(z + d / 2)); };
      for (const [name] of map.rooms) if (!sites.some(([, site]) => site === name)) write(name, name, Math.round(11 * ratio) + 'px Consolas, monospace', 'rgba(255, 255, 255, .6)'); for (const [letter, name] of sites) write(letter, name, '700 ' + Math.round(scale * 6) + 'px Consolas, monospace', 'rgba(255, 255, 255, .2)');
    };
    const renderMap = () => {
      select.value = board.map; const map = mapOf(board.map), source = map?.own ? board.map : ART + 'map-' + board.map + '.webp';
      if (sheet.dataset.source === source) return; sheet.dataset.source = source; picture.hidden = plan.hidden = true; $('boardSites').replaceChildren(...(map?.sites || []).map(({ letter, x, y }) => { const node = element('span', letter); node.style.left = x + '%'; node.style.top = y + '%'; return node; }));
      if (map?.own) { loadPlans().then(paintPlan, () => say('This map could not load. Check the connection.')); } else picture.src = source; paintPlan();
    };
    picture.addEventListener('load', () => { if (board && !mapOf(board.map)?.own) picture.hidden = false; }); picture.addEventListener('error', () => { delete sheet.dataset.source; say('This map could not load. Check the connection.'); });
    select.addEventListener('change', () => { prefs.map = select.value; savePrefs(); put({ map: select.value }); });
    // The wheel zooms at the cursor, dragging empty map moves it. Tokens keep their size.
    let zoom = 1, pan = { x: 0, y: 0 }, queued = 0; const base = () => Math.max(120, Math.floor(Math.min(field.clientWidth, field.clientHeight) - (beside ? 16 : 28)));
    const lay = () => {
      sheet.style.setProperty('--near', Math.min(1.8, Math.max(1, Math.sqrt(zoom))).toFixed(3));
      const { clientWidth: w, clientHeight: h } = field, size = Math.round(base() * zoom), most = zoom > 1 ? (size - base()) / 2 + 40 : 0; pan = { x: Math.min(most, Math.max(-most, pan.x)), y: Math.min(most, Math.max(-most, pan.y)) };
      sheet.style.width = sheet.style.height = size + 'px'; sheet.style.left = Math.round((w - size) / 2 + pan.x) + 'px'; sheet.style.top = Math.round((h - size) / 2 + pan.y) + 'px'; $('boardZoomFit').textContent = Math.round(zoom * 100) + '%';
    };
    const fit = () => { lay(); paintDots(); if (board) { paintPlan(); strokes.refresh(true); spread(); } };
    const zoomTo = (next, at) => {
      next = Math.min(3, Math.max(1, next)); if (next === zoom) return; const rect = field.getBoundingClientRect(), x = at ? at.clientX - rect.left - rect.width / 2 : 0, y = at ? at.clientY - rect.top - rect.height / 2 : 0, grow = next / zoom;
      pan = { x: x - (x - pan.x) * grow, y: y - (y - pan.y) * grow }; zoom = next; lay(); queued ||= requestAnimationFrame(() => { queued = 0; fit(); });
    };
    field.addEventListener('wheel', event => { if (event.target.closest('.practise')) return; event.preventDefault(); zoomTo(zoom * Math.exp(-Math.max(-120, Math.min(120, event.deltaY * (event.deltaMode ? 30 : 1))) * .0016), event); }, { passive: false });
    $('boardZoomIn').addEventListener('click', () => zoomTo(zoom * 1.3)); $('boardZoomOut').addEventListener('click', () => zoomTo(zoom / 1.3)); $('boardZoomFit').addEventListener('click', () => zoomTo(1));
    // Dots behind the map. The ones near the cursor grow a little and lean towards it, then settle again.
    const dots = $('boardDots'), GAP = 26, REACH = 150, glow = { x: 0, y: 0, tx: 0, ty: 0, on: 0, to: 0, frame: 0 }, still = matchMedia('(prefers-reduced-motion: reduce)');
    const paintDots = () => {
      const { clientWidth: w, clientHeight: h } = field, ratio = Math.min(2, devicePixelRatio || 1), g = dots.getContext('2d'); if (!w || !h) return; if (dots.width !== Math.round(w * ratio) || dots.height !== Math.round(h * ratio)) { dots.width = Math.round(w * ratio); dots.height = Math.round(h * ratio); } g.setTransform(ratio, 0, 0, ratio, 0, 0); g.clearRect(0, 0, w, h);
      g.fillStyle = 'rgba(255, 255, 255, .17)'; g.beginPath(); const near = []; for (let y = GAP / 2; y < h; y += GAP) for (let x = GAP / 2; x < w; x += GAP) { const far = glow.on > .01 ? Math.hypot(x - glow.x, y - glow.y) : REACH; if (far < REACH) near.push([x, y, far]); else { g.moveTo(x + 1, y); g.arc(x, y, 1, 0, 7); } } g.fill();
      for (const [x, y, far] of near) { const lift = (1 - far / REACH) ** 2 * glow.on, pull = far ? lift * 5 / far : 0; g.fillStyle = 'rgba(255, 255, 255, ' + (.17 + lift * .5) + ')'; g.beginPath(); g.arc(x + (glow.x - x) * pull, y + (glow.y - y) * pull, 1 + lift * 1.5, 0, 7); g.fill(); }
    };
    const stir = () => { glow.frame = 0; if (root.hidden) return; glow.x += (glow.tx - glow.x) * .2; glow.y += (glow.ty - glow.y) * .2; glow.on += (glow.to - glow.on) * .12; const busy = Math.abs(glow.tx - glow.x) + Math.abs(glow.ty - glow.y) > .4 || Math.abs(glow.to - glow.on) > .01; if (!busy) glow.on = glow.to; paintDots(); if (busy) glow.frame = requestAnimationFrame(stir); };
    root.addEventListener('pointermove', event => { if (still.matches || event.pointerType === 'touch') return; const rect = field.getBoundingClientRect(); glow.tx = event.clientX - rect.left; glow.ty = event.clientY - rect.top; if (glow.on < .02) { glow.x = glow.tx; glow.y = glow.ty; } glow.to = overField(event) ? 1 : 0; glow.frame ||= requestAnimationFrame(stir); });
    root.addEventListener('pointerleave', () => { glow.to = 0; glow.frame ||= requestAnimationFrame(stir); });
    // While a token is held, a bin waits in the top right corner.
    const bin = $('boardBin'), overBin = event => { const rect = bin.getBoundingClientRect(); return !bin.hidden && event.clientX >= rect.left - 12 && event.clientX <= rect.right + 60 && event.clientY >= rect.top - 60 && event.clientY <= rect.bottom + 12; };
    const overField = event => { const rect = field.getBoundingClientRect(); return event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom; };
    new ResizeObserver(() => { if (!root.hidden) fit(); }).observe(field);
    const spot = event => { const rect = sheet.getBoundingClientRect(); return [(event.clientX - rect.left) / rect.width * UNIT, (event.clientY - rect.top) / rect.height * UNIT]; }, inside = ([x, y]) => x >= 0 && y >= 0 && x <= UNIT && y <= UNIT;
    field.addEventListener('pointerdown', event => {
      const empty = event.target === field || sheet.contains(event.target); if (!empty) return;
      if (event.button === 1 || (!event.button && tool === 'pointer' && !armed && !event.target.closest('.token, .grip, label, input'))) { event.preventDefault(); if (chosen) { chosen = null; renderTokens(); } drag = { from: 'pan', id: event.pointerId, node: sheet, pan, x: event.clientX, y: event.clientY }; return; }
      if (event.button || tool !== 'pointer') return; const emblem = event.target.closest('.emblem'), node = emblem ? tokens.querySelector('.token[data-id="' + emblem.dataset.id + '"]') : event.target.closest('.token');
      if (event.target.closest('.grip')) { const token = find(chosen); drag = { from: 'grip', knot: +event.target.closest('.grip').dataset.knot, knots: bends(token) ? knots(token) : null, id: event.pointerId, token, node: tokens.querySelector('.token[data-id="' + chosen + '"]'), x: event.clientX, y: event.clientY }; return; }
      if (node) { const token = find(node.dataset.id), [x, y] = spot(event); chosen = token.id; armed = null; const owner = token.kind === 'agent' ? token.what : core.abilityOf(token.what)?.agent; if (owner) showKit(owner); if (token.side) side = token.side; drag = { from: 'map', id: event.pointerId, token, node, dx: token.x + (node.off?.[0] || 0) / sheet.clientWidth * UNIT - x, dy: token.y + (node.off?.[1] || 0) / sheet.clientWidth * UNIT - y, x: event.clientX, y: event.clientY }; return; }
      if (armed && inside(spot(event))) { event.preventDefault(); addToken(make(armed), ...spot(event)); }
    });
    // A few pixels of slack keep a click a click. From the bench, a copy follows the pointer.
    root.addEventListener('pointermove', event => {
      if (drag?.id !== event.pointerId) return; if (!drag.moved) { if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 4) return; drag.moved = true; root.setPointerCapture(event.pointerId); root.classList.add('is-dragging'); if (drag.from === 'bench') { setTool('pointer'); const what = make(drag.item); drag.ghost = tokenNode({ id: 'ghost', ...what, x: 0, y: 0 }); drag.ghost.classList.add('is-ghost'); if (smoky(what)) { const ability = core.abilityOf(what.what); drag.ghost.style.setProperty('--wide', ability.size * 2 / spanOf(board.map) * sheet.clientWidth + 'px'); drag.ghost.replaceChildren(fx.make(ability).node); } root.append(drag.ghost); } else { drag.node.classList.add('is-held'); if (drag.from === 'map') { drag.node.style.setProperty('--dx', '0px'); drag.node.style.setProperty('--dy', '0px'); bin.hidden = false; } } }
      if (drag.ghost) { drag.ghost.style.left = event.clientX + 'px'; drag.ghost.style.top = event.clientY + 'px'; drag.ghost.classList.toggle('is-off', !inside(spot(event)) || !overField(event)); return; }
      if (drag.from === 'pan') { pan = { x: drag.pan.x + event.clientX - drag.x, y: drag.pan.y + event.clientY - drag.y }; lay(); return; }
      const [x, y] = spot(event); if (drag.knots) { const next = fx.bend(drag.knots, drag.knot, x - drag.token.x, y - drag.token.y, core.abilityOf(drag.token.what).size / spanOf(board.map) * UNIT); if (fx.walk(next).at(-1)[2] > 260) drag.now = { path: next.map(point => point.map(value => Math.round(value))) }; } else if (drag.from === 'grip') { const dx = x - drag.token.x, dy = y - drag.token.y; const { least, size } = core.abilityOf(drag.token.what); drag.now = { turn: (Math.round(Math.atan2(dy, dx) * 180 / Math.PI) + 360) % 360, ...(least ? { size: Math.round(Math.min(size, Math.max(least, Math.hypot(dx, dy) / UNIT * spanOf(board.map))) * 10) } : {}) }; } else { drag.now = { x: clamp(x + drag.dx), y: clamp(y + drag.dy) }; const over = overBin(event); bin.classList.toggle('is-over', over); drag.node.classList.toggle('is-doomed', over); tokens.querySelector('[data-shape="' + drag.token.id + '"]')?.classList.toggle('is-doomed', over); } move({ ...drag.token, ...drag.now }, drag.node);
    });
    const drop = event => {
      if (drag?.id !== event.pointerId) return; const gone = drag.from === 'map' && drag.moved && event.type === 'pointerup' && overBin(event); bin.hidden = true; bin.classList.remove('is-over'); const { from, token, item, now, moved, ghost } = drag; drag = null; root.classList.remove('is-dragging'); ghost?.remove();
      if (from === 'bench') { if (!moved) return; turn = performance.now(); const at = spot(event); if (event.type === 'pointerup' && inside(at) && overField(event)) addToken(make(item), ...at); return; }
      if (from === 'pan') { sheet.classList.remove('is-held'); return; }
      if (gone) { const name = nameOf(token); turn = performance.now(); removeToken(token.id); say(name + ' deleted. Undo brings it back.'); return; }
      if (moved && now) put({ tokens: board.tokens.map(other => other.id === token.id ? { ...other, ...now } : other) }); else { renderTokens(); renderBench(); }
    };
    root.addEventListener('pointerup', drop); root.addEventListener('pointercancel', drop);
    root.addEventListener('click', event => { if (performance.now() - turn < 60) { event.preventDefault(); event.stopPropagation(); } }, true);

    /* ---------- tools ---------- */
    const setTool = next => { tool = next; strokes.setTool(next); if (next !== 'pointer') { armed = null; chosen = null; } root.querySelectorAll('[data-board-tool]').forEach(node => node.setAttribute('aria-pressed', String(node.dataset.boardTool === next))); $('boardInkBar').hidden = next === 'pointer'; sheet.classList.toggle('is-inking', next !== 'pointer'); if (board) { renderTokens(); renderBench(); } };
    const syncStyle = () => { strokes.setStyle(prefs); [...$('boardColors').children].forEach((node, i) => node.setAttribute('aria-pressed', String(i === prefs.color))); [...$('boardSizes').children].forEach((node, i) => node.setAttribute('aria-pressed', String(i + 1 === prefs.size))); $('boardSizes').style.setProperty('--ink', core.COLORS[prefs.color]); };
    inkButtons($('boardColors'), $('boardSizes'), () => { syncStyle(); savePrefs(); });
    const render = () => { renderMap(); renderTokens(); renderBench(); strokes.refresh(true); $('boardUndo').disabled = !past.length; $('boardRedo').disabled = !future.length; $('boardClear').disabled = !board.happened.length; };

    /* ---------- the minimap in the video ---------- */
    const plural = (count, word) => count + ' ' + word + (count === 1 ? '' : 's');
    const read = async step => {
      const mine = board; let shown = null; const show = found => {
      if (!found) { say('There is no minimap within 9 seconds of here. Pick a map, then drag agents and their utility onto it.'); return; }
      if (shown) {
        // The same people and things, now surer. Whatever was moved, added or deleted in the meantime stays that way.
        const free = [...found.tokens], pair = new Map(), far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y); for (const old of shown) { const same = free.filter(next => next.kind === old.kind && (next.what || '') === (old.what || '') && enemy(next) === enemy(old) && ((old.kind === 'agent' && old.what) || old.kind === 'spike' || far(next, old) < 900)).sort((a, b) => far(a, old) - far(b, old))[0]; if (same) { pair.set(old.id, same); free.splice(free.indexOf(same), 1); } }
        const same = (a, b) => JSON.stringify(a) === JSON.stringify(b); put({ tokens: [...board.tokens.flatMap(token => { const old = shown.find(item => item.id === token.id); return !old || !same(old, token) ? [token] : pair.has(token.id) ? [{ id: token.id, ...pair.get(token.id) }] : []; }), ...free.map(token => ({ id: uid(), ...token }))] }, false);
      }
      else { chosen = null; put({ map: found.map, tokens: found.tokens.map(token => ({ id: uid(), ...token })) }, step); }
      const count = (kind, foe) => found.tokens.filter(token => token.kind === kind && token.what !== 'door' && (foe === undefined || enemy(token) === foe)).length, unknown = found.tokens.some(token => token.kind === 'agent' && !token.what);
      const parts = [[count('agent', false), 'on my team'], [count('agent', true), count('agent', true) === 1 ? 'enemy' : 'enemies']].filter(([n]) => n).map(([n, word]) => n + ' ' + word); if (count('utility')) parts.push(plural(count('utility'), 'piece') + ' of utility'); if (count('spike')) parts.push('the spike');
      const me = found.tokens.find(token => token.side === 'me')?.what; if (me) { showKit(me); renderBench(); } const unsure = (found.hidden || []).map(id => agentOf(id).name), where = 'From your minimap' + (found.off ? ' ' + Math.abs(found.off) + ' seconds ' + (found.off < 0 ? 'before' : 'after') : '') + ', on ' + mapOf(found.map).name + ': '; say(parts.length ? where + parts.join(', ') + '.' + (unknown ? ' Click one without a name, then an agent below.' : '') + (unsure.length ? ' ' + unsure.join(' and ') + (unsure.length > 1 ? ' were' : ' was') + ' covered, so that spot is a guess.' : '') : where + 'nobody was found, so place them yourself.');
      };
      const found = await capture(step === false ? '' : board.map, first => { if (board !== mine || root.hidden) return; show(first); shown = board.tokens; say(first.hidden.length ? first.hidden.map(id => agentOf(id).name).join(' and ') + (first.hidden.length > 1 ? ' are' : ' is') + ' covered here. Looking just before and after.' : 'Checking the frames right around this one.'); });
      if (root.hidden || (shown ? board.map !== found?.map : board !== mine)) return; show(found);
    };

    /* ---------- practise this ---------- */
    const FILES = ['scen-core', 'scen-agents', 'scen-game', 'scen-check', 'scen-make', 'scen-import'], card = $('practise'); let ready = null, sent = null;
    const load = () => ready ||= FILES.reduce((before, file) => before.then(() => new Promise((done, fail) => { const script = document.createElement('script'); script.src = 'js/' + file + '.js'; script.onload = done; script.onerror = () => fail(new Error(file)); document.head.append(script); })), loadPlans()).catch(error => { ready = null; throw error; });
    const drawPlan = found => {
      const canvas = $('practisePlan'), map = window.KixotScenCore.world(found.round.map).map, ratio = Math.min(2, devicePixelRatio || 1), w = canvas.clientWidth * ratio, h = canvas.clientHeight * ratio, g = canvas.getContext('2d'); canvas.width = w; canvas.height = h;
      const scale = Math.min(w / map.w, h / map.d) * .96, X = x => (w - map.w * scale) / 2 + x * scale, Z = z => (h - map.d * scale) / 2 + z * scale, sites = Object.values(map.sites);
      for (const [name, x, z, rw, rd] of map.rooms) { g.fillStyle = sites.includes(name) ? '#4a4a4a' : '#2b2b2b'; g.fillRect(X(x), Z(z), rw * scale + 1, rd * scale + 1); } g.fillStyle = '#6e6e6e'; for (const [x, z, cw, cd] of map.crates) g.fillRect(X(x), Z(z), cw * scale, cd * scale);
      g.fillStyle = 'rgba(255, 255, 255, .5)'; g.font = '700 ' + 11 * ratio + 'px Consolas, monospace'; g.textAlign = 'center'; for (const [letter, name] of Object.entries(map.sites)) { const [, x, z, rw] = map.rooms.find(room => room[0] === name); g.fillText(letter, X(x + rw - 2), Z(z + 3.4)); }
      const dot = (at, fill, r = 5.5) => { g.beginPath(); g.arc(X(at.x), Z(at.z), r * ratio, 0, 7); g.fillStyle = fill; g.fill(); g.lineWidth = 2 * ratio; g.strokeStyle = '#000'; g.stroke(); };
      const { spot, me, foes } = found.round; g.fillStyle = '#ffd23f'; g.strokeStyle = '#000'; g.lineWidth = 2 * ratio; g.beginPath(); g.rect(X(spot.x) - 5 * ratio, Z(spot.z) - 5 * ratio, 10 * ratio, 10 * ratio); g.fill(); g.stroke(); foes.forEach(foe => dot(foe, '#ff4655')); dot(me, '#fff', 6.5);
    };
    const convert = async () => {
      const mine = board, text = $('practiseText'), go = $('practiseGo'); sent = null; go.hidden = true;
      card.querySelectorAll('[data-value]').forEach(node => { const group = node.parentElement.id; node.setAttribute('aria-pressed', String(group === 'practiseSide' ? node.dataset.value === prefs.side : (node.dataset.value === 'yes') === prefs.planted)); });
      const has = test => board.tokens.some(test), lacking = [[has(token => token.side === 'me'), 'me'], [has(token => token.kind === 'agent' && enemy(token)), 'at least one enemy'], [has(token => token.kind === 'spike'), 'the spike']].filter(([there]) => !there).map(([, word]) => word);
      $('practisePlan').hidden = !!lacking.length; if (lacking.length) { text.replaceChildren(element('p', 'Put ' + lacking.join(lacking.length > 2 ? ', ' : ' and ') + ' on the map first.' + (lacking.includes('the spike') ? ' The spike marks the plant spot.' : ''))); return; }
      text.replaceChildren(element('p', 'Finding a map that fits.'));
      try { await load(); } catch { text.replaceChildren(element('p', 'Scenarios could not load. Check the connection and try again.')); return; }
      await new Promise(done => setTimeout(done, 30)); if (board !== mine || card.hidden) return;
      const found = window.KixotScenImport.convert(board, { side: prefs.side, planted: prefs.planted, span: spanOf(board.map), name: roundName, id: roundId, label: token => agentOf(token.what)?.name || 'an enemy' });
      if (!found) { text.replaceChildren(element('p', 'This does not fit any Scenarios map. Move the enemies closer to the spike.')); return; }
      const lines = [element('p', 'Plays on ' + found.mapName + ', a Kixot map.')]; if (found.moved.length) lines.push(element('p', 'Moved off a wall: ' + found.moved.map(({ who, by }) => who + ' (' + by + ' m)').join(', ') + '.', 'is-warning')); found.notes.forEach(note => lines.push(element('p', note, 'is-quiet'))); if (!found.won) lines.push(element('p', 'The test player could not win this one. It may be too hard.', 'is-warning'));
      text.replaceChildren(...lines); drawPlan(found); sent = found.round; go.hidden = false;
    };
    const openPractise = () => { card.hidden = false; setTool('pointer'); convert(); card.focus({ preventScroll: true }); }, closePractise = () => { card.hidden = true; root.focus({ preventScroll: true }); };
    $('practiseSide').addEventListener('click', event => { const value = event.target.closest('button')?.dataset.value; if (!value) return; prefs.side = value; savePrefs(); convert(); });
    $('practiseSpike').addEventListener('click', event => { const value = event.target.closest('button')?.dataset.value; if (!value) return; prefs.planted = value === 'yes'; savePrefs(); convert(); });
    // The round is saved just before the new tab opens, so this review stays where it is.
    $('practiseGo').addEventListener('click', event => { const result = sent ? window.KixotScenImport.send(sent) : 'failed'; if (result === 'failed') { event.preventDefault(); $('practiseText').replaceChildren(element('p', 'This round could not be saved in the browser.')); return; } closePractise(); say(result === 'full' ? 'My rounds is full, so it opened without saving.' : 'Saved to My rounds.'); });
    card.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closePractise(); } });

    const close = () => { if (root.hidden) return; const was = beside; card.hidden = true; root.hidden = true; bin.hidden = true; drag?.ghost?.remove(); drag = null; root.classList.remove('is-dragging'); setTool('pointer'); board = null; past = []; future = []; beside = false; closed(was); };
    let roundName = '', roundId = ''; const seeded = (seed, before = []) => { const free = [...before]; return seed.tokens.map(token => { const i = free.findIndex(old => old.kind === token.kind && old.what === token.what && old.side === token.side); return { id: i < 0 ? uid() : free.splice(i, 1)[0].id, ...token }; }); };
    // Beside the video it is part of the live board: same place, same size, and the video keeps its keys.
    const home = document.createComment(''), pane = $('live'); root.before(home);
    const dock = next => { beside = next; root.classList.toggle('is-side', next); if (next) { if (root.parentNode !== pane) pane.append(root); root.setAttribute('role', 'group'); root.removeAttribute('aria-modal'); } else { if (root.parentNode === pane) home.after(root); root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); } };
    const open = ({ saved, seed = null, title, detail, round, id, side: next = false }) => { roundName = round; roundId = id;
      dock(next); root.hidden = false; $('boardTitle').textContent = title; $('boardDetail').textContent = detail; board = saved || (seed ? { map: seed.map, tokens: seeded(seed), happened: [] } : blank()); past = []; future = []; chosen = armed = null; zoom = 1; pan = { x: 0, y: 0 }; side = board.tokens.some(token => token.side === 'me') ? 'foe' : 'me'; say('');
      if (!beside) delete sheet.dataset.source; const mine = seed && board.tokens.find(token => token.side === 'me')?.what; dress(); showKit(mine || (core.KITS[prefs.kit] ? prefs.kit : 'omen')); syncStyle(); setTool('pointer'); fit(); render(); if (beside) return; root.focus({ preventScroll: true }); if (!saved && !seed) { say('Reading your minimap.'); read(false); }
    };
    // Until something is changed by hand, the board beside the video follows what is read.
    const refill = seed => { if (!beside || root.hidden || drag || past.length || future.length || held()) return; const next = { ...board, map: seed.map, tokens: seeded(seed, board.tokens) }; if (JSON.stringify(next) === JSON.stringify(board)) return; board = next; if (!find(chosen)) chosen = null; render(); };
    const clicks = { boardClose: close, boardUndo: () => travel(past, future), boardRedo: () => travel(future, past), boardClear: () => put({ happened: [] }), boardRead: () => { say('Reading your minimap.'); read(true); }, boardPractise: () => openPractise(), practiseClose: () => closePractise() };
    for (const [id, run] of Object.entries(clicks)) $(id).addEventListener('click', () => run());
    root.querySelectorAll('[data-board-tool]').forEach(node => node.addEventListener('click', () => setTool(node.dataset.boardTool)));
    const letters = { v: 'pointer', p: 'pen', l: 'line', b: 'box', w: 'text', e: 'eraser' };
    root.addEventListener('keydown', event => {
      if (!beside) event.stopPropagation(); if (event.target.closest('input, select, textarea') || !$('practise').hidden) return; const key = event.key.toLowerCase(), run = action => { event.preventDefault(); action(); };
      if (beside && key === ' ' && event.target.closest('.token')) { run(play); return; }
      if (event.ctrlKey || event.metaKey) { if (beside && !past.length && !future.length) return; if (key === 'z') run(() => event.shiftKey ? travel(future, past) : travel(past, future)); else if (key === 'y') run(() => travel(future, past)); return; } if (event.altKey) return;
      const token = find(chosen) || find(event.target.closest('.token')?.dataset.id), step = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0] }[key];
      if (step && token) { chosen = token.id; run(() => put({ tokens: board.tokens.map(other => other.id === token.id ? { ...other, x: clamp(other.x + step[0] * (event.shiftKey ? 300 : 60)), y: clamp(other.y + step[1] * (event.shiftKey ? 300 : 60)) } : other) })); return; }
      if ((key === 'delete' || key === 'backspace') && token) { run(() => removeToken(token.id)); return; }
      if (key === 'enter' && event.target.closest('.token')) { run(() => { chosen = token.id; renderTokens(); }); return; }
      if (key === 'escape') { run(() => { if (tool !== 'pointer') setTool('pointer'); else if (armed || chosen) { armed = chosen = null; renderTokens(); renderBench(); say(''); } else if (!beside) close(); }); return; }
      const scale = { '+': 1.3, '=': 1.3, '-': 1 / 1.3, 0: 1 / zoom }[key]; if (scale) { run(() => zoomTo(zoom * scale)); return; }
      if (letters[key] && !event.repeat) run(() => setTool(letters[key]));
    });
    return Object.freeze({ open, close, refill, say, keep, copy: () => ({ ...board, tokens: board.tokens.map(token => ({ ...token, id: uid() })), happened: board.happened.map(item => ({ ...item, id: uid() })) }), get isOpen() { return !root.hidden; }, get beside() { return beside && !root.hidden; }, get now() { return board && { map: board.map, tokens: board.tokens.map(({ id, ...token }) => token) }; } });
  };
  window.KixotVodBoard = Object.freeze({ create, nameOf });
})();
