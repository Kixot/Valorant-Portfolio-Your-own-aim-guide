(function (scope) {
  'use strict';
  // Loads the packed models (.kxm), textures and skies. Everything is fetched once and shared.
  const T = scope.THREE, ROOT = 'assets/scenarios/', cache = new Map(), once = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
  const model = file => once('m:' + file, async () => {
    const reply = await fetch(ROOT + file + '.kxm'); if (!reply.ok) throw new Error(file + ' did not load'); const data = await reply.arrayBuffer(), size = new DataView(data).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, size)));
    const view = key => { const [type, at, count] = head.views[key]; return new scope[type](data, 4 + size + at, count); }, { lo, hi, n, u: [u0, u1] } = head, p = view('P'), m = view('N'), t = view('U'), position = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) position[i * 3 + k] = lo[k] + p[i * 3 + k] / 65535 * (hi[k] - lo[k]); for (let k = 0; k < 2; k++) uv[i * 2 + k] = u0 + t[i * 2 + k] / 65535 * (u1 - u0); }
    const geometry = new T.BufferGeometry(); geometry.setAttribute('position', new T.BufferAttribute(position, 3)); geometry.setAttribute('normal', new T.BufferAttribute(new Int8Array(m), 4, true)); geometry.setAttribute('uv', new T.BufferAttribute(uv, 2)); geometry.setIndex(new T.BufferAttribute(view('I'), 1));
    if (head.bones) { geometry.setAttribute('skinIndex', new T.BufferAttribute(new Uint8Array(view('J')), 4)); geometry.setAttribute('skinWeight', new T.BufferAttribute(new Uint8Array(view('W')), 4, true)); }
    head.groups.forEach(([, start, count], i) => geometry.addGroup(start, count, i)); geometry.computeBoundingSphere(); return { geometry, parts: head.groups.map(group => group[0]), bones: head.bones, lo, hi };
  });
  const texture = (file, colour = true, options = {}) => once('t:' + file + (options.key || ''), () => new Promise(done => new T.TextureLoader().load(ROOT + file + '.webp', map => { map.encoding = colour ? T.sRGBEncoding : T.LinearEncoding; map.wrapS = map.wrapT = T.RepeatWrapping; map.anisotropy = 8; done(map); }, undefined, () => done(null))));
  // One physically based material from its colour, normal and packed roughness maps.
  const material = async (color, normal, orm, options = {}) => { const [map, bump, pack] = await Promise.all([texture(color), normal ? texture(normal, false) : null, orm ? texture(orm, false) : null]); return new T.MeshStandardMaterial({ map, normalMap: bump, roughnessMap: pack, metalnessMap: pack, roughness: 1, metalness: pack ? 1 : 0, ...options }); };
  // The small light map behind reflections: 128 by 64, four bytes a pixel.
  const glow = (renderer, mood) => once('e:' + mood, async () => {
    const bytes = new Uint8Array(await (await fetch(ROOT + 'sky/' + mood + '.rgbe')).arrayBuffer()), half = new Uint16Array(128 * 64 * 4), to = T.DataUtils.toHalfFloat; for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) { const a = (y * 128 + x) * 4, b = ((63 - y) * 128 + x) * 4, scale = bytes[a + 3] ? Math.pow(2, bytes[a + 3] - 136) : 0; for (let k = 0; k < 3; k++) half[b + k] = to(bytes[a + k] * scale); half[b + 3] = to(1); }
    const map = new T.DataTexture(half, 128, 64, T.RGBAFormat, T.HalfFloatType); map.mapping = T.EquirectangularReflectionMapping; map.magFilter = map.minFilter = T.LinearFilter; map.wrapS = T.RepeatWrapping; map.needsUpdate = true; const maker = new T.PMREMGenerator(renderer), result = maker.fromEquirectangular(map).texture; maker.dispose(); map.dispose(); return result;
  });
  scope.KixotScenAssets = { model, texture, material, glow, ROOT };
})(globalThis);
