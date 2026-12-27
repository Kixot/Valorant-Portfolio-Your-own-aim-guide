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
  const reach = geometry => { if (!geometry.boundingSphere) geometry.computeBoundingSphere(); return geometry.boundingSphere.radius; };
  // Makes everything under a node cheap to draw. `cell` is how fine the shapes stay, in metres.
  const ease = (root, { cell = 0, glow = '', litter = false, soft = false } = {}) => root.traverse(node => {
    if (!node.isMesh || node.userData.eased) return; node.userData.eased = true; const first = [].concat(node.material)[0]; if (litter && node.isInstancedMesh && first.isMeshStandardMaterial && (!node.castShadow || soft && reach(node.geometry) < .35)) { node.visible = false; return; }
    if (cell && node.geometry.index && node.geometry.index.count > 2400) { let fine = cell; if (node.isInstancedMesh) { fine = reach(node.geometry) / (soft ? 6 : 9); } node.geometry = thin(node.geometry, fine); }
    node.material = Array.isArray(node.material) ? node.material.map(m => plain(m, glow)) : plain(node.material, glow); if (node.userData.real) node.userData.real = [].concat(node.userData.real).map(m => plain(m, glow))[0];
  });
  // A soft dark spot under someone, in place of a moving shadow.
  let spot = null; const patch = () => { if (!spot) { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64; const pen = canvas.getContext('2d'), fade = pen.createRadialGradient(32, 32, 4, 32, 32, 32); fade.addColorStop(0, 'rgba(0,0,0,.62)'); fade.addColorStop(1, 'rgba(0,0,0,0)'); pen.fillStyle = fade; pen.fillRect(0, 0, 64, 64); spot = [new T.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: new T.CanvasTexture(canvas), transparent: true, depthWrite: false })]; } const mesh = new T.Mesh(...spot); mesh.position.y = .02; mesh.userData.eased = true; return mesh; };
  // Without a graphics card the processor draws every corner and every pixel. So a still map is cut into blocks: a block out of view is
  // skipped, and inside a block the pieces are sorted by how wide they are, so that pieces thinner than a pixel can be left out.
  const cut = (root, side = 8) => {
    const blocks = [], made = [], v = new T.Vector3(), todo = []; root.updateMatrixWorld(true);
    root.traverse(node => { if (node.isMesh && !node.isInstancedMesh && !node.isSkinnedMesh && node.visible && !Array.isArray(node.material) && node.material.isMeshLambertMaterial && !node.material.transparent && node.geometry.index && node.geometry.index.count > 1800) todo.push(node); });
    for (const node of todo) {
      const { geometry } = node, index = geometry.index.array, at = geometry.attributes.position, count = at.count, world = new Float32Array(count * 3), root2 = new Int32Array(count), spot = new Map();
      for (let i = 0; i < count; i++) { v.fromBufferAttribute(at, i).applyMatrix4(node.matrixWorld); world[i * 3] = v.x; world[i * 3 + 1] = v.y; world[i * 3 + 2] = v.z; const key = Math.round(v.x * 500) + ',' + Math.round(v.y * 500) + ',' + Math.round(v.z * 500), first = spot.get(key); root2[i] = first === undefined ? i : first; if (first === undefined) spot.set(key, i); }
      const top = i => { while (root2[i] !== i) { root2[i] = root2[root2[i]]; i = root2[i]; } return i; }; for (let k = 0; k < index.length; k += 3) { const a = top(index[k]), b = top(index[k + 1]), c = top(index[k + 2]); root2[b] = a; root2[top(c)] = a; }
      const boxes = new Map(), box = i => { const id = top(i); let b = boxes.get(id); if (!b) boxes.set(id, b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]); return b; }; for (let i = 0; i < count; i++) { const b = box(i); for (let k = 0; k < 3; k++) { const p = world[i * 3 + k]; if (p < b[k]) b[k] = p; if (p > b[k + 3]) b[k + 3] = p; } }
      const wide = b => b.wide ??= [b[3] - b[0], b[4] - b[1], b[5] - b[2]].sort((x, y) => y - x)[1], cells = new Map();
      for (let k = 0; k < index.length; k += 3) { const a = index[k], b = index[k + 1], c = index[k + 2], x = (world[a * 3] + world[b * 3] + world[c * 3]) / 3, z = (world[a * 3 + 2] + world[b * 3 + 2] + world[c * 3 + 2]) / 3, key = Math.floor(x / side) + ',' + Math.floor(z / side); if (!cells.has(key)) cells.set(key, []); cells.get(key).push([wide(box(a)), a, b, c]); }
      for (const list of cells.values()) {
        list.sort((a, b) => b[0] - a[0]); const part = new T.BufferGeometry(), order = new (count > 65535 ? Uint32Array : Uint16Array)(list.length * 3), bounds = new T.Box3(); for (const [name, attribute] of Object.entries(geometry.attributes)) part.setAttribute(name, attribute);
        list.forEach(([, a, b, c], i) => { order[i * 3] = a; order[i * 3 + 1] = b; order[i * 3 + 2] = c; for (const p of [a, b, c]) bounds.expandByPoint(v.fromBufferAttribute(at, p)); }); part.setIndex(new T.BufferAttribute(order, 1)); part.boundingBox = bounds; part.boundingSphere = bounds.getBoundingSphere(new T.Sphere());
        const mesh = new T.Mesh(part, node.material); mesh.userData.eased = true; mesh.matrixAutoUpdate = false; mesh.matrix.copy(node.matrix); mesh.layers.mask = node.layers.mask; mesh.renderOrder = node.renderOrder; mesh.receiveShadow = node.receiveShadow; mesh.castShadow = false; node.parent.add(mesh); mesh.updateMatrixWorld(true); made.push(part);
        const steps = [.02, .04, .07, .1, .14, .2, .3, .5, .9].map(size => { let n = list.findIndex(item => item[0] < size); return [size, (n < 0 ? list.length : n) * 3]; }); blocks.push({ mesh, steps, all: list.length * 3, box: bounds.clone().applyMatrix4(node.matrixWorld) });
      }
      node.userData.whole = true;
    }
    // The whole meshes stay for the one time the shadow is drawn.
    const whole = todo, eye = new T.Vector3(); let shadow = true;
    const look = (camera, tall) => { eye.setFromMatrixPosition(camera.matrixWorld); const pixel = 2 * Math.tan(camera.fov * Math.PI / 360) / tall; for (const { mesh, steps, all, box } of blocks) { const thin = box.distanceToPoint(eye) * pixel * 1.1; let n = all; for (const [size, count] of steps) if (size <= thin) n = count; mesh.geometry.setDrawRange(0, n); mesh.visible = n > 0; } };
    const cast = on => { if (shadow === on) return; shadow = on; whole.forEach(node => { node.visible = on; }); }; cast(false);
    return { look, cast, dispose: () => made.forEach(part => part.dispose()), blocks };
  };
  // The sky, drawn last and only where nothing else is, looked up once per corner instead of once per pixel.
  const sky = root => root.traverse(node => { if (node.renderOrder !== -10 || node.userData.cheap) return; node.userData.cheap = true; node.renderOrder = 50; const { uniforms, side } = node.material; node.material = new T.ShaderMaterial({ side, depthWrite: false, uniforms, vertexShader: 'varying vec3 vDir; varying vec2 vAt; void main() { vDir = position; vAt = vec2(1. - uv.x, uv.y); vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position * 100., 1.); gl_Position = p.xyww; }', fragmentShader: 'varying vec3 vDir; varying vec2 vAt; uniform sampler2D tMap; uniform float uPower, uHaze; uniform vec3 uFog; void main() { vec3 c = texture2D(tMap, vAt).rgb; float top = max(max(c.r, c.g), c.b); top *= top; top *= top; c *= uPower * (1. + 3. * top * top); gl_FragColor = vec4(mix(c, uFog, uHaze * smoothstep(.42, -.02, normalize(vDir).y)), 1.); }' }); });
  // Sharp texture filtering is nearly free on a graphics card and very dear on a processor.
  const filter = (renderer, root, soft) => { const gl = renderer.getContext(), more = gl.getExtension('EXT_texture_filter_anisotropic'), seen = new Set(); root.traverse(node => { if (node.isMesh) [].concat(node.material).forEach(m => { if (m.map) seen.add(m.map); }); }); seen.forEach(map => { if (!!map.userData?.soft === soft) return; map.userData = { ...map.userData, sharp: map.userData?.sharp || map.anisotropy, soft }; map.anisotropy = soft ? 1 : map.userData.sharp; const own = renderer.properties.get(map).__webglTexture; if (own && more) { renderer.state.bindTexture(gl.TEXTURE_2D, own); gl.texParameterf(gl.TEXTURE_2D, more.TEXTURE_MAX_ANISOTROPY_EXT, map.anisotropy); } }); };
  scope.KixotScenLite = { cut, filter, sky, card, slowCard, soft: gl => SOFT.test(card(gl)), thin, plain, ease, patch };
})(globalThis);
