const { test } = require('node:test');
const assert = require('node:assert/strict');
const hud = require('../js/hud-analysis.js');
test('HUD OCR accepts only readable timer and score rows, with bounded values', () => {
  assert.deepEqual(hud.parse({ text: '7\n1:40\n8\n', confidence: 88 }), { left: 7, timer: 100, right: 8 });
  for (const text of ['7\n1:60\n8', '7\n140\n8', 'player', '7\n2:40\n8', '7']) assert.equal(hud.parse({ text, confidence: 90 }), null);
  // A line that cannot be read is dropped, the rest still counts.
  assert.deepEqual(hud.parse({ text: '7\n1:40', confidence: 90 }), { left: 7, timer: 100, right: null });
  assert.deepEqual(hud.parse({ text: '1:40\n8', confidence: 90 }), { left: null, timer: 100, right: 8 });
  for (const text of ['player\n1:40\n8', '50\n1:40\n8']) assert.equal(hud.parse({ text, confidence: 90 }).left, null);
  assert.equal(hud.parse({ text: '7\n1:40\n8', confidence: 20 }), null);
  assert.throws(() => hud.regions({ ...hud.defaults, timer: { x: .99, y: 0, width: .1, height: .1 } }));
});
// A made-up match with the game's own clock: buy time to 0:00, 1:40 live, a spike that
// hides the clock, a 7 second gap after each round, and a new half after round 12.
const makeMatch = ({ count = 24, startAt = 20, seed = 7, from = [0, 0] } = {}) => {
  let state = seed; const random = () => (state = state * 16807 % 2147483647) / 2147483647;
  const rounds = []; let [left, right] = from, time = startAt;
  for (let i = 0; i < count; i++) {
    const buy = i === 0 || left + right === 12 ? 45 : 30, start = time + buy, length = 30 + random() * 95, plant = length > 60 ? start + 45 + random() * 15 : null;
    rounds.push({ round: left + right + 1, buyFrom: time, start, end: start + length, plant, left, right });
    if (random() < .5) left++; else right++;
    time = start + length + 7;
  }
  const at = moment => {
    const item = rounds.filter(entry => moment >= entry.buyFrom).at(-1); if (!item) return null;
    if (moment < item.start) return { left: item.left, right: item.right, timer: Math.floor(item.start - moment) };
    if (moment < item.end) return { left: item.left, right: item.right, timer: item.plant && moment >= item.plant ? null : Math.max(0, Math.floor(item.start + 100 - moment)) };
    const next = rounds[rounds.indexOf(item) + 1]; return next ? { left: next.left, right: next.right, timer: Math.floor(Math.max(0, item.end + 7 - moment)) } : null;
  };
  return { rounds, at, duration: time + 20, random };
};
const agrees = (found, rounds, within = 1) => {
  assert.deepEqual(found.map(item => item.round), rounds.map(item => item.round));
  found.forEach((item, index) => assert.ok(Math.abs(item.start - rounds[index].start) <= within, 'round ' + item.round + ' starts at ' + item.start + ', not ' + rounds[index].start));
};
test('every round of a match is found, with its start and end', async () => {
  const match = makeMatch(), found = await hud.detect({ duration: match.duration, read: async time => match.at(time) });
  agrees(found, match.rounds); assert.equal(found.length, 24); assert.ok(found.every(item => item.map === 1 && !item.confirmed));
  found.slice(0, -1).forEach((item, index) => assert.ok(Math.abs(item.end - match.rounds[index].end) <= 1.1, 'round ' + item.round + ' ends at ' + item.end));
});
test('a badly readable scoreboard still gives every round', async () => {
  for (const seed of [3, 11, 29, 54, 88]) {
    const match = makeMatch({ seed }), wrong = (value, most) => match.random() < .15 ? Math.floor(match.random() * most) : match.random() < .15 ? null : value;
    const found = await hud.detect({ duration: match.duration, read: async time => {
      const value = match.at(time); if (!value || match.random() < .25) return null;
      return { left: wrong(value.left, 14), right: wrong(value.right, 14), timer: value.timer === null ? null : wrong(value.timer, 100) };
    } });
    agrees(found, match.rounds, 1.5);
  }
});
test('two maps in one recording are numbered apart', async () => {
  const one = makeMatch({ count: 15, seed: 5 }), two = makeMatch({ count: 14, seed: 9 }), gap = one.duration + 240;
  const found = await hud.detect({ duration: gap + two.duration, read: async time => time < gap ? one.at(time) : two.at(time - gap) });
  assert.deepEqual(found.map(item => item.map), [...one.rounds.map(() => 1), ...two.rounds.map(() => 2)]);
  agrees(found.filter(item => item.map === 1), one.rounds); agrees(found.filter(item => item.map === 2).map(item => ({ ...item, start: item.start - gap })), two.rounds);
});
// A real map stops when somebody wins, and its final score stays up for a few seconds.
const wonMap = seed => { const match = makeMatch({ count: 26, seed }), won = match.rounds.findIndex(item => Math.max(item.left, item.right) >= 13), rounds = match.rounds.slice(0, won < 0 ? 24 : won), over = rounds.at(-1).end + 7; return { rounds, at: time => time < over ? match.at(time) : null, duration: over + 15 }; };
test('every map starts again at round 1, also when its first rounds cannot be read', async () => {
  for (const [seed, skip] of [[5, 0], [17, 0], [33, 2], [71, 4]]) {
    const one = wonMap(seed), two = wonMap(seed + 100), begins = one.duration + 150, shift = begins - two.rounds[skip].buyFrom;
    const found = await hud.detect({ duration: shift + two.duration, read: async time => time < one.duration ? one.at(time) : time < begins ? null : two.at(time - shift) }), first = found.filter(item => item.map === 1);
    assert.deepEqual(found.map(item => item.map + '-' + item.round), [...one.rounds.map(item => '1-' + item.round), ...two.rounds.slice(skip).map(item => '2-' + item.round)]);
    assert.ok(Math.abs(first.at(-1).end - one.rounds.at(-1).end) < 8, 'the last round of the first map ends at ' + first.at(-1).end + ', not ' + one.rounds.at(-1).end);
  }
});
test('a recording that opens or stops inside a round keeps that round', async () => {
  const match = makeMatch({ count: 4, seed: 21, from: [3, 2] }), skip = match.rounds[0].start + 12, stop = match.rounds[3].start + 25;
  const found = await hud.detect({ duration: stop - skip, read: async time => match.at(time + skip) });
  assert.deepEqual(found.map(item => item.round), [6, 7, 8, 9]); assert.equal(found[0].start, 0); assert.ok(found.at(-1).end <= stop - skip);
});
test('a paused clock during a timeout does not add or lose a round', async () => {
  const match = makeMatch({ count: 6, seed: 13 }), hold = match.rounds[3].buyFrom + 12, found = await hud.detect({ duration: match.duration + 60, read: async time => match.at(time < hold ? time : time < hold + 60 ? hold : time - 60) });
  agrees(found, match.rounds.map(item => item.start > hold ? { ...item, start: item.start + 60 } : item));
});
test('nothing readable means no rounds, and stopping stops', async () => {
  assert.deepEqual(await hud.detect({ duration: 90, read: async () => null }), []);
  let state = 5; const noise = () => (state = state * 48271 % 2147483647) / 2147483647;
  assert.deepEqual(await hud.detect({ duration: 600, read: async () => ({ left: Math.floor(noise() * 30), right: Math.floor(noise() * 30), timer: null }) }), []);
  const controller = new AbortController(); controller.abort(); await assert.rejects(hud.detect({ duration: 50, read: async () => null, signal: controller.signal }), { name: 'AbortError' });
});
test('spike plants show two scores and no clock', () => {
  assert.deepEqual(hud.parse({ text: '3\n2\n', confidence: 90 }), { left: 3, right: 2, timer: null });
});
