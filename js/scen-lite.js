(function (scope) {
  'use strict';
  // Everything that lets a slow computer play: fewer triangles, one simple light per surface, and shadows that are drawn once.
  const T = scope.THREE, thinned = new WeakMap(), plained = { true: new WeakMap(), false: new WeakMap() }, SOFT = /swiftshader|llvmpipe|softpipe|basic render|software/i;
  const card = gl => { const more = gl.getExtension('WEBGL_debug_renderer_info'); return String(more ? gl.getParameter(more.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); };
  // True when the browser draws 3D on the processor because graphics acceleration is off.
  const slowCard = () => { try { const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl2') || canvas.getContext('webgl'); if (!gl) return true; const slow = SOFT.test(card(gl)); gl.getExtension('WEBGL_lose_context')?.loseContext(); return slow; } catch { return false; } };
  // Points that sit within one cell of each other become one point, and the triangles that vanish are dropped. The points themselves are shared with the full model.
  const thin = (geometry, cell) => {
    if (!geometry.index || thinned.has(geometry)) return thinned.get(geometry) || geometry; const { position, uv, normal } = geometry.attributes, old = geometry.index, groups = geometry.groups.length ? geometry.groups : [{ start: 0, count: old.count, materialIndex: 0 }], index = [], parts = [], seen = new Map(), at = new Int32Array(position.count).fill(-1);
    const find = i => { if (at[i] >= 0) return at[i]; const key = Math.round(position.getX(i) / cell) + ',' + Math.round(position.getY(i) / cell) + ',' + Math.round(position.getZ(i) / cell) + (uv ? ',' + Math.round(uv.getX(i) * 7) + ',' + Math.round(uv.getY(i) * 7) : '') + (normal ? (normal.getX(i) > 0 ? 'x' : '') + (normal.getY(i) > 0 ? 'y' : '') + (normal.getZ(i) > 0 ? 'z' : '') : ''); if (!seen.has(key)) seen.set(key, i); return at[i] = seen.get(key); };
    for (const { start, count, materialIndex } of groups) { const from = index.length; for (let k = start; k < Math.min(start + count, old.count); k += 3) { const a = find(old.getX(k)), b = find(old.getX(k + 1)), c = find(old.getX(k + 2)); if (a !== b && b !== c && a !== c) index.push(a, b, c); } parts.push([from, index.length - from, materialIndex]); }
    const light = new T.BufferGeometry(); for (const [name, attribute] of Object.entries(geometry.attributes)) light.setAttribute(name, attribute); light.setIndex(new T.BufferAttribute(position.count > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1)); if (geometry.groups.length) parts.forEach(part => light.addGroup(...part)); light.boundingSphere = geometry.boundingSphere; light.boundingBox = geometry.boundingBox; thinned.set(geometry, light); return light;
  };
  const plain = (material, glow) => {
    if (!material || !material.isMeshStandardMaterial) return material; const kept = plained[!!glow]; if (kept.has(material)) return kept.get(material); const { map, color, vertexColors, side, transparent, opacity, alphaTest, depthWrite, emissive, emissiveMap, emissiveIntensity, polygonOffset, polygonOffsetFactor, polygonOffsetUnits } = material;
    const light = new T.MeshLambertMaterial({ map, color, vertexColors, side, transparent, opacity, alphaTest, depthWrite, emissive: glow ? new T.Color(glow) : emissive, emissiveMap: glow ? null : emissiveMap, emissiveIntensity: glow ? 1 : emissiveIntensity, polygonOffset, polygonOffsetFactor, polygonOffsetUnits }); light.color = color.clone().multiplyScalar(1 - .5 * material.metalness); kept.set(material, light); return light;
  };
  // Makes everything under a node cheap to draw. `cell` is how fine the shapes stay, in metres.
  const ease = (root, { cell = 0, glow = '', litter = false } = {}) => root.traverse(node => {
    if (!node.isMesh || node.userData.eased) return; node.userData.eased = true; const first = [].concat(node.material)[0]; if (litter && node.isInstancedMesh && !node.castShadow && first.isMeshStandardMaterial) { node.visible = false; return; }
    if (cell && node.geometry.index && node.geometry.index.count > 2400) { let fine = cell; if (node.isInstancedMesh) { node.geometry.boundingSphere || node.geometry.computeBoundingSphere(); fine = node.geometry.boundingSphere.radius / 9; } node.geometry = thin(node.geometry, fine); }
    node.material = Array.isArray(node.material) ? node.material.map(m => plain(m, glow)) : plain(node.material, glow); if (node.userData.real) node.userData.real = [].concat(node.userData.real).map(m => plain(m, glow))[0];
  });
  // A soft dark spot under someone, in place of a moving shadow.
  let spot = null; const patch = () => { if (!spot) { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64; const pen = canvas.getContext('2d'), fade = pen.createRadialGradient(32, 32, 4, 32, 32, 32); fade.addColorStop(0, 'rgba(0,0,0,.62)'); fade.addColorStop(1, 'rgba(0,0,0,0)'); pen.fillStyle = fade; pen.fillRect(0, 0, 64, 64); spot = [new T.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: new T.CanvasTexture(canvas), transparent: true, depthWrite: false })]; } const mesh = new T.Mesh(...spot); mesh.position.y = .02; mesh.userData.eased = true; return mesh; };
  scope.KixotScenLite = { card, slowCard, soft: gl => SOFT.test(card(gl)), thin, plain, ease, patch };
})(globalThis);
