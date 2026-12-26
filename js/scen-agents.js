(function (scope) {
  'use strict';
  // Original Kixot agents. Each has three pieces of utility; `kind` is what the engine runs.
  // The title comes from the utility: whoever reveals is a Scanner, then smoke, then more attack than defense.
  const SCAN = ['reveal', 'sweep', 'watch'], ATTACK = ['dash', 'leap', 'flash', 'grenade', 'stun'], DEFENSE = ['heal', 'spring', 'cover', 'wall', 'slow', 'armour', 'trap', 'sensor', 'decoy', 'hologram'];
  const titleOf = utility => { const kinds = utility.map(item => item.kind), count = list => kinds.filter(kind => list.includes(kind)).length; return count(SCAN) ? 'Scanner' : kinds.includes('smoke') ? 'Smoker' : count(ATTACK) > count(DEFENSE) ? 'Assassin' : 'Guardian'; };
  const agents = [
    { id: 'kiran', name: 'Kiran', tint: '#e8a13a', crest: 'fin', utility: [
      { name: 'Slipstream', kind: 'dash', uses: 1, text: 'Burst the way you are moving.' }, { name: 'Sunspot', kind: 'flash', uses: 2, text: 'Throw a flare that blinds anyone looking at it.' }, { name: 'Kite', kind: 'leap', uses: 1, text: 'Jump high over cover.' }] },
    { id: 'moss', name: 'Moss', tint: '#6fa86b', crest: 'hood', utility: [
      { name: 'Mend', kind: 'heal', uses: 1, text: 'Get 60 health back over 3 seconds.' }, { name: 'Bramble', kind: 'slow', look: 'thorns', uses: 2, text: 'Grow a patch that slows anyone in it.' }, { name: 'Hedge', kind: 'wall', uses: 1, text: 'Raise a wall that lasts 12 seconds.' }] },
    { id: 'fathom', name: 'Fathom', tint: '#4f86b8', crest: 'dome', utility: [
      { name: 'Fogbank', kind: 'smoke', uses: 2, text: 'Drop a cloud nobody can see through.' }, { name: 'Undertow', kind: 'slow', look: 'water', uses: 1, text: 'Flood a patch that slows anyone in it.' }, { name: 'Ripple', kind: 'decoy', uses: 1, text: 'Fake footsteps that pull enemies away.' }] },
    { id: 'quill', name: 'Quill', tint: '#c9c4b4', crest: 'visor', utility: [
      { name: 'Ping dart', kind: 'reveal', uses: 2, text: 'Stick it anywhere. Everyone near it shows through walls.' }, { name: 'Trip bell', kind: 'sensor', uses: 1, text: 'Rings and marks the first enemy who walks past.' }, { name: 'Sunspot', kind: 'flash', uses: 1, text: 'Throw a flare that blinds anyone looking at it.' }] },
    { id: 'anvil', name: 'Anvil', tint: '#b4553f', crest: 'plate', utility: [
      { name: 'Shock pot', kind: 'grenade', uses: 2, text: 'Bounces, then blows. Clears corners.' }, { name: 'Brace', kind: 'armour', uses: 1, text: '50 extra armour for 8 seconds.' }, { name: 'Rumble', kind: 'stun', uses: 1, text: 'Shake everyone in front of you, even through walls.' }] },
    { id: 'loom', name: 'Loom', tint: '#8a6fb5', crest: 'scarf', utility: [
      { name: 'Mirror', kind: 'hologram', uses: 1, text: 'Send a copy running ahead of you.' }, { name: 'Snare', kind: 'trap', uses: 1, text: 'Holds and marks the first enemy who steps on it.' }, { name: 'Fogbank', kind: 'smoke', uses: 1, text: 'Drop a cloud nobody can see through.' }] },
    { id: 'cairn', name: 'Cairn', tint: '#b9a07c', crest: 'plate', utility: [
      { name: 'Drystone', kind: 'cover', uses: 2, text: 'Stack a low wall. Shoot over it, crouch to hide.' }, { name: 'Hearth', kind: 'spring', uses: 1, text: 'Set a warm lantern. Stand by it to heal for 8 seconds.' }, { name: 'Scree', kind: 'slow', look: 'stones', uses: 1, text: 'Spill loose rock that slows anyone in it.' }] },
    { id: 'lark', name: 'Lark', tint: '#5fb8b0', crest: 'visor', utility: [
      { name: 'Sounding', kind: 'sweep', uses: 2, text: 'Send a pulse ahead. Everyone it passes shows through walls.' }, { name: 'Lookout', kind: 'watch', uses: 1, text: 'Leave a lens behind. It marks anyone it can see.' }, { name: 'Backstep', kind: 'dash', back: true, uses: 1, text: 'Burst backwards, out of trouble.' }] }
  ].map(agent => ({ ...agent, title: titleOf(agent.utility) }));
  // damage is [body, head]; spread is in degrees standing still.
  const guns = [
    { id: 'monsoon', name: 'Monsoon', type: 'Rifle', damage: [40, 150], rate: 9.5, mag: 25, reload: 2.4, spread: .25, kick: .62, auto: true },
    { id: 'wasp', name: 'Wasp', type: 'SMG', damage: [26, 78], rate: 13, mag: 30, reload: 2.1, spread: .55, kick: .34, auto: true },
    { id: 'heron', name: 'Heron', type: 'Sniper', damage: [150, 255], rate: .95, mag: 5, reload: 3, spread: .03, loose: 3.4, settle: .24, kick: 3.4, auto: false },
    { id: 'ram', name: 'Ram', type: 'Shotgun', damage: [22, 44], pellets: 9, rate: 1.25, mag: 6, reload: 2.7, spread: 2.5, kick: 2.6, auto: false },
    { id: 'pip', name: 'Pip', type: 'Pistol', damage: [30, 105], rate: 6.5, mag: 14, reload: 1.6, spread: .4, kick: .5, auto: false }
  ];
  const api = Object.freeze({ agents, guns, titleOf });
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else scope.KixotScenAgents = api;
})(globalThis);
