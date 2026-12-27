// Reads the minimap away from the page, so nothing on it stops moving. It is given one whole frame at a time.
'use strict';
importScripts('vod-core.js', 'vod-minimap.js');
const core = self.KixotVodCore, minimap = self.KixotMinimap, BASE = '../assets/valorant/board/', spans = Object.fromEntries(core.MAPS.filter(map => map.span).map(map => [map.id, map.span]));
const pictures = () => minimap.load(BASE, core.MAPS.filter(map => !map.own).map(map => map.id), core.AGENTS.map(agent => agent.id));
const canvas = new OffscreenCanvas(minimap.SIZE, minimap.SIZE), ctx = canvas.getContext('2d', { willReadFrequently: true });
self.onmessage = async ({ data: { id, frame, hints, team } }) => {
  try {
    const known = await pictures(); if (!frame) { self.postMessage({ id, found: !!known }); return; } if (!known) throw new Error('pictures');
    const { width, height } = frame, grab = (place, size) => { canvas.width = canvas.height = size; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(frame, (place.x - place.w) * width, (place.y - place.h) * height, place.w * 2 * width, place.h * 2 * height, 0, 0, size, size); return ctx.getImageData(0, 0, size, size).data; };
    const found = await minimap.scene({ grab, width, height, pictures: known, spans, kits: core.KITS, hints, team, marks: agents => minimap.loadMarks(BASE, agents) }); frame.close(); self.postMessage({ id, found });
  } catch (error) { self.postMessage({ id, failed: String(error?.message || error) }); }
};
