// Software 3D renderer on a 2D canvas: painter-sorted flat-shaded polygons
// for the vale, sea, airfield, village, pines, rings and the Emberwing
// itself, under a late-afternoon sky with drifting cloud puffs and fog.

import { terrainHeight, SEA_Y, FIELD_Y, RUNWAY, fbm } from './world.js';
import { buildAircraft, buildCrate } from './aircraft.js';

const FOG = [196, 216, 228];
const SUN_DIR = norm([-0.62, 0.42, -0.55]);   // low in the north-west

function norm(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

const colorCache = new Map();
function rgb(hex) {
  let c = colorCache.get(hex);
  if (!c) {
    c = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
    colorCache.set(hex, c);
  }
  return c;
}
function shade(hex, light, fogT) {
  const c = rgb(hex);
  const r = c[0] * light, g = c[1] * light, b = c[2] * light;
  return `rgb(${Math.round(r + (FOG[0] - r) * fogT)},${Math.round(g + (FOG[1] - g) * fogT)},${Math.round(b + (FOG[2] - b) * fogT)})`;
}

export function planeBasis(plane) {
  const h = plane.heading, p = plane.pitch, r = plane.roll;
  const fwd = [Math.sin(h) * Math.cos(p), Math.sin(p), -Math.cos(h) * Math.cos(p)];
  const right0 = [Math.cos(h), 0, Math.sin(h)];
  const up0 = cross(right0, fwd);
  const right = [
    right0[0] * Math.cos(r) - up0[0] * Math.sin(r),
    right0[1] * Math.cos(r) - up0[1] * Math.sin(r),
    right0[2] * Math.cos(r) - up0[2] * Math.sin(r),
  ];
  const up = cross(right, fwd);
  return { fwd, right, up };
}

export class Renderer {
  constructor(canvas, scenery) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.trees = scenery.trees;
    this.houses = scenery.houses;
    this.clouds = scenery.clouds;
    this.W = 0; this.H = 0;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    this.W = window.innerWidth; this.H = window.innerHeight;
    this.canvas.width = Math.round(this.W * dpr);
    this.canvas.height = Math.round(this.H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Camera for the three views: chase, cockpit, and the menu orbit.
  cameraFor(scene) {
    const { plane, view, time } = scene;
    const basis = planeBasis(plane);
    let pos, look, upHint;
    if (view === 'cockpit') {
      pos = add(plane.pos, scale(basis.up, 1.25), scale(basis.fwd, -0.4));
      look = add(pos, scale(basis.fwd, 100));
      upHint = basis.up;
    } else if (view === 'orbit') {
      const a = time * 0.07 + 2.4;
      pos = [plane.pos[0] + Math.sin(a) * 34, plane.pos[1] + 9, plane.pos[2] + Math.cos(a) * 34];
      look = add(plane.pos, [0, 1.5, 0]);
      upHint = [0, 1, 0];
    } else {
      // Chase: behind and above, easing toward the aircraft's roll so the
      // horizon tilts with the turn but never fights the pilot.
      const back = 27 + plane.speed * 0.05;
      pos = add(plane.pos, scale(basis.fwd, -back), [0, 8.5, 0], scale(basis.up, 2.5));
      look = add(plane.pos, scale(basis.fwd, 34), [0, 0.4, 0]);
      upHint = norm([
        basis.up[0] * 0.45, basis.up[1] * 0.45 + 0.55, basis.up[2] * 0.45,
      ]);
    }
    const fwd = norm([look[0] - pos[0], look[1] - pos[1], look[2] - pos[2]]);
    const right = norm(cross(fwd, upHint));
    const up = cross(right, fwd);
    const f = (this.H / 2) / Math.tan(0.60);          // ~69 degree vertical fov
    return { pos, fwd, right, up, f, cx: this.W / 2, cy: this.H / 2 };
  }

  toCam(cam, p) {
    const d = [p[0] - cam.pos[0], p[1] - cam.pos[1], p[2] - cam.pos[2]];
    return [dot(d, cam.right), dot(d, cam.up), dot(d, cam.fwd)];
  }

  project(cam, c) {
    return [cam.cx + (c[0] / c[2]) * cam.f, cam.cy - (c[1] / c[2]) * cam.f];
  }

  drawSky(cam, time) {
    const ctx = this.ctx;
    const grad = ctx.createLinearGradient(0, 0, 0, this.H);
    grad.addColorStop(0, '#2e6db4');
    grad.addColorStop(0.42, '#6fa8d8');
    grad.addColorStop(0.62, '#bcd9ea');
    grad.addColorStop(0.78, '#f2ddba');
    grad.addColorStop(1, '#e8cf9f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.W, this.H);
    // Sun disc and glow, projected from its world direction.
    const sunCam = [
      dot(SUN_DIR, cam.right), dot(SUN_DIR, cam.up), dot(SUN_DIR, cam.fwd),
    ];
    if (sunCam[2] > 0.05) {
      const [sx, sy] = this.project(cam, sunCam);
      const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, this.H * 0.55);
      glow.addColorStop(0, 'rgba(255,236,190,0.85)');
      glow.addColorStop(0.18, 'rgba(255,214,150,0.35)');
      glow.addColorStop(1, 'rgba(255,214,150,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, this.W, this.H);
      ctx.beginPath();
      ctx.arc(sx, sy, 26, 0, Math.PI * 2);
      ctx.fillStyle = '#fff3d0';
      ctx.fill();
    }
    // Distant hazy ranges ringing the island.
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const r = 6800;
      const x = cam.pos[0] + Math.sin(a) * r, z = cam.pos[2] - Math.cos(a) * r;
      const h = 240 + fbm(Math.sin(a) * 3.1 + 9, Math.cos(a) * 3.1 - 4, 3) * 620;
      const c = this.toCam(cam, [x, h, z]);
      if (c[2] < 10) { started = false; continue; }
      const [sx, sy] = this.project(cam, c);
      if (!started) { ctx.moveTo(sx, sy); started = true; } else ctx.lineTo(sx, sy);
    }
    ctx.lineTo(this.W + 50, this.H); ctx.lineTo(-50, this.H); ctx.closePath();
    ctx.fillStyle = 'rgba(122,152,178,0.38)';
    ctx.fill();
    void time;
  }

  // Collect every world polygon, then paint far-to-near.
  draw(scene) {
    const cam = this.cameraFor(scene);
    this.drawSky(cam, scene.time);
    const polys = [];
    const push = (pts, color, opts = {}) => {
      // Cheap reject: centroid behind the camera.
      let cx = 0, cy = 0, cz = 0;
      for (const p of pts) { cx += p[0]; cy += p[1]; cz += p[2]; }
      const n = pts.length;
      const d = [cx / n - cam.pos[0], cy / n - cam.pos[1], cz / n - cam.pos[2]];
      const depth = opts.depth ?? dot(d, cam.fwd);
      if (depth < -60) return;
      polys.push({ pts, color, ...opts, depth });
    };

    this.addSea(cam, push, scene);
    this.addTerrain(cam, push);
    this.addAirfield(push, scene);
    this.addVillage(cam, push);
    this.addPines(cam, push);
    this.addPads(push, scene);
    if (scene.view !== 'cockpit') this.addAircraft(push, scene);
    for (const crate of scene.crates) this.addCrate(push, crate);
    this.paint(cam, polys);
    this.addRings(cam, scene);
    this.addClouds(cam, scene);
    this.addParticles(cam, scene);
    return cam;
  }

  paint(cam, polys) {
    const ctx = this.ctx;
    polys.sort((a, b) => b.depth - a.depth);
    for (const poly of polys) {
      // Transform to camera space and clip against the near plane.
      let pts = poly.pts.map((p) => this.toCam(cam, p));
      pts = clipNear(pts, 0.6);
      if (pts.length < 3) continue;
      const fogT = poly.fogT ?? (poly.noFog ? 0 : clamp01((poly.depth - 700) / 3400) * 0.82);
      let light = poly.light ?? 1;
      if (poly.normal) {
        light *= 0.62 + 0.55 * Math.max(0, dot(poly.normal, SUN_DIR));
      }
      ctx.beginPath();
      pts.forEach((c, i) => {
        const [sx, sy] = this.project(cam, c);
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      });
      ctx.closePath();
      ctx.globalAlpha = poly.alpha ?? 1;
      ctx.fillStyle = shade(poly.color, light, fogT);
      ctx.fill();
      if (poly.seam) {
        // Stroke in the fill colour to seal antialiasing gaps between
        // neighbouring terrain triangles.
        ctx.strokeStyle = ctx.fillStyle;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      if (poly.glow) {
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = poly.color;
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  addSea(cam, push, scene) {
    const R = 9000, cx = cam.pos[0], cz = cam.pos[2];
    push([[cx - R, SEA_Y, cz - R], [cx + R, SEA_Y, cz - R], [cx + R, SEA_Y, cz + R], [cx - R, SEA_Y, cz + R]],
      '#2e6f9e', { light: 1.0, depth: 1000000, fogT: 0.42 });
    // Sun glitter: a bright broken lane on the water toward the sun.
    const t = scene.time;
    for (let i = 0; i < 26; i++) {
      const d = 500 + i * 260;
      const gx = cam.pos[0] + SUN_DIR[0] * d + Math.sin(t * 0.7 + i * 2.4) * 90;
      const gz = cam.pos[2] + SUN_DIR[2] * d + Math.cos(t * 0.6 + i * 1.7) * 90;
      const w = 60 + i * 14;
      push([[gx - w, SEA_Y + 0.4, gz - 7], [gx + w, SEA_Y + 0.4, gz - 7],
            [gx + w, SEA_Y + 0.4, gz + 7], [gx - w, SEA_Y + 0.4, gz + 7]],
        '#cfe6f2', { alpha: 0.16, noFog: true, depth: 900000 });
    }
  }

  addTerrain(cam, push) {
    const CELL = 58, N = 30;                       // 61x61 vertices, ~3.5 km
    const ox = Math.round(cam.pos[0] / CELL) * CELL;
    const oz = Math.round(cam.pos[2] / CELL) * CELL;
    const heights = [];
    for (let j = -N; j <= N; j++) {
      const row = [];
      for (let i = -N; i <= N; i++) row.push(terrainHeight(ox + i * CELL, oz + j * CELL));
      heights.push(row);
    }
    for (let j = 0; j < 2 * N; j++) {
      for (let i = 0; i < 2 * N; i++) {
        const x0 = ox + (i - N) * CELL, z0 = oz + (j - N) * CELL;
        const h00 = heights[j][i], h10 = heights[j][i + 1];
        const h01 = heights[j + 1][i], h11 = heights[j + 1][i + 1];
        const midH = (h00 + h10 + h01 + h11) / 4;
        if (midH < SEA_Y - 4) continue;            // under the sea plane
        const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / CELL;
        const color = terrainColor(x0 + CELL / 2, z0 + CELL / 2, midH, slope);
        const a = [x0, h00, z0], b = [x0 + CELL, h10, z0];
        const c = [x0 + CELL, h11, z0 + CELL], d = [x0, h01, z0 + CELL];
        push([a, b, c], color, { normal: triNormal(a, b, c), seam: true });
        push([a, c, d], color, { normal: triNormal(a, c, d), seam: true });
      }
    }
  }

  addAirfield(push, scene) {
    const y = FIELD_Y + 0.25;
    const hw = RUNWAY.width / 2, hl = RUNWAY.length / 2;
    // Apron and strip are pushed in segments so the painter sort treats
    // each piece at its own depth against the surrounding terrain.
    for (let z = -340; z < 220; z += 70) {
      push([[60, y, z], [230, y, z], [230, y, z + 70], [60, y, z + 70]], '#8d9299');
    }
    push([[hw, y + 0.05, -40], [60, y + 0.05, -40], [60, y + 0.05, 10], [hw, y + 0.05, 10]], '#7e858d');
    for (let z = -hl; z < hl; z += 76) {
      push([[-hw, y + 0.1, z], [hw, y + 0.1, z], [hw, y + 0.1, z + 76], [-hw, y + 0.1, z + 76]], '#3c434b');
    }
    // Threshold piano keys, centreline dashes, touchdown bars.
    for (const end of [-1, 1]) {
      for (let i = -3; i <= 3; i++) {
        if (i === 0) continue;
        const x = i * 5.6, z = end * (hl - 26);
        push([[x - 1.5, y + 0.2, z - 14], [x + 1.5, y + 0.2, z - 14],
              [x + 1.5, y + 0.2, z + 14], [x - 1.5, y + 0.2, z + 14]], '#f2f2ea', { noFog: true });
      }
      for (const s of [-1, 1]) {
        const z = end * (hl - 130);
        push([[s * 9 - 2.4, y + 0.2, z - 16], [s * 9 + 2.4, y + 0.2, z - 16],
              [s * 9 + 2.4, y + 0.2, z + 16], [s * 9 - 2.4, y + 0.2, z + 16]], '#f2f2ea', { noFog: true });
      }
    }
    for (let z = -hl + 70; z < hl - 60; z += 62) {
      push([[-1.1, y + 0.2, z], [1.1, y + 0.2, z], [1.1, y + 0.2, z + 30], [-1.1, y + 0.2, z + 30]],
        '#f6f6ee', { noFog: true });
    }
    // Edge lights, lit amber, and PAPI boxes by the south threshold.
    for (let z = -hl; z <= hl; z += 92) {
      for (const s of [-1, 1]) {
        const x = s * (hw + 3.5);
        push([[x - 0.9, y + 1.1, z - 0.9], [x + 0.9, y + 1.1, z - 0.9],
              [x + 0.9, y + 1.1, z + 0.9], [x - 0.9, y + 1.1, z + 0.9]],
          '#ffb84d', { glow: true, noFog: true });
      }
    }
    for (let i = 0; i < 4; i++) {
      const x = -hw - 12 - i * 7, z = hl - 130;
      push([[x - 2.4, y + 1.6, z - 1.4], [x + 2.4, y + 1.6, z - 1.4],
            [x + 2.4, y + 1.6, z + 1.4], [x - 2.4, y + 1.6, z + 1.4]],
        i < 2 ? '#ffffff' : '#ff4444', { glow: true, noFog: true });
    }
    // Windsock on its pole, streaming with the nor'wester.
    const wx = 52, wz = 260, wy = FIELD_Y;
    push([[wx - 0.3, wy, wz], [wx + 0.3, wy, wz], [wx + 0.3, wy + 11, wz], [wx - 0.3, wy + 11, wz]], '#d8dde2');
    const flap = Math.sin(scene.time * 3.1) * 0.8;
    const dirx = 0.64, dirz = 0.77;               // wind blows toward south-east
    const tipX = wx + dirx * 8.5, tipZ = wz + dirz * 8.5;
    push([[wx, wy + 11.4, wz], [tipX, wy + 10.6 + flap, tipZ], [tipX, wy + 9.7 + flap, tipZ], [wx, wy + 10.1, wz]], '#e8730c', { noFog: true });
    push([[wx + dirx * 3, wy + 11.15, wz + dirz * 3], [wx + dirx * 5.6, wy + 10.95 + flap * 0.6, wz + dirz * 5.6],
          [wx + dirx * 5.6, wy + 10.05 + flap * 0.6, wz + dirz * 5.6], [wx + dirx * 3, wy + 10.25, wz + dirz * 3]], '#f4f1e8', { noFog: true });
    // Parked gliders and fuel drums for scale.
    for (const [gx, gz, rot] of [[120, 90, 0.4], [165, 120, -0.2]]) {
      const c = Math.cos(rot), s = Math.sin(rot);
      const wing = (dx, dz) => [gx + dx * c - dz * s, FIELD_Y + 1.6, gz + dx * s + dz * c];
      push([wing(-11, -1), wing(11, -1), wing(11, 1), wing(-11, 1)], '#e9e4d4');
      push([wing(-0.8, -5), wing(0.8, -5), wing(0.5, 6), wing(-0.5, 6)], '#d9531e');
    }
  }

  addVillage(cam, push) {
    for (const b of this.houses) {
      const d = Math.hypot(b.x - cam.pos[0], b.z - cam.pos[2]);
      if (d > 3400) continue;
      const c = Math.cos(b.rot), s = Math.sin(b.rot);
      const pt = (dx, dy, dz) => [b.x + dx * c - dz * s, b.y + dy, b.z + dx * s + dz * c];
      const hw = b.w / 2, hd = b.d / 2, h = b.hgt;
      // Walls.
      push([pt(-hw, 0, -hd), pt(hw, 0, -hd), pt(hw, h, -hd), pt(-hw, h, -hd)], b.wall, { light: 0.92 });
      push([pt(hw, 0, -hd), pt(hw, 0, hd), pt(hw, h, hd), pt(hw, h, -hd)], b.wall, { light: 0.78 });
      push([pt(hw, 0, hd), pt(-hw, 0, hd), pt(-hw, h, hd), pt(hw, h, hd)], b.wall, { light: 0.85 });
      push([pt(-hw, 0, hd), pt(-hw, 0, -hd), pt(-hw, h, -hd), pt(-hw, h, hd)], b.wall, { light: 0.7 });
      if (b.tower) {
        // Glass cab and a red band: control tower and lighthouse share the trick.
        push([pt(-hw - 1.5, h, -hd - 1.5), pt(hw + 1.5, h, -hd - 1.5), pt(hw + 1.5, h + 4.5, -hd - 1.5), pt(-hw - 1.5, h + 4.5, -hd - 1.5)], '#2c4a5e', { glow: true });
        push([pt(hw + 1.5, h, -hd - 1.5), pt(hw + 1.5, h, hd + 1.5), pt(hw + 1.5, h + 4.5, hd + 1.5), pt(hw + 1.5, h + 4.5, -hd - 1.5)], '#3a6076', { glow: true });
        push([pt(-hw - 2.5, h + 4.5, -hd - 2.5), pt(hw + 2.5, h + 4.5, -hd - 2.5), pt(hw + 2.5, h + 4.5, hd + 2.5), pt(-hw - 2.5, h + 4.5, hd + 2.5)], b.roof);
        push([pt(-hw - 0.2, h * 0.55, -hd - 0.2), pt(hw + 0.2, h * 0.55, -hd - 0.2), pt(hw + 0.2, h * 0.72, -hd - 0.2), pt(-hw - 0.2, h * 0.72, -hd - 0.2)], '#c0392b');
      } else {
        // Pitched roof along the long axis; hangars get a wide shallow pitch.
        const rise = b.hangar ? h * 0.32 : Math.min(hw, hd) * 0.85;
        push([pt(-hw - 1, h, -hd - 1), pt(hw + 1, h, -hd - 1), pt(hw + 1, h + rise, 0), pt(-hw - 1, h + rise, 0)], b.roof, { light: 1.02 });
        push([pt(hw + 1, h, hd + 1), pt(-hw - 1, h, hd + 1), pt(-hw - 1, h + rise, 0), pt(hw + 1, h + rise, 0)], b.roof, { light: 0.8 });
        push([pt(hw, h, -hd), pt(hw, h, hd), pt(hw, h + rise, 0)], b.wall, { light: 0.88 });
        push([pt(-hw, h, hd), pt(-hw, h, -hd), pt(-hw, h + rise, 0)], b.wall, { light: 0.75 });
        if (b.hangar) {
          push([pt(-hw * 0.8, 0, -hd - 0.3), pt(hw * 0.8, 0, -hd - 0.3), pt(hw * 0.8, h * 0.82, -hd - 0.3), pt(-hw * 0.8, h * 0.82, -hd - 0.3)], '#46525e');
        }
      }
    }
  }

  addPines(cam, push) {
    for (const t of this.trees) {
      const dx = t.x - cam.pos[0], dz = t.z - cam.pos[2];
      const d2 = dx * dx + dz * dz;
      if (d2 > 1900 * 1900) continue;
      const h = 15 * t.s, w = 4.6 * t.s;
      const green = t.tint > 0.5 ? '#2e5d3a' : '#38684a';
      const dark = t.tint > 0.5 ? '#24492e' : '#2c543c';
      // Two crossed cones read as a pine from any heading.
      push([[t.x - w, t.y + 2, t.z], [t.x + w, t.y + 2, t.z], [t.x, t.y + h, t.z]], green, { light: 0.95 });
      push([[t.x, t.y + 2, t.z - w], [t.x, t.y + 2, t.z + w], [t.x, t.y + h, t.z]], dark, { light: 0.85 });
      push([[t.x - w * 0.62, t.y + h * 0.45, t.z], [t.x + w * 0.62, t.y + h * 0.45, t.z], [t.x, t.y + h * 1.18, t.z]], green, { light: 1.05 });
    }
  }

  addPads(push, scene) {
    for (const pad of scene.pads) {
      const y = pad.y + 0.6;
      const done = pad.done;
      const ring = (r, color, alpha) => {
        const pts = [];
        for (let i = 0; i < 28; i++) {
          const a = (i / 28) * Math.PI * 2;
          pts.push([pad.x + Math.cos(a) * r, y, pad.z + Math.sin(a) * r]);
        }
        push(pts, color, { alpha, noFog: true });
      };
      ring(pad.r, done ? '#2e8b57' : '#e8730c', 0.30);
      ring(pad.r * 0.55, '#f4f1e8', 0.5);
      ring(pad.r * 0.22, done ? '#2ee66b' : '#ffd23f', 0.85);
      // Flag pole so the pad reads from altitude.
      push([[pad.x - 0.4, y, pad.z], [pad.x + 0.4, y, pad.z], [pad.x + 0.4, y + 26, pad.z], [pad.x - 0.4, y + 26, pad.z]], '#e8e2d0', { noFog: true });
      const flap = Math.sin(scene.time * 4 + pad.id) * 1.2;
      push([[pad.x, y + 26, pad.z], [pad.x + 9, y + 24.4 + flap, pad.z + 6], [pad.x, y + 22.6, pad.z]],
        done ? '#2ee66b' : '#ff8c1a', { noFog: true });
    }
  }

  addAircraft(push, scene) {
    const plane = scene.plane;
    const basis = planeBasis(plane);
    const polys = buildAircraft(plane.gear, scene.propAngle, plane.throttle);
    for (const poly of polys) {
      const pts = poly.pts.map(([x, y, z]) => [
        plane.pos[0] + basis.right[0] * x + basis.up[0] * y - basis.fwd[0] * z,
        plane.pos[1] + basis.right[1] * x + basis.up[1] * y - basis.fwd[1] * z,
        plane.pos[2] + basis.right[2] * x + basis.up[2] * y - basis.fwd[2] * z,
      ]);
      push(pts, poly.color, {
        alpha: poly.alpha ?? 1, glow: poly.glow, noFog: true,
        light: poly.glass ? 1.18 : 1.0,
      });
    }
    // Soft blob shadow on the ground sells height at a glance.
    const gy = Math.max(terrainHeight(plane.pos[0], plane.pos[2]), SEA_Y);
    const alt = plane.pos[1] - gy;
    if (alt < 420) {
      const s = 7 + alt * 0.05;
      const pts = [];
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        pts.push([plane.pos[0] + Math.cos(a) * s, gy + 0.8, plane.pos[2] + Math.sin(a) * s * 0.7]);
      }
      push(pts, '#10202c', { alpha: Math.max(0.05, 0.34 - alt / 1400), noFog: true });
    }
  }

  addCrate(push, crate) {
    const polys = buildCrate(crate.spin);
    for (const poly of polys) {
      const pts = poly.pts.map(([x, y, z]) => [crate.pos[0] + x, crate.pos[1] + y, crate.pos[2] + z]);
      push(pts, poly.color, { alpha: poly.alpha ?? 1, noFog: true });
    }
  }

  // Rings are stroked after the fill pass so they stay crisp and glowing.
  addRings(cam, scene) {
    const ctx = this.ctx;
    scene.rings.forEach((ring, i) => {
      const isNext = i === scene.activeRing;
      const done = ring.done;
      const hRad = ring.heading * Math.PI / 180;
      const right = [Math.cos(hRad), 0, Math.sin(hRad)];
      const pts = [];
      for (let k = 0; k <= 36; k++) {
        const a = (k / 36) * Math.PI * 2;
        const p = [
          ring.x + right[0] * Math.cos(a) * ring.r,
          ring.y + Math.sin(a) * ring.r,
          ring.z + right[2] * Math.cos(a) * ring.r,
        ];
        const c = this.toCam(cam, p);
        if (c[2] < 2) return;
        pts.push(this.project(cam, c));
      }
      const centre = this.toCam(cam, [ring.x, ring.y, ring.z]);
      const dist = Math.max(centre[2], 1);
      const width = Math.max(2, Math.min(16, (cam.f * 2.6) / dist));
      const pulse = 0.75 + 0.25 * Math.sin(scene.time * 4);
      ctx.beginPath();
      pts.forEach(([x, y], k) => k === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
      ctx.closePath();
      if (isNext) {
        ctx.strokeStyle = `rgba(255,190,40,${0.35 * pulse})`;
        ctx.lineWidth = width * 2.6;
        ctx.stroke();
        ctx.strokeStyle = '#ffd23f';
      } else if (done) {
        ctx.strokeStyle = 'rgba(70,220,120,0.55)';
      } else {
        ctx.strokeStyle = 'rgba(80,210,220,0.6)';
      }
      ctx.lineWidth = width;
      ctx.stroke();
      // Inner rim for a built, tubular look.
      ctx.strokeStyle = isNext ? 'rgba(255,246,200,0.9)' : 'rgba(255,255,255,0.35)';
      ctx.lineWidth = Math.max(1, width * 0.32);
      ctx.stroke();
      if (isNext) {
        // Light pillar and bobbing chevron mark the target from far off.
        const ground = Math.max(terrainHeight(ring.x, ring.z), SEA_Y);
        const top = this.toCam(cam, [ring.x, ring.y + ring.r, ring.z]);
        const bot = this.toCam(cam, [ring.x, ground, ring.z]);
        if (top[2] > 2 && bot[2] > 2) {
          const [tx, ty] = this.project(cam, top);
          const [bx, by] = this.project(cam, bot);
          const grad = ctx.createLinearGradient(tx, ty, bx, by);
          grad.addColorStop(0, `rgba(255,210,63,${0.30 * pulse})`);
          grad.addColorStop(1, 'rgba(255,210,63,0)');
          ctx.strokeStyle = grad;
          ctx.lineWidth = Math.max(3, width * 1.6);
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(bx, by); ctx.stroke();
        }
        const [cx, cy] = this.project(cam, centre);
        const bob = Math.sin(scene.time * 3) * 6;
        ctx.fillStyle = '#ffd23f';
        ctx.beginPath();
        ctx.moveTo(cx - 13, cy - ring.r * cam.f / dist - 34 + bob);
        ctx.lineTo(cx + 13, cy - ring.r * cam.f / dist - 34 + bob);
        ctx.lineTo(cx, cy - ring.r * cam.f / dist - 16 + bob);
        ctx.closePath(); ctx.fill();
      }
    });
  }

  addClouds(cam, scene) {
    const ctx = this.ctx;
    const sorted = this.clouds
      .map((c) => ({ c, cam: this.toCam(cam, [c.x, c.y, c.z]) }))
      .filter((e) => e.cam[2] > 60)
      .sort((a, b) => b.cam[2] - a.cam[2]);
    for (const { c, cam: cc } of sorted) {
      const [sx, sy] = this.project(cam, cc);
      const w = (c.s * cam.f) / cc[2];
      if (w < 8 || sx < -w || sx > this.W + w || sy < -w || sy > this.H + w) continue;
      const alpha = Math.min(0.7, 800 / cc[2]);
      ctx.fillStyle = `rgba(255,252,246,${alpha})`;
      for (const [dx, dy, r] of [[0, 0, 0.5], [-0.42, 0.10, 0.36], [0.44, 0.08, 0.38], [-0.15, -0.16, 0.34], [0.2, -0.13, 0.3]]) {
        ctx.beginPath();
        ctx.ellipse(sx + dx * w, sy + dy * w * 0.42, r * w, r * w * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = `rgba(190,205,220,${alpha * 0.55})`;
      ctx.beginPath();
      ctx.ellipse(sx, sy + w * 0.13, w * 0.46, w * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    void scene;
  }

  addParticles(cam, scene) {
    const ctx = this.ctx;
    for (const p of scene.particles) {
      const c = this.toCam(cam, p.pos);
      if (c[2] < 2) continue;
      const [sx, sy] = this.project(cam, c);
      const r = Math.max(1, (p.size * cam.f) / c[2]);
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life)) * (p.alpha ?? 0.7);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

function add(a, ...rest) {
  const out = [a[0], a[1], a[2]];
  for (const v of rest) { out[0] += v[0]; out[1] += v[1]; out[2] += v[2]; }
  return out;
}
function scale(v, s) { return [v[0] * s, v[1] * s, v[2] * s]; }
function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

function triNormal(a, b, c) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  return norm(cross(u, v));
}

function clipNear(pts, near) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const aIn = a[2] >= near, bIn = b[2] >= near;
    if (aIn) out.push(a);
    if (aIn !== bIn) {
      const t = (near - a[2]) / (b[2] - a[2]);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near]);
    }
  }
  return out;
}

// Vale palette: patchwork fields on the floor, meadow, pine-dark slopes,
// bare rock and a dusting of snow on the ridge tops, sand at the shore.
function terrainColor(x, z, h, slope) {
  if (h < SEA_Y + 1.5) return '#d9c493';                       // sand
  if (h > 360) return '#eef2f4';                              // snow caps
  if (slope > 0.85 || h > 300) return '#7d7a72';              // rock
  if (slope > 0.5) return '#6b7a5e';                          // scree scrub
  const dist = Math.hypot(x, z);
  if (h < 115 && dist < 2600 && slope < 0.34) {
    // Patchwork fields around the vale floor.
    const fx = Math.floor((x + 2600) / 340), fz = Math.floor((z + 2600) / 340);
    const pick = fbm(fx * 1.7 + 3, fz * 1.7 - 6, 1);
    if (pick > 0.62) return '#c9a959';                        // ripe wheat
    if (pick > 0.5) return '#8fae4e';                         // young crop
    if (pick > 0.38) return '#6f9a4a';                        // pasture
    return '#7fa653';
  }
  const n = fbm(x / 420 + 11, z / 420 - 7, 2);
  if (n > 0.66) return '#406e3e';
  if (n > 0.56) return '#4a7a44';
  if (n > 0.45) return '#5d8a4c';
  if (n > 0.36) return '#6d9a52';
  return '#7ba75a';
}
