// Mochi's Paper Skies — course data, zones, tuning.
// A paper plane flown by Mochi the cat, chase view, three zones and a
// rooftop runway landing at the end of the route.

export const COURSE = {
  length: 5600,          // metres to the runway threshold
  runwayEnd: 6100,       // end of the landing strip
  cruiseSpeed: 46,       // m/s
  boostSpeed: 74,
  slowSpeed: 30,
  maxAlt: 120,
  minAlt: 4,
  trackHalfWidth: 34,    // lateral metres either side of the route line
  startFuel: 100,
  fuelDrain: 1.55,       // per second at cruise
  boostDrain: 3.4,
  hull: 3,
};

export const ZONES = [
  {
    id: 'rooftops', name: 'Zone 1 · Rooftop City', from: 0, to: 1850,
    skyTop: '#2e2a63', skyMid: '#b34a6e', skyLow: '#ffb36b',
    sun: '#ffd98a', ground: '#4a3358', groundFar: '#7a4a63',
    building: ['#5b3a63', '#6e4468', '#4c3159', '#7d4f6a'],
    roof: '#8a5a72', accent: '#ffd166', fog: 'rgba(255,150,110,0.16)',
    blurb: 'Thread the rings over the chimneys at sunset.',
  },
  {
    id: 'harbor', name: 'Zone 2 · Lantern Harbor', from: 1850, to: 3750,
    skyTop: '#12294f', skyMid: '#1d5a7a', skyLow: '#f2a65a',
    sun: '#ffe3a3', ground: '#14384f', groundFar: '#1d5a7a',
    building: ['#1d4258', '#27536b', '#17364a', '#2f5f78'],
    roof: '#c96f4a', accent: '#7fe7dc', fog: 'rgba(90,180,200,0.14)',
    blurb: 'Skim the masts, dodge kites and harbour cranes.',
  },
  {
    id: 'storm', name: 'Zone 3 · Storm Clouds', from: 3750, to: 5600,
    skyTop: '#14162e', skyMid: '#33355e', skyLow: '#6b6f9e',
    sun: '#e8ecff', ground: '#23233f', groundFar: '#3a3d63',
    building: ['#2c2c4a', '#36365a', '#242442', '#40406a'],
    roof: '#565a8a', accent: '#ffe45e', fog: 'rgba(150,160,220,0.18)',
    blurb: 'Ride the gusts, barrel-roll past the crows.',
  },
];

export function zoneAt(dist) {
  for (const z of ZONES) if (dist >= z.from && dist < z.to) return z;
  return ZONES[ZONES.length - 1];
}

// Deterministic RNG so every run (and every screenshot) reads the same sky.
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Build the whole course up front: rings, pickups, hazards, scenery.
export function buildCourse(seed) {
  const rnd = makeRng(seed);
  const rings = [];
  let x = 0, alt = 52;
  for (let d = 260; d < COURSE.length - 120; d += 215) {
    x = clamp(x + (rnd() - 0.5) * 34, -22, 22);
    alt = clamp(alt + (rnd() - 0.5) * 44, 22, 92);
    rings.push({ dist: d, x, alt, r: 13, state: 'open' }); // open|hit|missed
  }
  const pickups = [];
  for (let d = 380; d < COURSE.length - 80; d += 170) {
    const kind = rnd() < 0.62 ? 'fish' : (rnd() < 0.72 ? 'star' : 'upgrade');
    pickups.push({
      dist: d + rnd() * 60,
      x: clamp((rnd() - 0.5) * 46, -26, 26),
      alt: 20 + rnd() * 72,
      kind,
      upgrade: ['wing', 'magnet', 'shield'][Math.floor(rnd() * 3)],
      taken: false,
    });
  }
  const hazards = [];
  for (let d = 520; d < COURSE.length - 60; d += 300) {
    const roll = rnd();
    const kind = roll < 0.42 ? 'crow' : (roll < 0.72 ? 'kite' : 'chimney');
    hazards.push({
      dist: d + rnd() * 90,
      x: clamp((rnd() - 0.5) * 44, -25, 25),
      alt: kind === 'chimney' ? 0 : 24 + rnd() * 62,
      kind,
      phase: rnd() * Math.PI * 2,
      passed: false,
    });
  }
  const scenery = [];
  for (let d = -120; d < COURSE.runwayEnd + 500; d += 46) {
    for (const side of [-1, 1]) {
      if (rnd() < 0.18) continue;
      scenery.push({
        dist: d + rnd() * 26,
        x: side * (42 + rnd() * 95),
        w: 22 + rnd() * 30,
        h: 16 + rnd() * 46,
        tone: Math.floor(rnd() * 4),
        windows: 2 + Math.floor(rnd() * 5),
        seed: rnd(),
      });
    }
  }
  const clouds = [];
  for (let i = 0; i < 90; i++) {
    clouds.push({
      dist: rnd() * (COURSE.runwayEnd + 600),
      x: (rnd() - 0.5) * 340,
      alt: 78 + rnd() * 70,
      s: 26 + rnd() * 60,
      seed: rnd(),
    });
  }
  return { rings, pickups, hazards, scenery, clouds };
}

export function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
export function lerp(a, b, t) { return a + (b - a) * t; }
