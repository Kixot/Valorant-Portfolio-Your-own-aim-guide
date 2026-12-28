// How utility looks on the board, from above and to scale. Smokes and Sage's wall are pictures
// of the real ones. Everything else is a clean outline of where it reaches, so the map stays readable.
(function (scope) {
  'use strict';
  const ART = 'assets/valorant/board/', SMOKES = ['astra', 'brimstone', 'clove', 'harbor', 'jett', 'miks', 'omen', 'viper'], FOE = '#ff4655';
  const TONES = {
    astra: '#a94df0', breach: '#ff8a3c', brimstone: '#ff7a2e', chamber: '#e8c15a', clove: '#ff8fcf', cypher: '#a9e8ff', deadlock: '#a9c8ff', fade: '#b9a2ea', gekko: '#b8f03c', harbor: '#2f86c9', hush: '#c08cff', iso: '#9a6bff', jett: '#cfe8f5', kayo: '#8f7bff', killjoy: '#ffd83a', miks: '#ffab4a',
    neon: '#4d8dff', omen: '#7657ee', phoenix: '#ff8a1f', raze: '#ffa22e', reyna: '#d86bff', sage: '#6ff0d8', skye: '#8edb72', sova: '#4db4ff', tejo: '#ffb545', veto: '#62dca8', viper: '#6fd52f', vyse: '#a596ff', waylay: '#ff9fe0', yoru: '#5f86ff'
  };
  const OWN = { 'neon.0': '#1f93f0', 'harbor.1': '#959bff', 'brimstone.0': '#4ce0c0', 'sage.1': '#a6ecff', 'jett.0': '#cfe8f5' };
  const toneOf = (ability, foe) => foe ? FOE : OWN[ability.id] || TONES[ability.agent] || '#ffffff';
  const pictureOf = ability => ability.shape === 'smoke' ? (SMOKES.includes(ability.agent) ? 'smoke-' + ability.agent : '') : ability.id === 'sage.0' ? 'wall-sage' : '';
  const NS = 'http://www.w3.org/2000/svg', draw = (tag, attributes) => { const node = document.createElementNS(NS, tag); for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value); return node; };
  const plain = (w, h, x, y, ...inside) => { const svg = draw('svg', { viewBox: [0, 0, w, h].join(' '), preserveAspectRatio: 'none' }); svg.append(...inside); return { node: svg, w, h, x, y }; };
  // A wall thinner than this would only be a hairline on the whole map.
  const LEAST = 1.5, broad = ability => Math.max(LEAST, ability.id === 'cypher.0' ? LEAST : ability.wide);
  // One clean curve through every point a wall was seen at.
  const curve = points => points.reduce((path, [x, y], i) => {
    if (!i) return 'M' + x + ' ' + y; const at = k => points[Math.max(0, Math.min(points.length - 1, k))], [a, b, d] = [at(i - 2), at(i - 1), at(i + 1)], n = value => value.toFixed(2);
    return path + 'C' + [b[0] + (x - a[0]) / 6, b[1] + (y - a[1]) / 6, x - (d[0] - b[0]) / 6, y - (d[1] - b[1]) / 6, x, y].map(n).join(' ');
  }, '');
  // The same curve as a row of points, each with how far along it is.
  const walk = points => {
    const at = k => points[Math.max(0, Math.min(points.length - 1, k))], list = [[...points[0], 0]];
    for (let i = 1; i < points.length; i++) { const a = at(i - 2), b = at(i - 1), c = at(i), d = at(i + 1), one = [0, 1].map(j => b[j] + (c[j] - a[j]) / 6), two = [0, 1].map(j => c[j] - (d[j] - b[j]) / 6); for (let s = 1; s <= 10; s++) { const t = s / 10, u = 1 - t, [x, y] = [0, 1].map(j => u * u * u * b[j] + 3 * u * u * t * one[j] + 3 * u * t * t * two[j] + t * t * t * c[j]), last = list.at(-1); list.push([x, y, last[2] + Math.hypot(x - last[0], y - last[1])]); } }
    return list;
  };
  // A wall as 13 even steps. Its handles sit on steps 4, 8 and 12.
  const STEPS = 12, rope = points => { if (points.length === STEPS + 1) return points; const list = walk(points), whole = list.at(-1)[2]; return Array.from({ length: STEPS + 1 }, (_, i) => { const far = whole * i / STEPS, k = Math.max(1, list.findIndex(point => point[2] >= far - 1e-6)), a = list[k - 1], b = list[k] || list.at(-1), t = b[2] > a[2] ? (far - a[2]) / (b[2] - a[2]) : 0; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }); };
  const knotsOf = points => { const all = rope(points); return [0, 4, 8, 12].map(i => all[i]); };
  // A wall cannot fold like paper, so sharp corners are eased out while the start and the held point stay.
  const relax = (list, hold) => {
    const all = list.map(point => [...point]); for (let round = 0; round < 60; round++) for (let i = 1; i < all.length - 1; i++) {
      const [a, b, c] = [all[i - 1], all[i], all[i + 1]], one = Math.atan2(b[1] - a[1], b[0] - a[0]), two = Math.atan2(c[1] - b[1], c[0] - b[0]), over = Math.abs(Math.atan2(Math.sin(two - one), Math.cos(two - one))) - .55; if (over <= 0) continue; const k = Math.min(.5, over * .35);
      if (i !== hold) { b[0] += ((a[0] + c[0]) / 2 - b[0]) * k; b[1] += ((a[1] + c[1]) / 2 - b[1]) * k; } else { const dx = (b[0] - (a[0] + c[0]) / 2) * k, dy = (b[1] - (a[1] + c[1]) / 2) * k; if (i > 1) { a[0] += dx; a[1] += dy; } c[0] += dx; c[1] += dy; }
    } return all;
  };
  // Pulls one handle to a new place, like a rope that is fixed at its start and never gets longer than in the game.
  const bend = (points, index, x, y, most) => {
    const all = rope(points), long = list => walk(list).at(-1)[2], ease = t => .5 - .5 * Math.cos(Math.PI * t), least = test => { let low = 0, high = 1; for (let i = 0; i < 18; i++) { const k = (low + high) / 2; if (long(test(k)) <= most) low = k; else high = k; } return test(low); };
    if (index === 3) {
      // The far end turns the whole wall. Pulled further away, its bends flatten out until it is straight.
      const [a, b] = all[STEPS], chord = Math.hypot(a, b) || 1, far = Math.max(most * .02, Math.min(most, Math.hypot(x, y))), turn = Math.atan2(y, x), c = Math.cos(turn), s = Math.sin(turn), flat = side => all.map(([p, q]) => { const along = (p * a + q * b) / chord / chord * far, off = (q * a - p * b) / chord * side; return [along * c - off * s, along * s + off * c]; });
      return long(flat(1)) <= most ? flat(1) : least(flat);
    }
    // A handle in between pulls both sides along evenly. With no slack left, the far end comes closer.
    const hold = index * 4, pull = (amount, rest) => { const dx = (x - all[hold][0]) * amount, dy = (y - all[hold][1]) * amount, next = all.map(([p, q], i) => { const w = i <= hold ? ease(i / hold) : ease((STEPS - i) / (STEPS - hold)); return [p + dx * w, q + dy * w]; }), [u, v] = next[hold]; return next.map(([p, q], i) => i <= hold ? [p, q] : [u + (p - u) * rest, v + (q - v) * rest]); };
    const eased = relax(long(pull(1, 1)) <= most ? pull(1, 1) : long(pull(1, .25)) <= most ? least(k => pull(1, .25 + k * .75)) : least(k => pull(k, .25)), hold), over = Math.min(1, most / long(eased)); return eased.map(point => point.map(value => value * over));
  };
  // Long shapes that point somewhere carry their icon in the middle. Thin ones keep it where they start.
  const badged = ability => ability.shape === 'cone' || (ability.shape === 'lane' && ability.wide >= 6);
  const edge = (fill, more) => ({ fill: 'none', stroke: fill, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke', ...more });
  // The icon, and arrows on both sides of it that show which way it goes.
  const badge = (ability, fill, x, y, room, reach) => {
    const r = Math.max(2.6, Math.min(5, room * .27)), group = draw('g', { class: 'emblem', 'data-x': x, 'data-y': y }), inside = draw('image', { href: ART + 'util-' + ability.agent + '-' + ability.id.split('.')[1] + '.webp', x: x - r * .64, y: y - r * .64, width: r * 1.28, height: r * 1.28 });
    group.append(draw('circle', { cx: x, cy: y, r, fill: '#0b0c0e' }), draw('circle', edge(fill, { cx: x, cy: y, r })), inside); const size = Math.min(1.5, room * .12), arrow = at => draw('path', edge(fill, { d: `M${at - size * .5} ${y - size}L${at + size * .5} ${y}L${at - size * .5} ${y + size}` })), arrows = [];
    for (const at of [x - r - size * 4.4, x - r - size * 2.4, x + r + size * 2.4, x + r + size * 4.4]) if (at > size * 2 && at < reach - size * 1.6) arrows.push(arrow(at)); return [...arrows, group];
  };
  // Gives a picture and, in metres, how large it is and where the utility's own spot is in it.
  const make = (ability, { long = ability.size, path = null, foe = false } = {}) => {
    const { shape, size } = ability, fill = toneOf(ability, foe), wide = broad(ability), picture = pictureOf(ability);
    if (path) {
      const wall = ability.id === 'sova.3' || (shape === 'lane' && !['neon.0', 'iso.0'].includes(ability.id)), thick = ability.id === 'sova.3' ? ability.wide : wall ? 3 : LEAST, pad = thick, xs = path.map(point => point[0]), ys = path.map(point => point[1]), left = Math.min(...xs) - pad, top = Math.min(...ys) - pad;
      return plain(Math.max(...xs) + pad - left, Math.max(...ys) + pad - top, -left, -top, draw('path', { d: curve(path.map(([x, y]) => [x - left, y - top])), fill: 'none', stroke: fill, 'stroke-width': thick, 'stroke-opacity': wall ? .7 : .95, 'stroke-linecap': wall ? 'butt' : 'round', 'stroke-linejoin': 'round' }));
    }
    if (picture) { const node = new Image(), w = shape === 'smoke' ? size * 2 : long, h = shape === 'smoke' ? size * 2 : wide; node.alt = ''; node.draggable = false; node.decoding = 'async'; node.src = ART + picture + '.webp'; return { node, w, h, x: w / 2, y: h / 2 }; }
    if (shape === 'smoke' || shape === 'circle') return plain(size * 2, size * 2, size, size, draw('circle', edge(fill, { cx: size, cy: size, r: size })));
    if (shape === 'cone') { const half = ability.wide * Math.PI / 360, reach = Math.sin(half) * size, x = Math.cos(half) * size; return plain(size, reach * 2, 0, reach, draw('path', edge(fill, { d: `M0 ${reach}L${x} 0A${size} ${size} 0 0 1 ${x} ${reach * 2}Z` })), ...badge(ability, fill, size * .6, reach, reach, size)); }
    if (shape === 'cross') { const side = size * Math.SQRT2 + LEAST, a = LEAST / 2, b = side - a; return plain(side, side, side / 2, side / 2, draw('path', { d: `M${a} ${a}L${b} ${b}M${a} ${b}L${b} ${a}`, stroke: fill, 'stroke-width': LEAST, 'stroke-linecap': 'round' })); }
    if (ability.id === 'neon.0') { const h = ability.wide + LEAST; return plain(long, h, 0, h / 2, draw('rect', { width: long, height: LEAST * .7, fill }), draw('rect', { y: h - LEAST * .7, width: long, height: LEAST * .7, fill })); }
    if (shape === 'lane') return plain(long, wide, 0, wide / 2, draw('rect', edge(fill, { width: long, height: wide, rx: Math.min(1.4, wide * .16) })), ...(badged(ability) ? badge(ability, fill, long / 2, wide / 2, wide, long) : [.3, .5, .7].map(k => { const n = wide * .2, at = long * k; return draw('path', edge(fill, { d: `M${at - n * .5} ${wide / 2 - n}L${at + n * .5} ${wide / 2}L${at - n * .5} ${wide / 2 + n}` })); })));
    return plain(long, wide, shape === 'bar' ? long / 2 : 0, wide / 2, draw('rect', { width: long, height: wide, rx: Math.min(.7, wide / 2), fill }));
  };
  const api = Object.freeze({ make, toneOf, pictureOf, curve, walk, rope, bend, knotsOf, badged, TONES, SMOKES });
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else scope.KixotVodFx = api;
})(typeof window === 'undefined' ? globalThis : window);
