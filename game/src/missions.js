// Sorties over Kestrel Vale. Each mission sets a start state, an objective
// list the HUD tracks, and a scoring rule; main.js runs the flight model
// and asks this module what counts.

import { RING_COURSE, CARGO_PADS, FIELD_Y } from './world.js';

export const MISSIONS = [
  {
    id: 'rings',
    name: 'Ring Run',
    blurb: 'Thread all 8 ember rings round the vale. Clean lines and a ' +
           'fast clock pay; every ring banks time bonus.',
    goal: 'Fly through the gold ring',
    start: { pos: [0, 165, 420], headingDeg: 0, speed: 52, throttle: 0.72, gear: false },
    par: 150,
  },
  {
    id: 'cargo',
    name: 'Cargo Drop',
    blurb: 'Five villages wait on supplies. Line up, judge the wind, and ' +
           'drop a crate (Space) onto each orange pad.',
    goal: 'Drop cargo on the pads',
    start: { pos: [350, 320, 900], headingDeg: 55, speed: 50, throttle: 0.7, gear: false },
    par: 300,
  },
  {
    id: 'landing',
    name: 'Final Approach',
    blurb: 'Dusk circuit in a nor\'wester. Bring her down on runway 36, ' +
           'touch down in the bars, and roll to a stop.',
    goal: 'Land on runway 36 and stop',
    start: { pos: [420, 330, 3050], headingDeg: 352, speed: 46, throttle: 0.42, gear: true },
    par: 120,
  },
  {
    id: 'free',
    name: 'Free Flight',
    blurb: 'Cold start on the apron. Take off, explore the vale, buzz the ' +
           'harbour, and land when the tank says so.',
    goal: 'Explore Kestrel Vale',
    start: { pos: [0, FIELD_Y + 2.1, 330], headingDeg: 0, speed: 0, throttle: 0, gear: true },
    par: 0,
  },
];

export function freshMissionState(mission) {
  return {
    mission,
    rings: RING_COURSE.map((r) => ({ ...r, done: false })),
    pads: CARGO_PADS.map((p) => ({ ...p, done: false })),
    activeRing: mission.id === 'rings' ? 0 : -1,
    cratesLeft: mission.id === 'cargo' ? 9 : 0,
    score: 0,
    combo: 0,
    elapsed: 0,
    finished: false,
    message: '',
    messageUntil: 0,
  };
}

export function objectiveText(state) {
  const { mission } = state;
  if (state.finished) return 'Sortie complete';
  if (mission.id === 'rings') {
    const done = state.rings.filter((r) => r.done).length;
    return `Ring ${Math.min(done + 1, state.rings.length)} of ${state.rings.length} — follow the gold`;
  }
  if (mission.id === 'cargo') {
    const done = state.pads.filter((p) => p.done).length;
    return `Pads supplied ${done} of ${state.pads.length} · crates left ${state.cratesLeft}`;
  }
  if (mission.id === 'landing') return 'Land on runway 36, stop on the strip';
  return 'Free flight — land to refuel and repair';
}

export function progressText(state) {
  const { mission } = state;
  if (mission.id === 'rings') return `${state.rings.filter((r) => r.done).length}/${state.rings.length} rings`;
  if (mission.id === 'cargo') return `${state.pads.filter((p) => p.done).length}/${state.pads.length} pads`;
  return '';
}

// Ring pass test: the aircraft crossed the ring plane this step, within
// the hoop (with a little grace at the rim).
export function crossedRing(ring, prev, pos) {
  const h = ring.heading * Math.PI / 180;
  const n = [Math.sin(h), 0, -Math.cos(h)];        // ring facing direction
  const dPrev = (prev[0] - ring.x) * n[0] + (prev[2] - ring.z) * n[2];
  const dNow = (pos[0] - ring.x) * n[0] + (pos[2] - ring.z) * n[2];
  if (dPrev === 0 || Math.sign(dPrev) === Math.sign(dNow)) return null;
  const t = dPrev / (dPrev - dNow);
  const cx = prev[0] + (pos[0] - prev[0]) * t;
  const cy = prev[1] + (pos[1] - prev[1]) * t;
  const cz = prev[2] + (pos[2] - prev[2]) * t;
  const off = Math.hypot(cx - ring.x, cy - ring.y, cz - ring.z);
  return off <= ring.r + 4 ? { off, centre: [cx, cy, cz] } : null;
}

// Cargo scoring: bullseye pays most, rim still counts, outside is a miss.
export function scoreDrop(pad, x, z) {
  const d = Math.hypot(x - pad.x, z - pad.z);
  if (d > pad.r) return { hit: false, points: 0, dist: d };
  const quality = 1 - d / pad.r;
  return { hit: true, points: Math.round(300 + quality * 700), dist: d, quality };
}

// Touchdown grading for the landing sortie and free-flight arrivals.
export function gradeTouchdown({ sinkRate, speedKnots, centreOffset, alongRunway, gear }) {
  if (!gear) return { label: 'Belly landing!', points: 0, damage: 45 };
  let points = 1000;
  points -= Math.max(0, sinkRate - 1.2) * 260;
  points -= Math.max(0, speedKnots - 62) * 14;
  points -= Math.abs(centreOffset) * 16;
  points -= Math.max(0, alongRunway - 260) * 1.6;
  points = Math.max(0, Math.round(points));
  const label = points > 850 ? 'Greaser!' : points > 620 ? 'Smooth arrival'
    : points > 380 ? 'Firm touchdown' : points > 120 ? 'Heavy landing' : 'Arrival by impact';
  const damage = sinkRate > 4.5 ? 55 : sinkRate > 3.2 ? 30 : sinkRate > 2.4 ? 12 : 0;
  return { label, points, damage };
}

export function medalFor(score, mission) {
  if (mission.id === 'rings') return score >= 7200 ? 'Gold' : score >= 5600 ? 'Silver' : score >= 3800 ? 'Bronze' : '—';
  if (mission.id === 'cargo') return score >= 4200 ? 'Gold' : score >= 3200 ? 'Silver' : score >= 2000 ? 'Bronze' : '—';
  if (mission.id === 'landing') return score >= 850 ? 'Gold' : score >= 620 ? 'Silver' : score >= 380 ? 'Bronze' : '—';
  return '—';
}
