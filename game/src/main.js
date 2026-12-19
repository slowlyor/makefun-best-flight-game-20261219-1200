// Emberwing — Ring Run over Kestrel Vale. Flight model, mission logic,
// collisions and the main loop. Rendering lives in render.js, instruments
// in hud.js, the island in world.js, sorties in missions.js.

import { Renderer, planeBasis } from './render.js';
import { Hud } from './hud.js';
import { Input } from './input.js';
import { FlightAudio } from './audio.js';
import {
  plantPines, buildVillage, scatterClouds, terrainHeight, groundHeight,
  onRunway, SEA_Y, FIELD_Y, RUNWAY, windVector,
} from './world.js';
import {
  MISSIONS, freshMissionState, crossedRing, scoreDrop, gradeTouchdown,
} from './missions.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const renderer = new Renderer(canvas, {
  trees: plantPines(), houses: buildVillage(), clouds: scatterClouds(),
});
const hud = new Hud(renderer.ctx);
const input = new Input(canvas);
const audio = new FlightAudio();
const wind = windVector();
const GRAV = 9.81;

const game = {
  mode: 'menu',                 // menu | fly | pause | help | debrief
  helpFrom: 'menu',
  view: 'chase',
  time: 0,
  propAngle: 0,
  plane: null,
  state: freshMissionState(MISSIONS[0]),
  crates: [],
  particles: [],
  target: null,
  crashed: false,
  endReason: '',
  endTimer: 0,
  hover: null,
  best: loadBest(),
  shot: null,
  stallBeepAt: 0,
  smokeAt: 0,
};

function loadBest() {
  try { return JSON.parse(localStorage.getItem('emberwing-best') || '{}'); }
  catch { return {}; }
}
function saveBest() {
  try { localStorage.setItem('emberwing-best', JSON.stringify(game.best)); } catch { /* private mode */ }
}

function newPlane(start) {
  return {
    pos: [...start.pos],
    heading: start.headingDeg * Math.PI / 180,
    pitch: 0, roll: 0,
    speed: start.speed, throttle: start.throttle,
    fuel: 100, damage: 0, gear: start.gear,
    airborne: start.speed > 5, vspeed: 0, agl: 0, stalled: false,
    touchdown: null, landedOnce: false,
  };
}

function startMission(mission) {
  game.state = freshMissionState(mission);
  game.plane = newPlane(mission.start);
  game.crates = [];
  game.particles = [];
  game.crashed = false;
  game.endReason = '';
  game.endTimer = 0;
  game.mode = 'fly';
  say(`${mission.name}. ${mission.goal}.`);
  flash(mission.name, 2.2);
}

function menuBackdrop() {
  // The Emberwing circles the vale behind the mission board.
  const t = game.time * 0.045;
  const r = 1500;
  game.plane = {
    pos: [Math.sin(t) * r, 330 + Math.sin(game.time * 0.11) * 26, Math.cos(t) * r],
    heading: t + Math.PI / 2 + Math.PI, pitch: 0.02, roll: -0.42,
    speed: 54, throttle: 0.74, fuel: 86, damage: 0, gear: false,
    airborne: true, vspeed: 0, agl: 300, stalled: false,
  };
  game.state = freshMissionState(MISSIONS[0]);
  game.state.rings[0].done = false;
}

function say(text) { statusEl.textContent = text; }
function flash(text, seconds = 2.4) {
  game.state.message = text;
  game.state.messageUntil = game.time + seconds;
}

function burst(pos, color, count, speed, size, life = 1) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, e = (Math.random() - 0.5) * 1.6;
    game.particles.push({
      pos: [...pos],
      vel: [Math.cos(a) * Math.cos(e) * speed, Math.sin(e) * speed + 2, Math.sin(a) * Math.cos(e) * speed],
      size: size * (0.6 + Math.random() * 0.8),
      life: life * (0.7 + Math.random() * 0.6),
      maxLife: life, color, alpha: 0.85,
    });
  }
}

// ---- flight model -----------------------------------------------------------

function stepFlight(dt) {
  const plane = game.plane;
  const state = game.state;
  const stick = input.stick();
  const rudder = input.rudder();
  plane.throttle = clamp(plane.throttle + input.throttleStep(dt), 0, 1);
  const prev = [...plane.pos];
  const knots = plane.speed * 1.944;

  if (plane.airborne) {
    // Stick demands bank and pitch; the airframe answers with lag, and
    // authority fades as the wing approaches the stall.
    const authority = clamp((plane.speed - 16) / 26, 0.25, 1);
    const rollTarget = stick.roll * 1.18;
    plane.roll += clamp(rollTarget - plane.roll, -2.4 * dt * authority, 2.4 * dt * authority);
    const pitchTarget = stick.pitch * 0.52 - (plane.stalled ? 0.34 : 0);
    plane.pitch += clamp(pitchTarget - plane.pitch, -1.5 * dt * authority, 1.5 * dt * authority);
    plane.pitch = clamp(plane.pitch, -0.85, 0.8);
    // Coordinated turn from bank, plus a bootful of rudder.
    const turnRate = Math.sin(plane.roll) * GRAV / Math.max(plane.speed, 20) * 1.12
      + rudder * 0.10 * authority;
    plane.heading += turnRate * dt;
    // Energy: thrust against drag and the gravity component along the path.
    const thrust = plane.fuel > 0 ? plane.throttle * 9.6 : 0;
    const drag = 0.00155 * plane.speed * plane.speed
      + (plane.gear ? 0.55 : 0)
      + Math.abs(Math.sin(plane.roll)) * 0.9
      + plane.damage * 0.008;
    plane.speed = clamp(plane.speed + (thrust - drag - GRAV * Math.sin(plane.pitch) * 0.62) * dt, 8, 92);
    plane.stalled = plane.speed < 28.5;
    const sink = plane.stalled ? (28.5 - plane.speed) * 0.55 : 0;
    plane.vspeed = plane.speed * Math.sin(plane.pitch) - sink;
    const horiz = plane.speed * Math.cos(plane.pitch);
    plane.pos[0] += (Math.sin(plane.heading) * horiz + wind.x) * dt;
    plane.pos[2] += (-Math.cos(plane.heading) * horiz + wind.z) * dt;
    plane.pos[1] += plane.vspeed * dt;
    plane.fuel = Math.max(0, plane.fuel - Math.pow(plane.throttle, 1.3) * 0.5 * dt);
    if (plane.stalled && game.time > game.stallBeepAt) {
      audio.stallBeep();
      game.stallBeepAt = game.time + 0.55;
      plane.roll += Math.sin(game.time * 23) * 0.012;   // buffet
    }
    if (Math.abs(plane.roll) > 0.85 && knots > 95) {
      // Wingtip vortices in a hard, fast turn.
      const basis = planeBasis(plane);
      for (const s of [-1, 1]) {
        game.particles.push({
          pos: [
            plane.pos[0] + basis.right[0] * s * 5.6 - basis.fwd[0] * 1,
            plane.pos[1] + basis.right[1] * s * 5.6,
            plane.pos[2] + basis.right[2] * s * 5.6 - basis.fwd[2] * 1,
          ],
          vel: [0, -0.4, 0], size: 0.7, life: 0.9, maxLife: 0.9,
          color: '#ffffff', alpha: 0.35,
        });
      }
    }
  } else {
    // Ground roll: steer with rudder/stick, brake with Space, rotate at 62 kt.
    plane.pitch += clamp(0 - plane.pitch, -dt, dt);
    plane.roll += clamp(0 - plane.roll, -dt, dt);
    const steer = (rudder + stick.roll * 0.7) * clamp(plane.speed / 14, 0, 1) * 0.5;
    plane.heading += steer * dt * (plane.speed > 1 ? 1 : 0);
    const thrust = plane.fuel > 0 ? plane.throttle * 8.4 : 0;
    const brake = input.held(' ') ? 7.5 : 0;
    const friction = 0.9 + 0.012 * plane.speed + brake;
    plane.speed = Math.max(0, plane.speed + (thrust - friction) * dt);
    if (plane.throttle < 0.05 && plane.speed < 0.4) plane.speed = 0;
    plane.pos[0] += Math.sin(plane.heading) * plane.speed * dt;
    plane.pos[2] += -Math.cos(plane.heading) * plane.speed * dt;
    plane.vspeed = 0;
    plane.stalled = false;
    plane.fuel = Math.max(0, plane.fuel - Math.pow(plane.throttle, 1.3) * 0.34 * dt);
    const gy = groundHeight(plane.pos[0], plane.pos[2]);
    plane.pos[1] = gy + (plane.gear ? 2.1 : 0.95);
    if (plane.speed > 31 && stick.pitch > -0.25) {
      plane.airborne = true;
      plane.pitch = Math.max(plane.pitch, 0.10);
      plane.pos[1] += 0.6;
      flash('Airborne', 1.4);
    }
    // Stopped on the strip: refuel, repair, and settle the landing sortie.
    if (plane.speed < 0.6 && onRunway(plane.pos[0], plane.pos[2], 6)) {
      if (plane.fuel < 99 || plane.damage > 1) {
        plane.fuel = Math.min(100, plane.fuel + dt * 22);
        plane.damage = Math.max(0, plane.damage - dt * 14);
        if (Math.floor(game.time * 2) !== Math.floor((game.time - dt) * 2)) {
          flash('Refuelling and patching up…', 0.6);
        }
      }
      if (state.mission.id === 'landing' && plane.landedOnce && !state.finished) {
        finishSortie(false, 'Down and stopped on runway 36. Welcome home.');
      }
    }
    if (plane.speed < 0.6 && state.mission.id === 'landing' && plane.landedOnce &&
        !onRunway(plane.pos[0], plane.pos[2], 30) && !state.finished) {
      finishSortie(true, 'Stopped off the strip — the sortie is lost.');
    }
  }

  plane.agl = plane.pos[1] - groundHeight(plane.pos[0], plane.pos[2]);
  if (plane.airborne) checkGroundContact(prev);
  if (plane.damage >= 100 && game.mode === 'fly') {
    crash('The airframe gave up.');
  }
  // Damage smoke trail.
  if (plane.damage > 48 && game.time > game.smokeAt) {
    game.smokeAt = game.time + 0.05;
    game.particles.push({
      pos: [...plane.pos], vel: [wind.x, 1.2, wind.z],
      size: 1.1, life: 1.6, maxLife: 1.6, color: '#3a4148', alpha: 0.5,
    });
  }
  state.elapsed += dt;
  return prev;
}

function checkGroundContact(prev) {
  const plane = game.plane;
  const gy = groundHeight(plane.pos[0], plane.pos[2]);
  const clearance = plane.gear ? 2.1 : 0.95;
  if (plane.pos[1] > gy + clearance) return;
  const sinkRate = -plane.vspeed;
  const knots = plane.speed * 1.944;
  const overSea = terrainHeight(plane.pos[0], plane.pos[2]) < SEA_Y;
  plane.pos[1] = gy + clearance;
  if (overSea) {
    crash('Ditched in the sea off Kestrel Vale.');
    return;
  }
  if (sinkRate > 7.6 || Math.abs(plane.roll) > 1.05 || plane.pitch < -0.55) {
    burst(plane.pos, '#e8730c', 42, 13, 2.2, 1.4);
    burst(plane.pos, '#3a4148', 30, 8, 2.8, 2.2);
    crash(sinkRate > 7.6 ? 'Flew her into the ground.' : 'Cartwheeled on touchdown.');
    return;
  }
  // A touchdown: grade it, bend something if it was heavy, keep rolling.
  plane.airborne = false;
  plane.landedOnce = true;
  const onStrip = onRunway(plane.pos[0], plane.pos[2], 4);
  const along = Math.abs(plane.pos[2]) + RUNWAY.length / 2 - 130;
  const grade = gradeTouchdown({
    sinkRate, speedKnots: knots,
    centreOffset: plane.pos[0] - RUNWAY.x,
    alongRunway: Math.max(0, along - RUNWAY.length / 2),
    gear: plane.gear,
  });
  plane.damage = Math.min(100, plane.damage + grade.damage + (onStrip ? 0 : 14));
  audio.thud(grade.damage > 10);
  if (grade.damage > 0) audio.scrape();
  burst([plane.pos[0], gy + 1, plane.pos[2]], '#cbb98f', 18, 6, 1.6, 1.1);
  if (onStrip && plane.gear) {
    if (game.state.mission.id === 'landing' || game.state.mission.id === 'free') {
      game.state.score += grade.points;
    }
    flash(`${grade.label}  +${grade.points}`, 3);
    plane.touchdown = grade;
  } else if (!plane.gear) {
    flash('Belly landing! She will not fly again today.', 3.4);
    plane.speed *= 0.45;
  } else {
    flash('Down in the rough — mind the airframe.', 2.8);
    plane.speed *= 0.7;
  }
  void prev;
}

function crash(reason) {
  if (game.mode !== 'fly') return;
  game.crashed = true;
  audio.crash();
  finishSortie(true, reason);
}

function finishSortie(lost, reason) {
  const state = game.state;
  if (state.finished) return;
  state.finished = true;
  game.crashed = lost;
  game.endReason = reason;
  if (!lost) {
    if (state.mission.par > 0 && state.elapsed < state.mission.par) {
      const bonus = Math.round((state.mission.par - state.elapsed) * 12);
      state.score += bonus;
      game.endReason = `${reason} Time bonus +${bonus}.`;
    }
    audio.fanfare();
    const prevBest = game.best[state.mission.id] || 0;
    if (state.score > prevBest) {
      game.best[state.mission.id] = state.score;
      saveBest();
    }
  }
  game.endTimer = 1.15;      // a beat to watch the result before the debrief
  say(reason);
}

// ---- mission checks -----------------------------------------------------------

function stepMissions(prev, dt) {
  const plane = game.plane;
  const state = game.state;
  game.target = null;

  if (state.mission.id === 'rings' && !state.finished) {
    const ring = state.rings[state.activeRing];
    if (ring) {
      game.target = { pos: [ring.x, ring.y, ring.z], label: `Ring ${state.activeRing + 1}` };
      const hit = plane.airborne ? crossedRing(ring, prev, plane.pos) : null;
      if (hit) {
        ring.done = true;
        state.combo += 1;
        const centreBonus = Math.round((1 - hit.off / ring.r) * 350);
        const points = 600 + centreBonus + state.combo * 40;
        state.score += points;
        burst(hit.centre, '#ffd23f', 34, 11, 1.5, 1.1);
        burst(hit.centre, '#7be0a3', 16, 7, 1.2, 1.3);
        audio.ringChime(state.combo);
        state.activeRing += 1;
        if (state.activeRing >= state.rings.length) {
          flash('Course complete!', 3);
          finishSortie(false, 'Every ring threaded, clean round the vale.');
        } else {
          flash(`Ring ${state.activeRing} clear  +${points}`, 2.2);
        }
        say(`Ring clear. Score ${state.score}.`);
      }
    }
  }

  if (state.mission.id === 'cargo') {
    const next = state.pads.find((p) => !p.done);
    if (next && !state.finished) {
      game.target = { pos: [next.x, next.y + 30, next.z], label: next.name };
    }
  }
  if (state.mission.id === 'landing' && !state.finished) {
    game.target = { pos: [RUNWAY.x, FIELD_Y + 26, RUNWAY.length / 2 - 130], label: 'Runway 36' };
  }

  // Falling crates: ballistic, then canopy drag and wind drift.
  for (const crate of game.crates) {
    if (crate.landed) continue;
    crate.age += dt;
    crate.spin += dt * 0.7;
    if (crate.age > 0.75) {
      crate.vel[1] += (-6.2 - crate.vel[1]) * dt * 1.8;
      crate.vel[0] += (wind.x - crate.vel[0]) * dt * 0.55;
      crate.vel[2] += (wind.z - crate.vel[2]) * dt * 0.55;
    } else {
      crate.vel[1] -= GRAV * dt;
    }
    crate.pos[0] += crate.vel[0] * dt;
    crate.pos[1] += crate.vel[1] * dt;
    crate.pos[2] += crate.vel[2] * dt;
    const gy = groundHeight(crate.pos[0], crate.pos[2]);
    if (crate.pos[1] <= gy + 1) {
      crate.pos[1] = gy + 1;
      crate.landed = true;
      burst(crate.pos, '#cbb98f', 14, 5, 1.3, 0.9);
      settleDrop(crate);
    }
  }
  game.crates = game.crates.filter((c) => !c.landed || game.time - c.landedAt < 6);
  for (const c of game.crates) if (c.landed && !c.landedAt) c.landedAt = game.time;

  if (state.mission.id === 'cargo' && !state.finished) {
    const allDone = state.pads.every((p) => p.done);
    const anyFalling = game.crates.some((c) => !c.landed);
    if (allDone) finishSortie(false, 'Every village supplied. Fine flying.');
    else if (state.cratesLeft <= 0 && !anyFalling) {
      finishSortie(true, 'Out of crates with pads still waiting.');
    }
  }
}

function settleDrop(crate) {
  const state = game.state;
  let best = null;
  for (const pad of state.pads) {
    if (pad.done) continue;
    const result = scoreDrop(pad, crate.pos[0], crate.pos[2]);
    if (!best || result.dist < best.result.dist) best = { pad, result };
  }
  if (best && best.result.hit) {
    best.pad.done = true;
    state.score += best.result.points;
    audio.cargoHit(best.result.quality);
    burst([best.pad.x, best.pad.y + 6, best.pad.z], '#7be0a3', 30, 9, 1.6, 1.2);
    flash(`${best.pad.name} supplied  +${best.result.points}`, 2.8);
    say(`${best.pad.name} supplied. Score ${state.score}.`);
  } else {
    audio.thud(false);
    flash(best ? `Missed by ${Math.round(best.result.dist - best.pad.r)} m` : 'Crate away', 2.4);
  }
}

function dropCrate() {
  const plane = game.plane;
  const state = game.state;
  if (state.mission.id !== 'cargo' || !plane.airborne || state.finished) return;
  if (state.cratesLeft <= 0) { flash('No crates left', 1.6); return; }
  state.cratesLeft -= 1;
  const basis = planeBasis(plane);
  game.crates.push({
    pos: [
      plane.pos[0] - basis.up[0] * 2,
      plane.pos[1] - basis.up[1] * 2 - 1,
      plane.pos[2] - basis.up[2] * 2,
    ],
    vel: [
      Math.sin(plane.heading) * plane.speed * Math.cos(plane.pitch) + wind.x,
      plane.vspeed,
      -Math.cos(plane.heading) * plane.speed * Math.cos(plane.pitch) + wind.z,
    ],
    spin: Math.random() * 3, age: 0, landed: false, landedAt: 0,
  });
  flash(`Crate away — ${state.cratesLeft} left`, 1.6);
}

// ---- input events ---------------------------------------------------------------

function handleEvents() {
  for (const ev of input.drainEvents()) {
    audio.unlock();
    if (ev.type === 'click') {
      const btn = hud.buttons.find((b) =>
        ev.x >= b.x && ev.x <= b.x + b.w && ev.y >= b.y && ev.y <= b.y + b.h);
      if (btn) { audio.click(); activate(btn.id); }
      continue;
    }
    const key = ev.key;
    if (game.mode === 'menu') {
      const idx = ['1', '2', '3', '4'].indexOf(key);
      if (idx >= 0) startMission(MISSIONS[idx]);
      else if (key === 'h') { game.helpFrom = 'menu'; game.mode = 'help'; }
      else if (key === 'enter') startMission(MISSIONS[0]);
      continue;
    }
    if (game.mode === 'help') {
      if (key === 'h' || key === 'escape' || key === 'p') game.mode = game.helpFrom;
      continue;
    }
    if (game.mode === 'pause') {
      if (key === 'p' || key === 'escape') game.mode = 'fly';
      else if (key === 'r') startMission(game.state.mission);
      else if (key === 'h') { game.helpFrom = 'pause'; game.mode = 'help'; }
      continue;
    }
    if (game.mode === 'debrief') {
      if (key === 'r') startMission(game.state.mission);
      else if (key === 'escape' || key === 'enter') toMenu();
      continue;
    }
    // Flying.
    if (key === 'c') game.view = game.view === 'chase' ? 'cockpit' : 'chase';
    else if (key === 'g' && game.plane.airborne) {
      game.plane.gear = !game.plane.gear;
      flash(game.plane.gear ? 'Gear down — three greens' : 'Gear up', 1.6);
    } else if (key === ' ' || key === 'b') dropCrate();
    else if (key === 'p') game.mode = 'pause';
    else if (key === 'h') { game.helpFrom = 'fly'; game.mode = 'help'; }
    else if (key === 'r') startMission(game.state.mission);
    else if (key === 'm') flash(audio.toggleMute() ? 'Sound off' : 'Sound on', 1.4);
    else if (key === 'escape') game.mode = 'pause';
    else if (/^[0-9]$/.test(key)) game.plane.throttle = Number(key) / 9 > 1 ? 1 : Number(key) / 9;
  }
}

function activate(id) {
  if (id.startsWith('mission:')) {
    startMission(MISSIONS.find((m) => m.id === id.slice(8)));
  } else if (id === 'resume') game.mode = 'fly';
  else if (id === 'restart') startMission(game.state.mission);
  else if (id === 'menu') toMenu();
  else if (id === 'help') { game.helpFrom = game.mode; game.mode = 'help'; }
  else if (id === 'close-help') game.mode = game.helpFrom === 'help' ? 'menu' : game.helpFrom;
}

function toMenu() {
  game.mode = 'menu';
  game.crates = [];
  game.particles = [];
  menuBackdrop();
}

// ---- screenshot staging ---------------------------------------------------------
// ?shot=cover|cockpit|cargo|landing|menu poses a real moment of play so the
// maker's screenshots are honest renders of the game itself.

function stageShot(name) {
  game.shot = name;
  if (name === 'menu') { toMenu(); game.time = 26; menuBackdrop(); return; }
  if (name === 'cargo') {
    startMission(MISSIONS[1]);
    Object.assign(game.plane, {
      pos: [1120, 285, 1460], heading: 132 * Math.PI / 180, pitch: -0.04, roll: 0.34,
      speed: 52, throttle: 0.72, gear: false, fuel: 74, airborne: true,
    });
    game.state.pads[1].done = true;
    game.state.pads[2].done = true;
    game.state.score = 2380;
    game.state.cratesLeft = 6;
    game.state.elapsed = 96;
    game.crates.push({
      pos: [1195, 240, 1545], vel: [18, -6, 20], spin: 0.8, age: 2, landed: false, landedAt: 0,
    });
    flash('Crate away — judge the drift', 99);
    const pad = game.state.pads[0];
    game.target = { pos: [pad.x, pad.y + 30, pad.z], label: pad.name };
    return;
  }
  if (name === 'landing') {
    startMission(MISSIONS[2]);
    Object.assign(game.plane, {
      pos: [16, 78, 770], heading: 3 * Math.PI / 180, pitch: -0.055, roll: -0.10,
      speed: 34, throttle: 0.34, gear: true, fuel: 58, airborne: true,
    });
    game.state.elapsed = 74;
    flash('Finals runway 36 — gear down', 99);
    game.target = { pos: [RUNWAY.x, FIELD_Y + 26, RUNWAY.length / 2 - 130], label: 'Runway 36' };
    return;
  }
  // cover and cockpit share the ring approach.
  startMission(MISSIONS[0]);
  Object.assign(game.plane, {
    pos: name === 'cockpit' ? [-12, 156, -840] : [-38, 152, -885],
    heading: 4 * Math.PI / 180, pitch: 0.03, roll: name === 'cockpit' ? -0.16 : 0.30,
    speed: 55, throttle: 0.78, gear: false, fuel: 82, airborne: true,
  });
  game.state.score = 1470;
  game.state.elapsed = 41;
  game.view = name === 'cockpit' ? 'cockpit' : 'chase';
  flash(name === 'cockpit' ? 'Ring 1 ahead — hold her steady' : 'Ring 1 — thread the gold', 99);
  const ring = game.state.rings[0];
  game.target = { pos: [ring.x, ring.y, ring.z], label: 'Ring 1' };
}

// ---- main loop --------------------------------------------------------------------

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

let lastTs = performance.now();
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = clamp((ts - lastTs) / 1000, 0, 0.05);
  lastTs = ts;
  if (renderer.W !== window.innerWidth || renderer.H !== window.innerHeight) renderer.resize();
  game.hover = input.mouseActive ? { x: input.mousePx, y: input.mousePy } : null;
  handleEvents();

  const flying = game.mode === 'fly';
  const backdrop = game.mode === 'menu' || game.mode === 'debrief';
  if (game.mode === 'menu') menuBackdrop();
  if ((flying || game.mode === 'debrief') && !game.shot) {
    const steps = 2;
    for (let i = 0; i < steps; i++) {
      const prev = stepFlight(dt / steps);
      if (flying) stepMissions(prev, dt / steps);
    }
    if (game.endTimer > 0) {
      game.endTimer -= dt;
      if (game.endTimer <= 0 && game.mode === 'fly') game.mode = 'debrief';
    }
  }
  if (game.mode !== 'pause' && game.mode !== 'help') {
    game.time += dt;
    const rpm = game.plane ? 4 + game.plane.throttle * 46 : 10;
    game.propAngle += rpm * dt;
    for (const cloud of renderer.clouds) {
      cloud.x += cloud.drift * dt;
      if (cloud.x > 6000) cloud.x = -6000;
    }
    for (const p of game.particles) {
      p.life -= dt / p.maxLife;
      p.pos[0] += p.vel[0] * dt;
      p.pos[1] += p.vel[1] * dt;
      p.pos[2] += p.vel[2] * dt;
      p.vel[1] -= dt * 1.2;
      p.size += dt * 0.8;
    }
    game.particles = game.particles.filter((p) => p.life > 0);
  }
  if (game.plane) audio.update(game.plane, game.plane.airborne);

  const view = game.mode === 'menu' ? 'orbit' : game.view;
  const cam = renderer.draw({
    plane: game.plane,
    view,
    time: game.time,
    propAngle: game.propAngle,
    rings: game.state.mission.id === 'rings' ? game.state.rings : [],
    activeRing: game.state.activeRing,
    pads: game.state.mission.id === 'cargo' ? game.state.pads : [],
    crates: game.crates,
    particles: game.particles,
  });
  const W = renderer.W, H = renderer.H;
  if (game.mode === 'menu') hud.drawMenu(game, W, H);
  else {
    if (game.view === 'cockpit' && game.mode !== 'debrief') hud.drawCockpit(game, W, H);
    hud.drawFlight(game, W, H, cam, renderer);
    if (game.mode === 'pause') hud.drawPause(game, W, H);
    else if (game.mode === 'help') hud.drawHelp(game, W, H);
    else if (game.mode === 'debrief') hud.drawDebrief(game, W, H);
  }
  void backdrop;
}

renderer.resize();
const shotParam = new URLSearchParams(location.search).get('shot');
if (shotParam) stageShot(shotParam);
else toMenu();
requestAnimationFrame(frame);
