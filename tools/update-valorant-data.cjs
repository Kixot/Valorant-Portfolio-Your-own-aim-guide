// Copies the Valorant data the site needs from valorant-api.com into assets/valorant/,
// so the pages work on networks that cannot reach that service. Run it again after a
// new Vandal skin comes out:  node tools/update-valorant-data.cjs
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'assets', 'valorant');
const VANDAL = '9c82e19d-4575-0200-1a81-3eacf00cf872';
const json = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(url + ' answered ' + r.status); return (await r.json()).data; };
const image = async (url, file) => {
  const target = path.join(out, file);
  if (fs.existsSync(target)) return 'assets/valorant/' + file;
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' answered ' + r.status);
  const bytes = Buffer.from(await r.arrayBuffer());
  if (bytes.subarray(1, 4).toString('latin1') !== 'PNG') throw new Error(url + ' is not a PNG');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, bytes);
  return 'assets/valorant/' + file;
};

(async () => {
  const [weapon, tiers] = await Promise.all([
    json('https://valorant-api.com/v1/weapons/' + VANDAL),
    json('https://valorant-api.com/v1/contenttiers')
  ]);
  const data = { updated: new Date().toISOString().slice(0, 10), tiers: [], vandalSkins: [] };
  data.tiers = tiers.map((tier) => ({ uuid: tier.uuid, devName: tier.devName }));
  for (const skin of weapon.skins.filter((item) => item.displayName && !/^Random /i.test(item.displayName))) {
    // The Standard Vandal's own icon is a grey placeholder, so use its full render.
    const render = skin.chromas && skin.chromas[0] && skin.chromas[0].fullRender;
    const source = (/^Standard /.test(skin.displayName) && render) || skin.displayIcon || (skin.chromas && skin.chromas[0] && skin.chromas[0].fullRender) || (skin.levels && skin.levels[0] && skin.levels[0].displayIcon);
    data.vandalSkins.push({ displayName: skin.displayName, contentTierUuid: skin.contentTierUuid, displayIcon: source ? await image(source, 'skins/' + skin.uuid + '.png') : null });
  }
  fs.writeFileSync(path.join(out, 'data.json'), JSON.stringify(data));
  console.log(data.vandalSkins.length + ' Vandal skins saved to assets/valorant/');
})().catch((error) => { console.error(error.message); process.exit(1); });
