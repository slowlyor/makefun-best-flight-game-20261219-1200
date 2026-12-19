// Kestrel Vale: the island the Emberwing flies over. Deterministic value-noise
// terrain with a flattened airfield, a lake-and-sea shoreline, pine stands,
// a harbour village, and the ring course / cargo pads the missions use.
// Coordinates: x east, y up, z south (north is -z). Units are metres.

export const SEA_Y = 2;
export const FIELD_Y = 14;                 // airfield plateau height
export const RUNWAY = { x: 0, z: 0, length: 920, width: 46, heading: 0 };
export const WORLD_R = 5200;               // island radius before open sea

// Small deterministic hash -> [0,1). Same island on every load.
function hash2(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function smooth(t) { return t * t * (3 - 2 * t); }

export function valueNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = smooth(x - ix), fz = smooth(z - iz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

export function fbm(x, z, octaves) {
  let sum = 0, amp = 0.5, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x, z);
    norm += amp;
    x = x * 2.03 + 17.3; z = z * 2.03 - 9.1;
    amp *= 0.5;
  }
  return sum / norm;
}

const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const lerp = (a, b, t) => a + (b - a) * t;

// A ridge running down the west side gives the valley its shape and a
// recognisable landmark on every circuit.
function ridge(x, z) {
  const spine = -1900 + 500 * Math.sin(z / 1600);
  const d = Math.abs(x - spine);
  return Math.max(0, 1 - d / 1500) ** 2 * 330;
}

export function terrainHeight(x, z) {
  const dist = Math.hypot(x, z);
  const island = clamp(1 - (dist - 2600) / 2400, 0, 1);      // fall to sea
  let h = 6 + fbm(x / 900 + 4.2, z / 900 - 1.7, 4) * 190;
  h += Math.max(0, fbm(x / 340 - 8.0, z / 340 + 3.3, 3) - 0.58) * 260;
  h += ridge(x, z);
  h = lerp(-26, h, island * island * (3 - 2 * island));
  // Carve the vale floor around the airfield so approaches stay flyable.
  const vale = clamp((dist - 700) / 1500, 0, 1);
  h = lerp(FIELD_Y + 4, h, 0.25 + 0.75 * vale);
  // Flatten the airfield plateau (runway, apron, hangars) with a soft rim.
  const dx = Math.max(0, Math.abs(x - RUNWAY.x) - 190);
  const dz = Math.max(0, Math.abs(z - RUNWAY.z) - 620);
  const rim = clamp(Math.hypot(dx, dz) / 420, 0, 1);
  h = lerp(FIELD_Y, h, smooth(rim));
  return h;
}

export function onRunway(x, z, margin = 0) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.width / 2 + margin &&
         Math.abs(z - RUNWAY.z) <= RUNWAY.length / 2 + margin;
}

export function groundHeight(x, z) {
  return Math.max(terrainHeight(x, z), SEA_Y);
}

// ---- scenery placement (deterministic, generated once) -------------------

function seededRandom(seed) {
  let s = seed | 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    return ((s >>> 0) / 4294967296);
  };
}

export function plantPines(count = 1500) {
  const rnd = seededRandom(20261219);
  const trees = [];
  let guard = 0;
  while (trees.length < count && guard++ < count * 30) {
    const a = rnd() * Math.PI * 2;
    const r = 500 + Math.pow(rnd(), 0.7) * 3600;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = terrainHeight(x, z);
    if (h < SEA_Y + 3 || h > 300) continue;
    if (Math.abs(x) < 320 && Math.abs(z) < 900) continue;      // keep field clear
    const density = fbm(x / 700 + 21, z / 700 - 13, 2);
    if (rnd() > density * 1.5) continue;
    trees.push({ x, z, y: h, s: 0.8 + rnd() * 0.9, tint: rnd() });
  }
  return trees;
}

export function buildVillage() {
  // Harbour village on the south-east shore plus airfield buildings.
  const rnd = seededRandom(777);
  const houses = [];
  const roofs = ['#b5502f', '#8c4a3a', '#c46a3d', '#7a5a44', '#a03d2e'];
  const walls = ['#e8dcc4', '#dfd2b8', '#f0e6d2', '#d9c8a8'];
  for (let i = 0; i < 46; i++) {
    const a = rnd() * Math.PI * 2, r = Math.pow(rnd(), 0.6) * 420;
    const x = 1750 + Math.cos(a) * r, z = 2050 + Math.sin(a) * r * 0.8;
    const h = terrainHeight(x, z);
    if (h < SEA_Y + 2) continue;
    houses.push({
      x, z, y: h, w: 16 + rnd() * 16, d: 14 + rnd() * 14,
      hgt: 9 + rnd() * 10, rot: Math.floor(rnd() * 4) * Math.PI / 2 + (rnd() - 0.5) * 0.3,
      roof: roofs[i % roofs.length], wall: walls[i % walls.length],
    });
  }
  // Lighthouse on the point, and the harbour jetty.
  houses.push({ x: 2280, z: 2620, y: terrainHeight(2280, 2620), w: 12, d: 12, hgt: 46, rot: 0, roof: '#c0392b', wall: '#f4f1e8', tower: true });
  // Airfield: two hangars, tower, fuel shed east of the runway.
  const field = [
    { x: 150, z: -260, w: 64, d: 48, hgt: 20, rot: 0, roof: '#5d6d7e', wall: '#aeb9c2', hangar: true },
    { x: 150, z: -150, w: 64, d: 48, hgt: 20, rot: 0, roof: '#6b7c8c', wall: '#bcc6cf', hangar: true },
    { x: 130, z: 40, w: 18, d: 18, hgt: 34, rot: 0, roof: '#34495e', wall: '#e8e2d0', tower: true },
    { x: 120, z: 150, w: 30, d: 22, hgt: 11, rot: 0, roof: '#b5502f', wall: '#e8dcc4' },
    { x: -140, z: 300, w: 40, d: 30, hgt: 13, rot: 0.2, roof: '#7a5a44', wall: '#dfd2b8' },
  ];
  for (const b of field) houses.push({ ...b, y: FIELD_Y });
  return houses;
}

export function scatterClouds(count = 70) {
  const rnd = seededRandom(4242);
  const clouds = [];
  for (let i = 0; i < count; i++) {
    clouds.push({
      x: (rnd() - 0.5) * 11000, z: (rnd() - 0.5) * 11000,
      y: 640 + rnd() * 420, s: 120 + rnd() * 230, drift: 2 + rnd() * 3,
    });
  }
  return clouds;
}

// ---- mission geometry ------------------------------------------------------

// Ring course: a circuit out over the vale, round the ridge shoulder,
// across the harbour and back to a final ring lined up with the runway.
export const RING_COURSE = [
  { x: 0,     y: 150, z: -1150, heading: 0 },
  { x: -650,  y: 230, z: -1900, heading: 315 },
  { x: -1550, y: 330, z: -1500, heading: 255 },
  { x: -1950, y: 300, z: -250,  heading: 185 },
  { x: -1250, y: 210, z: 850,   heading: 130 },
  { x: 150,   y: 260, z: 1650,  heading: 80 },
  { x: 1500,  y: 230, z: 1500,  heading: 35 },
  { x: 650,   y: 160, z: 750,   heading: 335 },
].map((r, i) => ({ ...r, r: 34, id: i }));

export const CARGO_PADS = [
  { x: 1750, z: 2050, name: 'Harbour pad' },
  { x: -1250, z: -1050, name: 'Ridge camp' },
  { x: 1150, z: -1350, name: 'North farm' },
  { x: -800, z: 1500, name: 'South meadow' },
  { x: 2100, z: -350, name: 'East beacon' },
].map((p, i) => ({ ...p, y: groundHeight(p.x, p.z), r: 55, id: i }));

export const WIND = { fromDeg: 320, knots: 9 };   // a steady nor'wester

export function windVector() {
  const to = (WIND.fromDeg + 180) * Math.PI / 180;
  const ms = WIND.knots * 0.514;
  return { x: Math.sin(to) * ms, z: -Math.cos(to) * ms };
}
