// The Emberwing: a hand-built low-wing tourer assembled from flat-shaded
// polygons in local space (x right, y up, z aft, nose at -z). The renderer
// transforms these by the aircraft basis; nothing here knows about cameras.

const CREAM = '#f3e9d2';
const EMBER = '#d9531e';
const EMBER_D = '#b03f14';
const INK = '#26313d';
const GLASS = '#7fc4d8';
const TYRE = '#1c2126';

function quad(list, a, b, c, d, color, opts = {}) {
  list.push({ pts: [a, b, c, d], color, ...opts });
}
function tri(list, a, b, c, color, opts = {}) {
  list.push({ pts: [a, b, c], color, ...opts });
}

// A tapered box segment between two stations along z.
function segment(list, z0, w0, t0, b0, z1, w1, t1, b1, top, side, bottom) {
  const A = [-w0, t0, z0], B = [w0, t0, z0], Cc = [w0, b0, z0], D = [-w0, b0, z0];
  const E = [-w1, t1, z1], F = [w1, t1, z1], G = [w1, b1, z1], H = [-w1, b1, z1];
  quad(list, A, B, F, E, top);
  quad(list, B, Cc, G, F, side);
  quad(list, Cc, D, H, G, bottom);
  quad(list, D, A, E, H, side);
}

export function buildAircraft(gearDown, propAngle, throttle) {
  const p = [];
  // Fuselage: engine cowling, cabin, tapering tail cone.
  segment(p, -4.6, 0.52, 0.55, -0.55, -3.4, 0.72, 0.72, -0.72, EMBER, EMBER_D, INK);
  segment(p, -3.4, 0.72, 0.72, -0.72, -0.6, 0.82, 0.85, -0.78, CREAM, CREAM, '#cfc0a0');
  segment(p, -0.6, 0.82, 0.85, -0.78, 1.8, 0.62, 0.72, -0.55, CREAM, CREAM, '#cfc0a0');
  segment(p, 1.8, 0.62, 0.72, -0.55, 4.4, 0.20, 0.42, -0.05, EMBER, EMBER_D, INK);
  // Ember cheatline along the cabin sides.
  quad(p, [0.83, 0.05, -3.2], [0.83, -0.35, -3.2], [0.63, -0.28, 1.8], [0.63, 0.08, 1.8], EMBER);
  quad(p, [-0.83, -0.35, -3.2], [-0.83, 0.05, -3.2], [-0.63, 0.08, 1.8], [-0.63, -0.28, 1.8], EMBER);
  // Canopy: sloped windscreen and bubble top, lit glass.
  quad(p, [-0.62, 0.82, -2.5], [0.62, 0.82, -2.5], [0.58, 1.42, -1.5], [-0.58, 1.42, -1.5], GLASS, { glass: true });
  quad(p, [-0.58, 1.42, -1.5], [0.58, 1.42, -1.5], [0.44, 1.30, 0.5], [-0.44, 1.30, 0.5], GLASS, { glass: true });
  quad(p, [0.62, 0.82, -2.5], [0.62, 0.82, 0.4], [0.44, 1.30, 0.5], [0.58, 1.42, -1.5], GLASS, { glass: true });
  quad(p, [-0.62, 0.82, 0.4], [-0.62, 0.82, -2.5], [-0.58, 1.42, -1.5], [-0.44, 1.30, 0.5], GLASS, { glass: true });
  quad(p, [-0.44, 1.30, 0.5], [0.44, 1.30, 0.5], [0.30, 0.85, 1.5], [-0.30, 0.85, 1.5], GLASS, { glass: true });
  // Pilot silhouette under the glass.
  quad(p, [-0.3, 0.85, -1.7], [0.3, 0.85, -1.7], [0.26, 1.34, -1.15], [-0.26, 1.34, -1.15], INK);
  // Main wing: low-mounted, slight dihedral, ember tips.
  for (const s of [1, -1]) {
    const root = [s * 0.7, -0.42, -1.9], rootB = [s * 0.7, -0.42, 0.35];
    const mid = [s * 4.4, -0.05, -1.72], midB = [s * 4.4, -0.05, 0.12];
    const tip = [s * 5.6, 0.14, -1.5], tipB = [s * 5.6, 0.14, -0.12];
    const th = 0.13;
    const dn = (v) => [v[0], v[1] - th, v[2]];
    quad(p, root, mid, midB, rootB, CREAM);
    quad(p, mid, tip, tipB, midB, EMBER);
    quad(p, dn(rootB), dn(midB), dn(mid), dn(root), '#b8a888');
    quad(p, dn(midB), dn(tipB), dn(tip), dn(mid), EMBER_D);
    quad(p, root, rootB, dn(rootB), dn(root), EMBER_D);
    quad(p, tip, dn(tip), dn(tipB), tipB, EMBER_D);
    // Aileron hinge line hint.
    quad(p, [s * 3.2, 0.02, -0.28], [s * 5.45, 0.20, -0.30], [s * 5.45, 0.20, -0.16], [s * 3.2, 0.02, -0.14], INK);
    // Nav light: green starboard, red port.
    tri(p, [s * 5.62, 0.16, -0.85], [s * 5.62, 0.30, -0.7], [s * 5.62, 0.16, -0.55], s > 0 ? '#2ee66b' : '#ff3b30', { glow: true });
  }
  // Tailplane and fin with rudder stripe.
  for (const s of [1, -1]) {
    quad(p, [s * 0.15, 0.38, 3.7], [s * 2.1, 0.52, 3.95], [s * 2.1, 0.52, 4.65], [s * 0.15, 0.38, 4.55], CREAM);
    quad(p, [s * 1.55, 0.50, 3.9], [s * 2.1, 0.52, 3.95], [s * 2.1, 0.52, 4.65], [s * 1.55, 0.50, 4.6], EMBER);
  }
  quad(p, [0.07, 0.4, 3.2], [0.07, 1.95, 4.15], [0.07, 1.95, 4.7], [0.07, 0.35, 4.6], EMBER);
  quad(p, [-0.07, 1.95, 4.15], [-0.07, 0.4, 3.2], [-0.07, 0.35, 4.6], [-0.07, 1.95, 4.7], EMBER_D);
  quad(p, [0.08, 1.55, 4.28], [0.08, 1.55, 4.68], [0.08, 1.25, 4.68], [0.08, 1.25, 4.30], CREAM);
  quad(p, [-0.08, 1.55, 4.68], [-0.08, 1.55, 4.28], [-0.08, 1.25, 4.30], [-0.08, 1.25, 4.68], CREAM);
  // Spinner and propeller: two blades plus a translucent blur disc that
  // firms up with throttle.
  tri(p, [0, 0.42, -4.62], [0.34, -0.3, -4.62], [-0.34, -0.3, -4.62], INK);
  const ca = Math.cos(propAngle), sa = Math.sin(propAngle);
  for (const s of [1, -1]) {
    const bx = ca * s, by = sa * s;
    const px = -sa * 0.16, py = ca * 0.16;
    quad(p,
      [bx * 0.3 + px, by * 0.3 + py, -4.78], [bx * 0.3 - px, by * 0.3 - py, -4.78],
      [bx * 1.85 - px * 0.5, by * 1.85 - py * 0.5, -4.78], [bx * 1.85 + px * 0.5, by * 1.85 + py * 0.5, -4.78],
      INK, { alpha: 0.85 });
    quad(p,
      [bx * 1.55 + px * 0.6, by * 1.55 + py * 0.6, -4.79], [bx * 1.55 - px * 0.6, by * 1.55 - py * 0.6, -4.79],
      [bx * 1.85 - px * 0.5, by * 1.85 - py * 0.5, -4.79], [bx * 1.85 + px * 0.5, by * 1.85 + py * 0.5, -4.79],
      '#f6c945', { alpha: 0.9 });
  }
  const disc = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    disc.push([Math.cos(a) * 1.9, Math.sin(a) * 1.9, -4.8]);
  }
  p.push({ pts: disc, color: '#dfe9ee', alpha: 0.05 + throttle * 0.10, disc: true });
  // Exhaust stub and pitot.
  quad(p, [0.55, -0.62, -3.6], [0.72, -0.62, -3.6], [0.72, -0.78, -3.1], [0.55, -0.78, -3.1], INK);
  if (gearDown) {
    for (const s of [1, -1]) {
      quad(p, [s * 1.15, -0.5, -1.15], [s * 1.32, -0.5, -1.15], [s * 1.32, -1.55, -1.05], [s * 1.15, -1.55, -1.05], '#8a97a3');
      // Wheel: a fat octagon in the fore-aft plane.
      const wheel = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        wheel.push([s * 1.24, -1.78 + Math.sin(a) * 0.34, -1.1 + Math.cos(a) * 0.34]);
      }
      p.push({ pts: wheel, color: TYRE });
      quad(p, [s * 1.05, -1.95, -1.42], [s * 1.45, -1.95, -1.42], [s * 1.45, -1.55, -0.78], [s * 1.05, -1.55, -0.78], CREAM);
    }
    quad(p, [-0.07, -0.5, -3.9], [0.07, -0.5, -3.9], [0.07, -1.5, -3.85], [-0.07, -1.5, -3.85], '#8a97a3');
    const nose = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      nose.push([0, -1.72 + Math.sin(a) * 0.26, -3.85 + Math.cos(a) * 0.26]);
    }
    p.push({ pts: nose, color: TYRE });
  }
  return p;
}

// A cargo crate under a small canopy, for the drop mission.
export function buildCrate(spin) {
  const p = [];
  const s = 0.85;
  const rot = (x, y, z) => {
    const c = Math.cos(spin), sn = Math.sin(spin);
    return [x * c - z * sn, y, x * sn + z * c];
  };
  const faces = [
    [[-s, s, -s], [s, s, -s], [s, s, s], [-s, s, s], '#c98f4e'],
    [[s, s, -s], [s, -s, -s], [s, -s, s], [s, s, s], '#a8743a'],
    [[-s, -s, -s], [-s, s, -s], [-s, s, s], [-s, -s, s], '#a8743a'],
    [[-s, s, s], [s, s, s], [s, -s, s], [-s, -s, s], '#bd8446'],
    [[s, s, -s], [-s, s, -s], [-s, -s, -s], [s, -s, -s], '#bd8446'],
  ];
  for (const [a, b, c, d, col] of faces) quad(p, rot(...a), rot(...b), rot(...c), rot(...d), col);
  // Canopy: a shallow cone of ember cloth above the crate.
  const rim = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    rim.push([Math.cos(a) * 2.6, 3.4, Math.sin(a) * 2.6]);
  }
  p.push({ pts: rim, color: EMBER, alpha: 0.92 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    tri(p, [0, 4.1, 0], rim[i * 2], rim[i * 2 + 1], EMBER_D);
  }
  return p;
}
