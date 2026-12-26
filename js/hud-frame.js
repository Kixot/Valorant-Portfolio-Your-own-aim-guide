// Worker for the round scan: turns a strip of video into a small picture for the text reader.
importScripts('hud-analysis.js');
const canvas = new OffscreenCanvas(420, 240);
let last = Promise.resolve();
self.onmessage = ({ data }) => {
  last = last.then(async () => {
    let image = null;
    try { self.KixotHudAnalysis.paint(canvas, data.strip, data.frame, data.boxes, data.area); image = await canvas.convertToBlob(); } catch {}
    data.strip.close(); self.postMessage({ id: data.id, image });
  });
};
