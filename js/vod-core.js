(function (scope) {
  'use strict';
  const TYPES = Object.freeze(['Bad crosshair placement', 'Dry peek', 'No trade', 'Late rotate', 'Utility wasted', 'Over-committed', 'Bad economy', 'No info']);
  // Arrow and circle are no longer offered, but drawings made with them still show.
  const TOOLS = Object.freeze(['pen', 'line', 'arrow', 'circle', 'box', 'text']);
  const COLORS = Object.freeze(['#ffffff', '#ff4655', '#ffd23f', '#3ddc97', '#4da3ff']);
  // What the board can show. An agent's picture is assets/img/agent-<id>.png and a map's is assets/img/map-<id>.png.
  const AGENTS = Object.freeze([['astra', 'Astra'], ['breach', 'Breach'], ['brimstone', 'Brimstone', 'BS'], ['chamber', 'Chamber'], ['clove', 'Clove'], ['cypher', 'Cypher'], ['deadlock', 'Deadlock'], ['fade', 'Fade'], ['gekko', 'Gekko'], ['harbor', 'Harbor'], ['hush', 'Hush'], ['iso', 'Iso'], ['jett', 'Jett'], ['kayo', 'KAY/O', 'KO'], ['killjoy', 'Killjoy', 'KJ'], ['miks', 'Miks'], ['neon', 'Neon'], ['omen', 'Omen'], ['phoenix', 'Phoenix'], ['raze', 'Raze'], ['reyna', 'Reyna'], ['sage', 'Sage'], ['skye', 'Skye'], ['sova', 'Sova'], ['tejo', 'Tejo'], ['veto', 'Veto'], ['viper', 'Viper'], ['vyse', 'Vyse'], ['waylay', 'Waylay'], ['yoru', 'Yoru']].map(([id, name, short]) => Object.freeze({ id, name, short: short || name.slice(0, 2).toUpperCase() })));
  // What each agent can put on the board, in key order (C, Q, E, X): name, kind, then the shape it covers and its real
  // size in metres. circle and smoke: radius. lane and line: length and width, starting at the icon. bar: length and
  // width, centred on it. cone: length and angle. cross: arm length. A last number is the shortest it can be drawn.
  // Walls that can be guided round a corner as they are thrown.
  const BENDS = ['phoenix.0', 'harbor.1'];
  const KITS = Object.freeze(Object.fromEntries(Object.entries({
    astra: 'Gravity Well,stun,circle,4.75|Nova Pulse,stun,circle,4.75|Nebula,smoke,smoke,4.75|Cosmic Divide,wall,bar,320,.9|Star,gadget', breach: 'Aftershock,molly,lane,10,6|Flashpoint,flash|Fault Line,stun,lane,56,7.5,8|Rolling Thunder,stun,lane,32,18',
    brimstone: 'Stim Beacon,heal,circle,6|Incendiary,molly,circle,4.5|Sky Smoke,smoke,smoke,4.15|Orbital Strike,molly,circle,9', chamber: 'Trademark,trap,circle,10|Headhunter,gadget|Rendezvous,dash,circle,18|Tour De Force,gadget',
    clove: 'Pick-me-up,heal|Meddle,stun,circle,4|Ruse,smoke,smoke,4|Not Dead Yet,heal', cypher: 'Trapwire,trap,line,15,.5,1|Cyber Cage,smoke,smoke,3.45|Spycam,recon|Neural Theft,recon',
    deadlock: 'GravNet,stun,circle,6.5|Sonic Sensor,trap,lane,9,8|Barrier Mesh,wall,cross,10|Annihilation,stun', fade: 'Prowler,recon|Seize,trap,circle,6.58|Haunt,recon,circle,30|Nightfall,recon,lane,40,20',
    gekko: 'Mosh Pit,molly,circle,6.2|Wingman,stun|Dizzy,flash|Thrash,stun', harbor: 'Storm Surge,stun,circle,6|High Tide,wall,line,60,.9,1|Cove,smoke,smoke,4.5|Reckoning,stun,lane,40,20,1',
    hush: 'Flow,dash|Flashbulb,flash|Displacement,stun,circle,5.75|Suspension,stun,circle,7', iso: 'Contingency,wall,lane,27.5,4.5|Undercut,stun,lane,34.875,6|Double Tap,gadget|Kill Contract,gadget,lane,36,15',
    jett: 'Cloudburst,smoke,smoke,3.35|Updraft,dash|Tailwind,dash|Blade Storm,gadget', kayo: 'FRAG/ment,molly,circle,4|FLASH/drive,flash|ZERO/point,recon,circle,15|NULL/cmd,stun,circle,42.5',
    killjoy: 'Nanoswarm,molly,circle,4.71|Alarmbot,trap,circle,5.5|Turret,recon|Lockdown,stun,circle,32.5', miks: 'M-Pulse,heal,circle,5.5|Harmonize,heal|Waveform,smoke,smoke,4.1|Bassquake,stun,cone,40,60',
    neon: 'Fast Lane,wall,lane,45,3.5,1|Relay Bolt,stun,circle,5|High Gear,dash|Overdrive,gadget', omen: 'Shrouded Step,dash|Paranoia,flash,lane,28,9|Dark Cover,smoke,smoke,4.1|From the Shadows,dash',
    phoenix: 'Blaze,wall,line,21,.9|Hot Hands,molly,circle,4.75|Curveball,flash|Run it Back,gadget', raze: 'Boom Bot,recon|Blast Pack,dash|Paint Shells,molly|Showstopper,molly',
    reyna: 'Leer,flash|Devour,heal|Dismiss,dash|Empress,gadget', sage: 'Barrier Orb,wall,bar,10.4,1.5|Slow Orb,trap,circle,6.5|Healing Orb,heal|Resurrection,heal',
    skye: 'Regrowth,heal,circle,18|Trailblazer,stun|Guiding Light,flash|Seekers,recon', sova: 'Owl Drone,recon|Shock Bolt,molly,circle,4|Recon Bolt,recon,circle,30|Hunter\'s Fury,molly,lane,66,3.52',
    tejo: 'Stealth Drone,recon|Special Delivery,stun,circle,5.25|Guided Salvo,molly,circle,4.5|Armageddon,molly,lane,32,12', veto: 'Crosscut,dash,circle,30|Chokehold,trap,circle,6.58|Interceptor,gadget,circle,18|Evolution,gadget',
    viper: 'Snake Bite,molly,circle,4.5|Poison Cloud,smoke,smoke,4.5|Toxic Screen,wall,line,60,.9|Viper\'s Pit,smoke,smoke,9', vyse: 'Razorvine,trap,circle,6.25|Shear,wall,line,12,1,1|Arc Rose,flash|Steel Garden,stun,circle,28',
    waylay: 'Saturate,stun,circle,6|Lightspeed,dash|Refract,dash|Convergent Paths,stun,lane,36,13.5', yoru: 'Fakeout,gadget|Blindside,flash|Gatecrash,dash|Dimensional Drift,dash'
  }).map(([agent, kit]) => [agent, Object.freeze(kit.split('|').map((line, i) => { const [name, icon, shape = '', size = 0, wide = 0, least = 0] = line.split(','); return Object.freeze({ id: agent + '.' + i, agent, name, icon, shape, size: +size, wide: +wide, least: +least, bends: BENDS.includes(agent + '.' + i) }); }))])));
  const abilityOf = id => { const [agent, slot] = String(id).split('.'); return Object.hasOwn(KITS, agent) ? KITS[agent][slot] || null : null; };
  // The square each picture shows, in metres, so utility is drawn to scale. Kixot's own maps are drawn from their plans.
  const SPANS = { Abyss: 123.5, Ascent: 142.9, Bind: 169.5, Breeze: 142.9, Corrode: 142.9, Fracture: 128.2, Haven: 133.3, Icebox: 138.9, Lotus: 138.9, Pearl: 128.2, Split: 128.2, Summit: 133.3, Sunset: 128.2 };
  // Where the site letters go, in percent of the picture.
  const SITES = { Ascent: 'A 31.2 14.8, B 27.2 79.2', Split: 'A 33 9.9, B 32.5 82.4', Fracture: 'A 87.6 50.6, B 10.4 52.8', Bind: 'A 72.6 32.8, B 29.2 27.7', Breeze: 'A 88.8 45.5, B 14 28.9', Abyss: 'A 42.6 9.7, B 38.9 91.5', Lotus: 'A 88.2 32.2, B 48.1 42.1, C 10.9 45.8', Sunset: 'A 82 37.5, B 12.5 42.8', Pearl: 'A 85.6 31, B 18.6 40', Summit: 'A 91.5 43.2, B 13.3 30.2', Icebox: 'A 72.7 80.8, B 61.3 21.9', Corrode: 'A 39.7 19.3, B 40 76.4', Haven: 'A 37.6 14.2, B 39.4 49.9, C 36.4 84.4' };
  const MAPS = Object.freeze([...Object.entries(SPANS).map(([name, span]) => Object.freeze({ id: name.toLowerCase(), name, span, sites: Object.freeze(SITES[name].split(', ').map(site => { const [letter, x, y] = site.split(' '); return Object.freeze({ letter, x: +x, y: +y }); })) })), ...[['stepwell', 'Stepwell'], ['railyard', 'Railyard'], ['saltworks', 'Saltworks'], ['observatory', 'Observatory']].map(([id, name]) => Object.freeze({ id, name, own: true }))]);
  const UTILITY = Object.freeze(['Smoke', 'Flash', 'Molly', 'Wall', 'Recon', 'Trap', 'Stun', 'Heal'].map(name => Object.freeze({ id: name.toLowerCase(), name })));
  const SIDES = Object.freeze(['me', 'team', 'foe']), SQUAD = 5, MOST_UTILITY = 60, MOST_STROKES = 200;
  const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
  const parseYouTube = input => {
    if (typeof input !== 'string' || input.length > 2048) return null;
    try {
      const url = new URL(input.trim().replace(/^(?=(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\/)/i, 'https://'));
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port) return null;
      let id = null;
      if (['youtu.be', 'www.youtu.be'].includes(url.hostname)) id = /^\/([A-Za-z0-9_-]{11})\/?$/.exec(url.pathname)?.[1];
      else if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname)) {
        if (url.pathname === '/watch' && url.searchParams.getAll('v').length === 1) id = url.searchParams.get('v');
        else id = /^\/(?:shorts|embed)\/([A-Za-z0-9_-]{11})\/?$/.exec(url.pathname)?.[1];
      }
      return VIDEO_ID.test(id || '') ? id : null;
    } catch { return null; }
  };
  const time = input => {
    if (typeof input === 'number') return Number.isFinite(input) && input >= 0 && input <= 86400 ? input : null;
    if (typeof input !== 'string' || !/^(?:\d+:){0,2}\d+(?:\.\d{1,3})?$/.test(input.trim())) return null;
    const parts = input.trim().split(':').map(Number);
    if (parts.length > 1 && parts.slice(1).some(part => part >= 60)) return null;
    return time(parts.reduce((total, part) => total * 60 + part, 0));
  };
  const stamp = seconds => {
    const value = Math.max(0, Math.floor(seconds));
    return (value >= 3600 ? Math.floor(value / 3600) + ':' : '') + String(Math.floor(value / 60) % 60).padStart(2, '0') + ':' + String(value % 60).padStart(2, '0');
  };
  const key = source => source.type === 'youtube' ? 'youtube:' + source.videoId : 'file:' + JSON.stringify([source.name, source.size, source.lastModified]);
  const text = (value, max) => typeof value === 'string' && value.length <= max;
  const integer = (value, max) => Number.isSafeInteger(value) && value >= 0 && value <= max;
  const validateDetectedRounds = values => {
    if (!Array.isArray(values) || values.length > 300) throw new Error('Invalid detected rounds.');
    const ids = new Set();
    return values.map(item => {
      if (!item || !text(item.id, 80) || !/^[A-Za-z0-9_-]+$/.test(item.id) || ids.has(item.id) || !integer(item.map, 10) || item.map < 1 || !integer(item.round, 100) || item.round < 1 || typeof item.start !== 'number' || typeof item.end !== 'number' || time(item.start) === null || time(item.end) === null || item.start >= item.end || !['high', 'medium', 'low'].includes(item.confidence) || !text(item.evidence, 240) || typeof item.confirmed !== 'boolean') throw new Error('Invalid detected round timestamps.');
      ids.add(item.id);
      return { id: item.id, map: item.map, round: item.round, start: item.start, end: item.end, confidence: item.confidence, evidence: item.evidence, confirmed: item.confirmed };
    });
  };
  // A drawing belongs to one moment. Points are x, y pairs in 1/10000 of the picture.
  const validateDrawings = values => {
    if (!Array.isArray(values) || values.length > 2000) throw new Error('Invalid drawings.');
    const ids = new Set();
    return values.map(item => {
      if (!item || !text(item.id, 80) || !/^[A-Za-z0-9_-]+$/.test(item.id) || ids.has(item.id) || typeof item.time !== 'number' || time(item.time) === null || !TOOLS.includes(item.tool) || !integer(item.color, COLORS.length - 1) || !integer(item.size, 3) || item.size < 1 || !Array.isArray(item.points) || !item.points.every(point => integer(point, 10000))) throw new Error('Invalid drawing.');
      const count = item.points.length;
      if (item.tool === 'text' ? count !== 2 || !text(item.text, 120) || !item.text.trim() : item.tool === 'pen' ? count < 4 || count % 2 || count > 1300 : count !== 4) throw new Error('Invalid drawing.');
      ids.add(item.id);
      return { id: item.id, time: item.time, tool: item.tool, color: item.color, size: item.size, points: [...item.points], ...(item.tool === 'text' ? { text: item.text } : {}) };
    });
  };
  // The board: one map, tokens in 1/10000 of it, and two layers of drawings.
  const validateBoard = value => {
    const bad = () => { throw new Error('Invalid board.'); };
    if (!value || !MAPS.some(map => map.id === value.map) || !Array.isArray(value.tokens) || value.tokens.length > SQUAD * 2 + MOST_UTILITY + 1) bad();
    const ids = new Set(), tokens = value.tokens.map(item => {
      if (!item || !text(item.id, 80) || !/^[A-Za-z0-9_-]+$/.test(item.id) || ids.has(item.id) || !integer(item.x, 10000) || !integer(item.y, 10000)) bad();
      ids.add(item.id); const spot = { id: item.id, kind: item.kind, x: item.x, y: item.y };
      if (item.kind === 'spike') { if (item.state !== undefined) { if (!['planting', 'planted', 'defusing'].includes(item.state)) bad(); spot.state = item.state; } return spot; }
      if (item.kind === 'agent' ? !(item.what === '' || AGENTS.some(agent => agent.id === item.what)) || !SIDES.includes(item.side) : item.kind !== 'utility' || !(item.what === 'gadget' || item.what === 'door' || UTILITY.some(kind => kind.id === item.what) || abilityOf(item.what)) || !['team', 'foe'].includes(item.side)) bad();
      // Which way it points, and for utility that can be shorter its length in tenths of a metre.
      if (item.turn !== undefined) { if (!abilityOf(item.what)?.shape || !integer(item.turn, 359)) bad(); spot.turn = item.turn; }
      if (item.size !== undefined) { const { least = 0, size = 0 } = abilityOf(item.what) || {}; if (!least || !integer(item.size, size * 10) || item.size < least * 10) bad(); spot.size = item.size; }
      // The exact line a wall took, as steps from where it starts.
      if (item.path !== undefined) { if (item.kind !== 'utility' || !Array.isArray(item.path) || item.path.length < 2 || item.path.length > 24 || item.path.some(step => !Array.isArray(step) || step.length !== 2 || step.some(value => !Number.isInteger(value) || Math.abs(value) > 10000))) bad(); spot.path = item.path.map(step => [...step]); }
      return { ...spot, what: item.what, side: item.side };
    }), agents = side => tokens.filter(item => item.kind === 'agent' && (item.side === 'foe') === (side === 'foe')).length;
    if (tokens.filter(item => item.kind === 'spike').length > 1 || tokens.filter(item => item.side === 'me').length > 1 || agents('team') > SQUAD || agents('foe') > SQUAD) bad();
    const layer = items => { if (!Array.isArray(items) || items.length > MOST_STROKES) bad(); return validateDrawings(items); };
    // Boards once had a second drawing layer. What was on it stays, on the one there is now.
    return { map: value.map, tokens, happened: [...layer(value.happened), ...(value.whatif === undefined ? [] : layer(value.whatif))].slice(0, MOST_STROKES) };
  };
  const validateReview = value => {
    if (!value || value.version !== 1 || !value.source || !Array.isArray(value.rounds) || !Array.isArray(value.mistakes)) throw new Error('Invalid review.');
    let source;
    const input = value.source;
    if (input.type === 'youtube' && typeof input.videoId === 'string' && VIDEO_ID.test(input.videoId)) source = { type: 'youtube', videoId: input.videoId };
    else if (input.type === 'file' && text(input.name, 1024) && input.name.length && integer(input.size, 1e13) && integer(input.lastModified, 1e15)) source = { type: 'file', name: input.name, size: input.size, lastModified: input.lastModified };
    else throw new Error('Invalid video source.');
    if (value.key !== key(source) || !integer(value.nextRound, 1e6) || value.nextRound < 1 || !text(value.updated, 40) || !Number.isFinite(Date.parse(value.updated)) || value.rounds.length > 1000 || value.mistakes.length > 5000) throw new Error('Invalid review data.');
    const ids = new Set();
    const entry = item => {
      if (!item || !text(item.id, 80) || !/^[A-Za-z0-9_-]+$/.test(item.id) || ids.has(item.id) || time(item.time) === null || typeof item.time !== 'number') throw new Error('Invalid timestamp.');
      ids.add(item.id); return { id: item.id, time: item.time };
    };
    const rounds = value.rounds.map(item => { const safe = entry(item); if (!text(item.label, 60) || !item.label.trim()) throw new Error('Invalid round label.'); return { ...safe, label: item.label }; });
    // Where on the picture it happened, in the same units as drawings. Older tags have no spot.
    const spot = item => {
      if (item.x === undefined && item.y === undefined) return {};
      if (!integer(item.x, 10000) || !integer(item.y, 10000)) throw new Error('Invalid mistake.');
      return { x: item.x, y: item.y };
    };
    const mistakes = value.mistakes.map(item => { const safe = entry(item); if (!text(item.type, 120) || !item.type.trim() || !text(item.note, 1000)) throw new Error('Invalid mistake.'); return { ...safe, type: item.type, note: item.note, ...spot(item), ...(item.board === undefined ? {} : { board: validateBoard(item.board) }) }; });
    const detectedRounds = validateDetectedRounds(value.detectedRounds || []);
    const drawings = validateDrawings(value.drawings || []);
    // Strategies: boards that stand on their own, without a mistake, and can have a name.
    if (value.boards !== undefined && (!Array.isArray(value.boards) || value.boards.length > 500)) throw new Error('Invalid boards.');
    const boards = (value.boards || []).map(item => { const safe = entry(item); if (item.name !== undefined && (!text(item.name, 60) || !item.name.trim())) throw new Error('Invalid strategy name.'); return { ...safe, ...(item.name === undefined ? {} : { name: item.name }), board: validateBoard(item.board) }; });
    return { version: 1, key: key(source), source, updated: value.updated, nextRound: value.nextRound, rounds, mistakes, detectedRounds, drawings, ...(boards.length ? { boards } : {}) };
  };
  const validateImport = data => {
    if (!data || data.version !== 1 || !Array.isArray(data.reviews) || data.reviews.length > 200) throw new Error('Use a version 1 review export.');
    const reviews = data.reviews.map(validateReview);
    if (new Set(reviews.map(review => review.key)).size !== reviews.length) throw new Error('Duplicate video reviews.');
    return reviews;
  };
  // The player's own words can be the mistake, so counts cover those too, however they were capitalised.
  const counts = mistakes => {
    const found = new Map(TYPES.map(type => [type.toLowerCase(), [type, 0]]));
    mistakes.forEach(({ type }) => { const id = type.toLowerCase(); if (!found.has(id)) found.set(id, [type, 0]); found.get(id)[1]++; });
    return [...found.values()];
  };
  // The round a moment belongs to. The time between two rounds counts for the one that just ended.
  const roundAt = (rounds, time) => { let found = null; for (const item of rounds || []) if (item.start <= time + .05 && (!found || item.start > found.start)) found = item; return found && time <= found.end + 40 ? found : null; };
  // Every review together, the mistake made most first.
  const totals = reviews => {
    const list = reviews.filter(review => review.mistakes.length), counted = counts(list.flatMap(review => review.mistakes)).filter(([, count]) => count).sort((a, b) => b[1] - a[1]);
    return { counts: counted, reviews: list.length, mistakes: counted.reduce((sum, [, count]) => sum + count, 0) };
  };
  // Every map starts again at round 1, so with more than one map a round is named together with its map.
  const roundName = (rounds, round, short = false) => { const maps = rounds.some(item => item.map !== round.map); return short ? (maps ? 'M' + round.map + ' ' : '') + 'R' + round.round : (maps ? 'Map ' + round.map + ', round ' : 'Round ') + round.round; };
  const strategyName = item => item.name || 'Strategy on ' + (MAPS.find(map => map.id === item.board.map)?.name || 'my map');
  const inRound = (review, time) => { const round = roundAt(review.detectedRounds, time); return round ? roundName(review.detectedRounds, round) + ' ' : ''; };
  const reviewText = review => ['Kixot VOD review', review.source.type === 'youtube' ? 'YouTube: https://www.youtube.com/watch?v=' + review.source.videoId : 'Local file: ' + review.source.name,
    ...(review.rounds.length ? ['', 'My points', ...review.rounds.map(round => stamp(round.time) + ' ' + round.label)] : []), '', 'My tagged mistakes',
    ...review.mistakes.map(mistake => stamp(mistake.time) + ' ' + inRound(review, mistake.time) + mistake.type + (mistake.note ? ': ' + mistake.note : '')),
    ...(review.boards?.length ? ['', 'My strategies', ...[...review.boards].sort((a, b) => a.time - b.time).map(item => stamp(item.time) + ' ' + inRound(review, item.time) + strategyName(item))] : []),
    ...(review.drawings?.length ? ['', 'My drawings', ...new Set([...review.drawings].sort((a, b) => a.time - b.time).map(item => stamp(item.time)))] : []),
    '', 'My tagged counts', ...counts(review.mistakes).map(([type, count]) => type + ': ' + count),
    '', 'Detected rounds (check timestamps)', ...(review.detectedRounds || []).map(item => stamp(item.start) + ' to ' + stamp(item.end) + ' Map ' + item.map + ' Round ' + item.round + (item.confirmed ? ' (confirmed)' : ' (' + item.confidence + ' confidence)'))].join('\n');
  const api = Object.freeze({ TYPES, TOOLS, COLORS, AGENTS, MAPS, UTILITY, SQUAD, MOST_UTILITY, MOST_STROKES, roundAt, roundName, KITS, abilityOf, totals, strategyName, validateBoard, parseYouTube, time, stamp, key, validateReview, validateImport, validateDetectedRounds, validateDrawings, counts, reviewText });
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else scope.KixotVodCore = api;
})(globalThis);
