(function (scope) {
  'use strict';
  // Original Kixot maps. Everything is in metres: a room is [name, x, z, width, depth] carved out of solid
  // ground, and a crate is [x, z, width, depth, height]. Rooms that touch are connected.
  const LOW = 1.1, TALL = 2.3;
  const maps = [
    {
      id: 'stepwell', name: 'Stepwell', w: 72, d: 56, wall: 4.6, tone: ['#b98f63', '#8d6a49', '#d9b98c'], sky: '#f1d9b5',
      attack: 'Bazaar', defend: 'Shrine', sites: { A: 'Upper court', B: 'Lower court' },
      rooms: [
        ['Bazaar', 24, 46, 24, 8], ['West steps', 4, 46, 20, 6], ['West lane', 4, 26, 8, 20], ['Upper court', 4, 10, 20, 16],
        ['South stair', 33, 36, 6, 10], ['The well', 28, 20, 16, 16], ['Arcade', 24, 20, 4, 5], ['Side gate', 44, 28, 6, 4],
        ['Lower court', 50, 14, 18, 18], ['East lane', 58, 32, 8, 20], ['East steps', 48, 46, 18, 6],
        ['Shrine', 28, 2, 18, 9], ['North stair', 33, 11, 6, 9], ['Pillar walk', 12, 4, 16, 6], ['Cistern', 46, 4, 14, 6], ['Cistern drop', 54, 10, 6, 4]
      ],
      crates: [
        [10, 14, 3, 2, TALL], [17, 18, 2, 3, LOW], [6, 20, 2, 2, TALL], [20, 12, 2, 2, LOW], [55, 18, 2, 3, TALL], [61, 23, 3, 2, LOW], [64, 16, 2, 2, TALL], [53, 27, 2, 2, LOW],
        [34, 26, 4, 4, LOW], [30, 32, 2, 2, TALL], [40, 22, 2, 2, TALL], [4, 36, 2, 2, TALL], [64, 40, 2, 2, TALL], [36, 6, 3, 2, LOW], [35, 48, 3, 2, LOW], [12, 48, 2, 2, LOW]
      ]
    },
    {
      id: 'railyard', name: 'Railyard', w: 84, d: 50, wall: 5, tone: ['#6f7b86', '#4c5661', '#a4adb5'], sky: '#c6d2dc',
      attack: 'Depot', defend: 'Control', sites: { A: 'Signal yard', B: 'Coal yard' },
      rooms: [
        ['Depot', 2, 18, 12, 14], ['North switch', 6, 4, 8, 14], ['North track', 14, 4, 30, 7], ['Signal yard', 44, 3, 20, 17],
        ['Middle track', 14, 21, 24, 7], ['Turntable', 36, 22, 14, 12], ['Gantry', 45, 20, 5, 2], ['Coal stairs', 45, 34, 5, 3],
        ['South switch', 6, 32, 8, 14], ['South track', 14, 38, 30, 7], ['Coal yard', 44, 37, 22, 11],
        ['Control', 72, 18, 10, 14], ['Platform', 64, 8, 14, 6], ['Platform stairs', 74, 14, 6, 4], ['Loading bay', 66, 40, 14, 6], ['Lift', 74, 32, 6, 8], ['Workshop', 50, 23, 22, 6]
      ],
      crates: [
        [49, 7, 2, 5, TALL], [57, 6, 3, 2, LOW], [55, 13, 4, 2, TALL], [61, 16, 2, 2, LOW], [48, 40, 3, 2, LOW], [55, 42, 2, 3, TALL], [61, 39, 3, 2, TALL], [52, 46, 2, 2, LOW],
        [41, 26, 4, 4, LOW], [38, 31, 2, 2, TALL], [24, 5, 5, 2, TALL], [35, 9, 3, 2, LOW], [23, 25, 5, 2, TALL], [26, 38, 5, 2, TALL], [36, 43, 3, 2, LOW], [60, 23, 3, 2, LOW], [76, 24, 2, 3, LOW]
      ]
    },
    {
      id: 'saltworks', name: 'Saltworks', w: 70, d: 60, wall: 4.4, tone: ['#a9b7b5', '#6d7f80', '#e3e8e4'], sky: '#dbe9ea',
      attack: 'Causeway', defend: 'Office', sites: { A: 'Drying floor', B: 'Brine tanks' },
      rooms: [
        ['Causeway', 26, 2, 20, 8], ['East pans', 46, 3, 18, 6], ['East path', 56, 9, 8, 13], ['Drying floor', 46, 22, 20, 15],
        ['West pans', 6, 3, 20, 6], ['West path', 6, 9, 8, 23], ['Brine tanks', 4, 32, 18, 18], ['Chute', 31, 10, 5, 8], ['Boiler room', 26, 18, 14, 14],
        ['Grate', 40, 24, 6, 4], ['Conveyor', 14, 20, 12, 4], ['Drain', 27, 32, 5, 8], ['Drain exit', 22, 36, 5, 4],
        ['Office', 28, 50, 18, 8], ['Brine path', 12, 50, 16, 5], ['Silo', 46, 51, 12, 5], ['Silo stairs', 52, 37, 6, 14], ['Spine', 35, 32, 5, 18]
      ],
      crates: [
        [51, 26, 2, 4, TALL], [58, 25, 3, 2, LOW], [62, 31, 2, 3, TALL], [55, 32, 3, 2, LOW], [8, 37, 3, 3, TALL], [15, 35, 2, 2, LOW], [14, 43, 3, 2, TALL], [6, 45, 2, 2, LOW],
        [31, 23, 4, 3, TALL], [37, 29, 2, 2, LOW], [27, 19, 2, 2, LOW], [60, 14, 2, 3, TALL], [6, 18, 2, 3, TALL], [35, 5, 3, 2, LOW], [36, 54, 3, 2, LOW], [35, 41, 2, 2, LOW]
      ]
    },
    {
      id: 'observatory', name: 'Observatory', w: 72, d: 60, wall: 4.8, tone: ['#77708f', '#4d4866', '#b7b0cc'], sky: '#3a3654',
      attack: 'Gate', defend: 'Roof', sites: { A: 'Telescope', B: 'Archive' },
      rooms: [
        ['Gate', 26, 50, 20, 8], ['Gate stairs', 33, 48, 6, 2], ['South ring', 22, 42, 28, 6], ['West ring', 22, 18, 6, 30], ['East ring', 44, 18, 6, 30], ['North ring', 22, 14, 28, 6],
        ['Dome', 31, 25, 10, 12], ['West door', 28, 29, 3, 4], ['East door', 41, 29, 3, 4], ['Telescope', 2, 14, 16, 18], ['Lens hall', 18, 22, 4, 4],
        ['Garden', 4, 32, 6, 22], ['West gate', 4, 52, 22, 5], ['Archive', 54, 20, 16, 18], ['Reading hall', 50, 26, 4, 4], ['Terrace', 62, 38, 6, 16], ['East gate', 46, 52, 22, 5],
        ['Roof', 27, 2, 18, 8], ['Roof stairs', 33, 10, 6, 4], ['West attic', 8, 4, 19, 5], ['Attic stairs', 8, 9, 5, 5], ['East attic', 45, 4, 19, 5], ['Stacks', 58, 9, 5, 11]
      ],
      crates: [
        [7, 18, 3, 3, TALL], [13, 27, 2, 2, LOW], [4, 26, 2, 2, TALL], [13, 17, 2, 2, LOW], [58, 25, 3, 3, TALL], [65, 23, 2, 2, LOW], [64, 32, 3, 2, TALL], [57, 34, 2, 2, LOW],
        [34, 29, 4, 4, TALL], [22, 34, 2, 2, LOW], [48, 34, 2, 2, LOW], [35, 14, 3, 2, LOW], [34, 45, 4, 2, TALL], [8, 44, 2, 2, TALL], [62, 46, 2, 2, TALL], [35, 5, 3, 2, LOW], [34, 54, 4, 2, LOW]
      ]
    }
  ];
  if (typeof module !== 'undefined' && module.exports) module.exports = maps;
  else scope.KixotScenMaps = maps;
})(globalThis);
