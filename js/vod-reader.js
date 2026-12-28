// Reads the minimap away from the page, so nothing on it stops moving. The board gives it one whole frame at a time,
// the live board small packed pictures of a running match.
'use strict';
importScripts('vod-core.js', 'vod-minimap.js', 'vod-live.js');
const core = self.KixotVodCore, minimap = self.KixotMinimap, BASE = '../assets/valorant/board/', spans = Object.fromEntries(core.MAPS.filter(map => map.span).map(map => [map.id, map.span]));
const pictures = () => minimap.load(BASE, core.MAPS.filter(map => !map.own).map(map => map.id), core.AGENTS.map(agent => agent.id));
const canvas = new OffscreenCanvas(minimap.SIZE, minimap.SIZE), ctx = canvas.getContext('2d', { willReadFrequently: true });
const fromFrame = (frame, width, height) => (place, size) => { canvas.width = canvas.height = size; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(frame, (place.x - place.w) * width, (place.y - place.h) * height, place.w * 2 * width, place.h * 2 * height, 0, 0, size, size); return ctx.getImageData(0, 0, size, size).data; };
const sheet = new OffscreenCanvas(minimap.PACK.w, minimap.PACK.h), pen = sheet.getContext('2d', { willReadFrequently: true });
const fromPack = (packed, place) => { pen.drawImage(packed, 0, 0); const parts = minimap.pack(place); return (spot, size) => { const part = parts.find(item => item.size === size && Math.abs(item.spot.x - spot.x) < 1e-6 && Math.abs(item.spot.y - spot.y) < 1e-6 && Math.abs(item.spot.w - spot.w) < 1e-6); return part ? pen.getImageData(part.u, part.v, size, size).data : new Uint8ClampedArray(size * size * 4); }; };
// Following a match: a careful look at the start of every stretch, then only around where everyone was. Utility every time where there is power to spare, else every other time.
let last = null, turn = 0, story = null;
const follow = async (known, { frame, packed, place, width, height, first, every, hints, team }) => {
  const picture = frame || packed, grab = frame ? fromFrame(frame, width, height) : fromPack(packed, place), base = { grab, width, height, pictures: known, spans, kits: core.KITS, hints, team, marks: agents => minimap.loadMarks(BASE, agents) }; if (first) { last = null; turn = 0; }
  try { let found = null, people = false; if (last) { people = !every && turn % 2 === 0; found = await minimap.scene({ ...base, last, people, wide: true }); } if (!found) { people = false; found = await minimap.scene({ ...base, place: frame ? null : place }); turn = 0; } else turn++; last = found?.trail || null; return found && { ...found, people }; } finally { picture.close(); }
};
// One at a time: every picture is read with what the one before it gave.
let line = Promise.resolve(); self.onmessage = ({ data }) => { line = line.then(() => answer(data)); };
const answer = async data => {
  const { id } = data;
  try {
    if (data.weave) { story = self.KixotVodLive.weave(data.weave, story); self.postMessage({ id, found: story }); return; }
    const known = await pictures(); if (!known) throw new Error('pictures'); if (data.live) { self.postMessage({ id, found: await follow(known, data.live) }); return; }
    const { frame, hints, team } = data; if (!frame) { self.postMessage({ id, found: true }); return; }
    const { width, height } = frame, found = await minimap.scene({ grab: fromFrame(frame, width, height), width, height, pictures: known, spans, kits: core.KITS, hints, team, marks: agents => minimap.loadMarks(BASE, agents) }); frame.close(); self.postMessage({ id, found });
  } catch (error) { self.postMessage({ id, failed: String(error?.message || error) }); }
};
