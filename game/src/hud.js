// Instruments and screens: airspeed/altitude tapes, compass ribbon, pitch
// ladder, throttle-fuel-damage bars, a vale minimap, the mission panel,
// cockpit gauges, and the menu / pause / help / debrief overlays.

import { RUNWAY, FIELD_Y, WIND } from './world.js';
import { MISSIONS, objectiveText, progressText, medalFor } from './missions.js';

const INK = 'rgba(10,22,34,0.72)';
const PAPER = '#f4ecd8';
const AMBER = '#ffb84d';
const GOLD = '#ffd23f';
const MINT = '#7be0a3';
const RED = '#ff5a4d';

export class Hud {
  constructor(ctx) {
    this.ctx = ctx;
    this.buttons = [];
  }

  panel(x, y, w, h, r = 10) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.strokeStyle = 'rgba(244,236,216,0.28)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  text(str, x, y, size = 15, color = PAPER, align = 'left', weight = 600) {
    const ctx = this.ctx;
    ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }

  button(id, x, y, w, h, label, sub, hover) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 12);
    ctx.fillStyle = hover ? 'rgba(217,83,30,0.92)' : 'rgba(16,34,52,0.88)';
    ctx.fill();
    ctx.strokeStyle = hover ? GOLD : 'rgba(244,236,216,0.4)';
    ctx.lineWidth = hover ? 2 : 1;
    ctx.stroke();
    this.text(label, x + 18, y + (sub ? h / 2 - 13 : h / 2), 19, '#fff', 'left', 700);
    if (sub) this.text(sub, x + 18, y + h / 2 + 15, 12.5, 'rgba(244,236,216,0.85)', 'left', 500);
    this.buttons.push({ id, x, y, w, h });
  }

  // ---- in-flight HUD -------------------------------------------------------

  drawFlight(game, W, H, cam, renderer) {
    const { plane, state } = game;
    const knots = plane.speed * 1.944;
    const altFt = Math.max(0, (plane.pos[1] - FIELD_Y) * 3.281);
    const headingDeg = ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;

    this.compass(W, headingDeg);
    this.tape(26, H / 2, knots, 'KT', 10, (v) => Math.round(v), knots < 58 && plane.airborne);
    this.tape(W - 26, H / 2, altFt, 'FT', 100, (v) => Math.round(v / 10) * 10, false, true);
    this.pitchLadder(W, H, plane);
    this.missionPanel(game, W);
    if (game.view !== 'cockpit') this.bars(game, H);
    this.minimap(game, W, H);
    this.targetMarker(game, cam, renderer);
    this.warnings(game, W, H);
    if (state.message && game.time < state.messageUntil) {
      this.text(state.message, W / 2, H * 0.24, 30, GOLD, 'center', 800);
    }
    // View + control hints, quiet in the corner.
    this.text(`${game.view === 'cockpit' ? 'COCKPIT' : 'CHASE'} · C camera · P pause · H help`,
      W / 2, H - 16, 12, 'rgba(244,236,216,0.75)', 'center', 500);
  }

  compass(W, headingDeg) {
    const ctx = this.ctx;
    const w = Math.min(460, W * 0.44), x = W / 2 - w / 2, y = 14;
    this.panel(x, y, w, 40, 9);
    const pxPerDeg = w / 90;
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x, y, w, 40, 9); ctx.clip();
    for (let d = -60; d <= 60; d += 5) {
      const heading = ((Math.round(headingDeg / 5) * 5 + d) % 360 + 360) % 360;
      const offset = ((heading - headingDeg + 540) % 360) - 180;
      const sx = W / 2 + offset * pxPerDeg;
      if (sx < x + 4 || sx > x + w - 4) continue;
      const major = heading % 30 === 0;
      ctx.strokeStyle = major ? PAPER : 'rgba(244,236,216,0.5)';
      ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(sx, y + (major ? 8 : 14));
      ctx.lineTo(sx, y + 22);
      ctx.stroke();
      if (major) {
        const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[heading] ?? String(heading / 10).padStart(2, '0');
        this.text(label, sx, y + 31, 12, heading % 90 === 0 ? GOLD : PAPER, 'center', 700);
      }
    }
    ctx.restore();
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 7, y); ctx.lineTo(W / 2 + 7, y); ctx.lineTo(W / 2, y + 10);
    ctx.closePath(); ctx.fill();
    this.text(`${String(Math.round(headingDeg)).padStart(3, '0')}°`, W / 2 + w / 2 + 34, y + 20, 15, PAPER, 'left', 700);
  }

  tape(cx, cy, value, unit, step, fmt, alert, rightSide = false) {
    const ctx = this.ctx;
    const h = 300, w = 74;
    const x = rightSide ? cx - w : cx;
    this.panel(x, cy - h / 2, w, h, 10);
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x, cy - h / 2, w, h, 10); ctx.clip();
    const pxPerUnit = step === 10 ? 2.6 : 0.30;
    const first = Math.floor((value - h / 2 / pxPerUnit) / step) * step;
    for (let v = first; v < value + h / 2 / pxPerUnit + step; v += step) {
      if (v < 0) continue;
      const sy = cy + (value - v) * pxPerUnit;
      const major = (v / step) % (step === 10 ? 2 : 5) === 0;
      ctx.strokeStyle = 'rgba(244,236,216,0.65)';
      ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath();
      const tickX = rightSide ? x + w - (major ? 18 : 11) : x + (major ? 18 : 11);
      ctx.moveTo(rightSide ? x + w : x, sy); ctx.lineTo(tickX, sy); ctx.stroke();
      if (major) this.text(String(fmt(v)), rightSide ? x + w - 24 : x + 24, sy, 12.5, PAPER, rightSide ? 'right' : 'left', 600);
    }
    ctx.restore();
    // Current-value window.
    ctx.beginPath();
    ctx.roundRect(x + 4, cy - 17, w - 8, 34, 7);
    ctx.fillStyle = alert ? RED : '#12314d';
    ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 1.6; ctx.stroke();
    this.text(String(Math.round(value)), x + w / 2 - 8, cy, 19, '#fff', 'center', 800);
    this.text(unit, x + w - 14, cy + 1, 10, AMBER, 'center', 700);
  }

  pitchLadder(W, H, plane) {
    const ctx = this.ctx;
    const cx = W / 2, cy = H / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-plane.roll * 0.85);
    const pxPerRad = H * 0.62;
    for (const deg of [-20, -10, 0, 10, 20]) {
      const y = (plane.pitch - deg * Math.PI / 180) * pxPerRad;
      if (Math.abs(y) > H * 0.3) continue;
      const half = deg === 0 ? 120 : 62;
      ctx.strokeStyle = deg === 0 ? 'rgba(123,224,163,0.95)' : 'rgba(244,236,216,0.55)';
      ctx.lineWidth = deg === 0 ? 2.4 : 1.6;
      ctx.beginPath();
      ctx.moveTo(-half, y); ctx.lineTo(-26, y);
      ctx.moveTo(26, y); ctx.lineTo(half, y);
      if (deg !== 0) {
        const tick = deg > 0 ? 8 : -8;
        ctx.moveTo(-half, y); ctx.lineTo(-half, y + tick);
        ctx.moveTo(half, y); ctx.lineTo(half, y + tick);
      }
      ctx.stroke();
      if (deg !== 0) this.text(String(Math.abs(deg)), half + 16, y, 11, 'rgba(244,236,216,0.8)', 'left', 600);
    }
    ctx.restore();
    // Fixed aircraft symbol at centre.
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 44, cy); ctx.lineTo(cx - 14, cy); ctx.lineTo(cx - 14, cy + 9);
    ctx.moveTo(cx + 44, cy); ctx.lineTo(cx + 14, cy); ctx.lineTo(cx + 14, cy + 9);
    ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(cx, cy, 3.4, 0, Math.PI * 2); ctx.fill();
  }

  missionPanel(game, W) {
    const { state, plane } = game;
    const w = 330;
    this.panel(18, 16, w, 96, 12);
    this.text(state.mission.name.toUpperCase(), 36, 38, 15, AMBER, 'left', 800);
    this.text(objectiveText(state), 36, 62, 14.5, PAPER, 'left', 600);
    const mins = Math.floor(state.elapsed / 60), secs = Math.floor(state.elapsed % 60);
    const clock = `${mins}:${String(secs).padStart(2, '0')}`;
    this.text(`Score ${state.score}   ${progressText(state)}   ${clock}`,
      36, 88, 14, MINT, 'left', 700);
    void plane; void W;
  }

  bars(game, H) {
    const { plane } = game;
    const x = 18, w = 210;
    let y = H - 128;
    this.panel(x, y - 12, w + 18, 116, 12);
    const bar = (label, frac, color, valueText) => {
      this.text(label, x + 12, y + 8, 11.5, 'rgba(244,236,216,0.85)', 'left', 700);
      this.text(valueText, x + w - 2, y + 8, 11.5, PAPER, 'right', 700);
      const ctx = this.ctx;
      ctx.beginPath(); ctx.roundRect(x + 12, y + 16, w - 16, 9, 4);
      ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill();
      ctx.beginPath(); ctx.roundRect(x + 12, y + 16, Math.max(0, (w - 16) * frac), 9, 4);
      ctx.fillStyle = color; ctx.fill();
      y += 34;
    };
    bar('THROTTLE', plane.throttle, AMBER, `${Math.round(plane.throttle * 100)}%`);
    bar('FUEL', plane.fuel / 100, plane.fuel < 18 ? RED : MINT, `${Math.round(plane.fuel)}%`);
    bar('AIRFRAME', 1 - plane.damage / 100, plane.damage > 60 ? RED : '#7fc4d8',
      plane.damage <= 1 ? 'sound' : `${Math.round(plane.damage)}% dmg`);
  }

  minimap(game, W, H) {
    const ctx = this.ctx;
    const size = 168, x = W - size - 18, y = H - size - 18;
    this.panel(x, y, size, size, 12);
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x, y, size, size, 12); ctx.clip();
    ctx.fillStyle = 'rgba(46,111,158,0.55)';
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = 'rgba(93,138,76,0.9)';
    ctx.beginPath();
    ctx.ellipse(x + size / 2, y + size / 2, size * 0.44, size * 0.47, 0.3, 0, Math.PI * 2);
    ctx.fill();
    const scale = size / 9200;
    const map = (wx, wz) => [x + size / 2 + wx * scale, y + size / 2 + wz * scale];
    // Runway.
    const [rx, ry] = map(RUNWAY.x, RUNWAY.z);
    ctx.fillStyle = '#e8e2d0';
    ctx.fillRect(rx - 2, ry - RUNWAY.length / 2 * scale, 4, RUNWAY.length * scale);
    // Rings and pads.
    game.state.rings.forEach((ring, i) => {
      if (game.state.mission.id !== 'rings') return;
      const [sx, sy] = map(ring.x, ring.z);
      ctx.beginPath(); ctx.arc(sx, sy, i === game.state.activeRing ? 5.5 : 3.6, 0, Math.PI * 2);
      ctx.fillStyle = ring.done ? MINT : i === game.state.activeRing ? GOLD : 'rgba(127,196,216,0.9)';
      ctx.fill();
    });
    if (game.state.mission.id === 'cargo') {
      for (const pad of game.state.pads) {
        const [sx, sy] = map(pad.x, pad.z);
        ctx.beginPath(); ctx.arc(sx, sy, 5, 0, Math.PI * 2);
        ctx.fillStyle = pad.done ? MINT : '#ff8c1a';
        ctx.fill();
      }
    }
    // Aircraft arrow.
    const [px, py] = map(game.plane.pos[0], game.plane.pos[2]);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(game.plane.heading);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#d9531e'; ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3.5); ctx.lineTo(-6, 7);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.restore();
    this.text('N', x + size / 2, y + 12, 11, PAPER, 'center', 800);
    this.text(`wind ${WIND.fromDeg}°/${WIND.knots}kt`, x + size / 2, y + size - 11, 10.5,
      'rgba(244,236,216,0.8)', 'center', 600);
  }

  targetMarker(game, cam, renderer) {
    const target = game.target;
    if (!target || !cam) return;
    const c = renderer.toCam(cam, target.pos);
    const ctx = this.ctx;
    const dist = Math.hypot(
      target.pos[0] - game.plane.pos[0],
      target.pos[1] - game.plane.pos[1],
      target.pos[2] - game.plane.pos[2]);
    let sx, sy, behind = c[2] <= 2;
    if (behind) {
      // Clamp an edge arrow toward the target when it is behind the camera.
      sx = renderer.W / 2 + (c[0] >= 0 ? 1 : -1) * renderer.W * 0.36;
      sy = renderer.H * 0.42;
    } else {
      [sx, sy] = renderer.project(cam, c);
      sx = Math.max(70, Math.min(renderer.W - 70, sx));
      sy = Math.max(80, Math.min(renderer.H - 90, sy));
    }
    const pulse = 1 + 0.12 * Math.sin(game.time * 5);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(pulse, pulse);
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(0, -17); ctx.lineTo(17, 0); ctx.lineTo(0, 17); ctx.lineTo(-17, 0);
    ctx.closePath(); ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    this.text(`${target.label} ${(dist / 1000).toFixed(1)} km`, sx, sy + 32, 13, GOLD, 'center', 700);
  }

  warnings(game, W, H) {
    const { plane } = game;
    const notes = [];
    if (plane.stalled && plane.airborne) notes.push(['STALL', RED]);
    else if (plane.airborne && plane.agl < 55 && plane.vspeed < -7) notes.push(['PULL UP', RED]);
    if (plane.fuel <= 0) notes.push(['ENGINE STARVED — GLIDE!', RED]);
    else if (plane.fuel < 15) notes.push(['LOW FUEL', AMBER]);
    if (plane.airborne && !plane.gear && plane.agl < 130 && plane.speed * 1.944 < 85) {
      notes.push(['GEAR UP — press G', AMBER]);
    }
    if (plane.damage > 65) notes.push(['AIRFRAME CRITICAL', RED]);
    notes.forEach(([label, color], i) => {
      const y = H * 0.335 + i * 34;
      const w = 300;
      this.panel(W / 2 - w / 2, y - 15, w, 30, 8);
      const blink = Math.sin(game.time * 7) > -0.35;
      this.text(label, W / 2, y, 16, blink ? color : PAPER, 'center', 800);
    });
  }

  // ---- cockpit -------------------------------------------------------------

  drawCockpit(game, W, H) {
    const ctx = this.ctx;
    const { plane } = game;
    // Windscreen pillars and glareshield.
    const dashY = H * 0.70;
    ctx.fillStyle = '#1d2733';
    ctx.beginPath();
    ctx.moveTo(0, H); ctx.lineTo(0, dashY + 40);
    ctx.quadraticCurveTo(W * 0.5, dashY - 58, W, dashY + 40);
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,184,77,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, dashY + 40);
    ctx.quadraticCurveTo(W * 0.5, dashY - 58, W, dashY + 40);
    ctx.stroke();
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#232f3d';
      ctx.beginPath();
      const x0 = W / 2 + s * W * 0.485;
      ctx.moveTo(x0, 0); ctx.lineTo(x0 - s * 20, 0);
      ctx.lineTo(W / 2 + s * W * 0.345, dashY + 26); ctx.lineTo(W / 2 + s * W * 0.385, dashY + 40);
      ctx.closePath(); ctx.fill();
    }
    // Nose and spinning prop ahead of the panel.
    ctx.fillStyle = '#d9531e';
    ctx.beginPath();
    ctx.ellipse(W / 2, dashY - 6, W * 0.085, 34, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = 'rgba(223,233,238,0.13)';
    ctx.beginPath();
    ctx.ellipse(W / 2, dashY - 64, 15, 118, 0, 0, Math.PI * 2);
    ctx.fill();
    const a = game.propAngle;
    ctx.strokeStyle = 'rgba(20,26,34,0.55)'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(W / 2 - Math.cos(a) * 13, dashY - 64 - Math.sin(a) * 112);
    ctx.lineTo(W / 2 + Math.cos(a) * 13, dashY - 64 + Math.sin(a) * 112);
    ctx.stroke();
    ctx.lineCap = 'butt';

    // Six-pack of lit round gauges.
    const knots = plane.speed * 1.944;
    const altFt = Math.max(0, (plane.pos[1] - FIELD_Y) * 3.281);
    const headingDeg = ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;
    const gy = dashY + (H - dashY) * 0.46;
    const r = Math.min(64, W * 0.052);
    const xs = [-2.55, -1.28, 0, 1.28, 2.55].map((k) => W / 2 + k * r * 1.62);
    this.gauge(xs[0], gy, r, 'AIRSPEED kt', knots, 0, 200, 20);
    this.attitude(xs[1], gy, r, plane);
    this.gauge(xs[2], gy, r, 'ALTITUDE ft', altFt % 1000, 0, 1000, 100, `${Math.round(altFt)}`);
    this.gauge(xs[3], gy, r, 'HEADING', headingDeg, 0, 360, 30, `${String(Math.round(headingDeg)).padStart(3, '0')}°`);
    this.gauge(xs[4], gy, r, 'VERT SPEED', plane.vspeed * 196.85, -1500, 1500, 500);
    // Throttle quadrant on the right of the panel, gear lamps and fuel
    // readout on the left, clear of the gauge row.
    const qx = Math.min(W - 64, xs[4] + r * 2.1), qy = gy - r * 0.4;
    this.panel(qx - 26, qy - 62, 52, 124, 10);
    ctx.fillStyle = '#0e1620';
    ctx.fillRect(qx - 5, qy - 48, 10, 96);
    const knobY = qy + 48 - plane.throttle * 96;
    ctx.fillStyle = '#d9531e';
    ctx.beginPath(); ctx.roundRect(qx - 20, knobY - 11, 40, 22, 8); ctx.fill();
    this.text('THR', qx, qy + 74, 11, AMBER, 'center', 800);
    const lampX = Math.max(84, xs[0] - r * 2.1);
    this.text('GEAR', lampX, gy - r - 6, 11, AMBER, 'center', 800);
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.arc(lampX + i * 30, gy - r + 20, 10, 0, Math.PI * 2);
      ctx.fillStyle = plane.gear ? '#2ee66b' : '#5a2320';
      ctx.fill();
      ctx.strokeStyle = 'rgba(244,236,216,0.5)'; ctx.stroke();
    }
    this.text(`FUEL ${Math.round(plane.fuel)}%`, lampX, gy - r + 56, 14,
      plane.fuel < 15 ? RED : MINT, 'center', 800);
    this.text(plane.damage <= 1 ? 'AIRFRAME SOUND' : `DMG ${Math.round(plane.damage)}%`,
      lampX, gy - r + 82, 12, plane.damage > 60 ? RED : '#7fc4d8', 'center', 700);
  }

  gauge(cx, cy, r, label, value, min, max, step, centreText) {
    const ctx = this.ctx;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#101c28'; ctx.fill();
    ctx.strokeStyle = '#8a97a3'; ctx.lineWidth = 3; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, r - 5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,184,77,0.35)'; ctx.lineWidth = 1.4; ctx.stroke();
    const angle = (v) => Math.PI * 0.75 + ((v - min) / (max - min)) * Math.PI * 1.5;
    for (let v = min; v <= max; v += step) {
      const a = angle(v);
      ctx.strokeStyle = PAPER; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - 13), cy + Math.sin(a) * (r - 13));
      ctx.lineTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6));
      ctx.stroke();
    }
    const va = angle(Math.max(min, Math.min(max, value)));
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(va) * r * 0.18, cy - Math.sin(va) * r * 0.18);
    ctx.lineTo(cx + Math.cos(va) * (r - 16), cy + Math.sin(va) * (r - 16));
    ctx.stroke(); ctx.lineCap = 'butt';
    ctx.fillStyle = '#d9531e';
    ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.fill();
    if (centreText) this.text(centreText, cx, cy + r * 0.44, 14, PAPER, 'center', 800);
    this.text(label, cx, cy + r + 15, 10.5, 'rgba(244,236,216,0.85)', 'center', 700);
  }

  attitude(cx, cy, r, plane) {
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-plane.roll);
    const dy = plane.pitch * r * 1.7;
    ctx.fillStyle = '#3d7ab8';
    ctx.fillRect(-r * 1.5, -r * 1.5 + dy, r * 3, r * 1.5);
    ctx.fillStyle = '#8a6238';
    ctx.fillRect(-r * 1.5, dy, r * 3, r * 1.5);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-r, dy); ctx.lineTo(r, dy); ctx.stroke();
    ctx.restore();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = '#8a97a3'; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.55, cy); ctx.lineTo(cx - r * 0.16, cy);
    ctx.moveTo(cx + r * 0.16, cy); ctx.lineTo(cx + r * 0.55, cy);
    ctx.stroke();
    this.text('ATTITUDE', cx, cy + r + 15, 10.5, 'rgba(244,236,216,0.85)', 'center', 700);
  }

  // ---- screens ---------------------------------------------------------------

  dim(W, H, alpha = 0.42) {
    this.ctx.fillStyle = `rgba(6,16,28,${alpha})`;
    this.ctx.fillRect(0, 0, W, H);
  }

  drawMenu(game, W, H) {
    this.buttons = [];
    this.dim(W, H, 0.30);
    const cx = W / 2;
    this.text('EMBERWING', cx, H * 0.13, Math.min(76, W * 0.075), '#fff', 'center', 900);
    this.text('Ring Run over Kestrel Vale', cx, H * 0.13 + 52, 22, GOLD, 'center', 700);
    this.text('One little tourer, one island, four ways to earn your wings.',
      cx, H * 0.13 + 84, 15, 'rgba(244,236,216,0.9)', 'center', 500);
    const bw = Math.min(560, W * 0.86), bh = 74, gap = 14;
    let y = H * 0.335;
    MISSIONS.forEach((mission, i) => {
      const best = game.best[mission.id];
      const sub = best ? `${mission.blurb.split('.')[0]}.  Best ${best}` : mission.blurb;
      const hover = game.hover && game.hover.x >= cx - bw / 2 && game.hover.x <= cx + bw / 2 &&
        game.hover.y >= y && game.hover.y <= y + bh;
      this.button(`mission:${mission.id}`, cx - bw / 2, y, bw, bh,
        `${i + 1}.  ${mission.name}`, sub.length > 92 ? sub.slice(0, 92) + '…' : sub, hover);
      y += bh + gap;
    });
    this.text('Mouse or A/D + W/S to fly · Shift/Ctrl throttle · Space drop cargo · G gear · C camera',
      cx, y + 22, 14, 'rgba(244,236,216,0.92)', 'center', 600);
    this.text('Click a sortie or press 1–4 · H for the full handbook',
      cx, y + 46, 13, 'rgba(244,236,216,0.7)', 'center', 500);
  }

  drawPause(game, W, H) {
    this.buttons = [];
    this.dim(W, H, 0.5);
    const cx = W / 2;
    this.text('PAUSED', cx, H * 0.3, 52, '#fff', 'center', 900);
    this.text(`${game.state.mission.name} — score ${game.state.score}`, cx, H * 0.3 + 48, 17, GOLD, 'center', 700);
    const bw = 340, bh = 58;
    let y = H * 0.44;
    for (const [id, label] of [['resume', 'Resume  (P)'], ['restart', 'Restart sortie  (R)'],
                               ['help', 'Handbook  (H)'], ['menu', 'Abandon to menu  (Esc)']]) {
      const hover = game.hover && game.hover.x >= cx - bw / 2 && game.hover.x <= cx + bw / 2 &&
        game.hover.y >= y && game.hover.y <= y + bh;
      this.button(id, cx - bw / 2, y, bw, bh, label, '', hover);
      y += bh + 12;
    }
  }

  drawHelp(game, W, H) {
    this.buttons = [];
    this.dim(W, H, 0.62);
    const w = Math.min(760, W * 0.92), h = Math.min(560, H * 0.9);
    const x = W / 2 - w / 2, y = H / 2 - h / 2;
    this.panel(x, y, w, h, 16);
    this.text('PILOT HANDBOOK', W / 2, y + 42, 30, GOLD, 'center', 900);
    const rows = [
      ['Steer', 'Mouse position, or A/D roll and W/S pitch'],
      ['Throttle', 'Shift / Ctrl, mouse wheel, or 0–9 presets'],
      ['Rudder', 'Q / E — helps line up drops and landings'],
      ['Drop cargo', 'Space or B (Cargo Drop) — lead the pad, mind the wind'],
      ['Landing gear', 'G — three greens before you touch down'],
      ['Camera', 'C — chase view or lit cockpit'],
      ['Brakes', 'Hold Space on the ground'],
      ['Pause / restart', 'P pauses, R restarts the sortie, Esc is the menu'],
      ['Sound', 'M mutes the engine and wind'],
      ['Flying her', 'Stall below ~55 kt. Fuel burns with throttle; land on'],
      ['', 'runway 36 and stop to refuel and repair. Hard arrivals'],
      ['', 'bend the airframe — three bad ones end the day.'],
    ];
    let ry = y + 92;
    for (const [k, v] of rows) {
      if (k) this.text(k, x + 44, ry, 15.5, AMBER, 'left', 800);
      this.text(v, x + 210, ry, 15, PAPER, 'left', 500);
      ry += 33;
    }
    const bw = 260, bh = 52;
    const hover = game.hover && game.hover.x >= W / 2 - bw / 2 && game.hover.x <= W / 2 + bw / 2 &&
      game.hover.y >= y + h - bh - 22 && game.hover.y <= y + h - 22;
    this.button('close-help', W / 2 - bw / 2, y + h - bh - 22, bw, bh, 'Back to the sky', '', hover);
  }

  drawDebrief(game, W, H) {
    this.buttons = [];
    this.dim(W, H, 0.48);
    const { state, plane } = game;
    const cx = W / 2;
    const title = game.crashed ? 'SORTIE LOST' : 'SORTIE COMPLETE';
    this.text(title, cx, H * 0.24, 54, game.crashed ? RED : '#fff', 'center', 900);
    this.text(game.endReason || '', cx, H * 0.24 + 50, 18, GOLD, 'center', 700);
    const w = 460, h = 196, x = cx - w / 2, y = H * 0.24 + 86;
    this.panel(x, y, w, h, 14);
    const mins = Math.floor(state.elapsed / 60), secs = Math.floor(state.elapsed % 60);
    const lines = [
      ['Mission', state.mission.name],
      ['Score', String(state.score)],
      ['Medal', game.crashed ? '—' : medalFor(state.score, state.mission)],
      ['Time aloft', `${mins}:${String(secs).padStart(2, '0')}`],
      ['Fuel remaining', `${Math.round(plane.fuel)}%`],
      ['Airframe', plane.damage <= 1 ? 'sound' : `${Math.round(plane.damage)}% damaged`],
    ];
    let ly = y + 30;
    for (const [k, v] of lines) {
      this.text(k, x + 34, ly, 15.5, 'rgba(244,236,216,0.8)', 'left', 600);
      this.text(v, x + w - 34, ly, 16.5, PAPER, 'right', 800);
      ly += 29;
    }
    const bw = 300, bh = 56;
    let by = y + h + 26;
    for (const [id, label] of [['restart', 'Fly it again  (R)'], ['menu', 'Mission board  (Esc)']]) {
      const hover = game.hover && game.hover.x >= cx - bw / 2 && game.hover.x <= cx + bw / 2 &&
        game.hover.y >= by && game.hover.y <= by + bh;
      this.button(id, cx - bw / 2, by, bw, bh, label, '', hover);
      by += bh + 12;
    }
  }
}
