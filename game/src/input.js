// Keyboard and mouse flight controls. Keys set held-state flags the flight
// model polls each frame; discrete actions (camera, gear, drop, pause) are
// queued as events main.js drains. Mouse position steers like a stick:
// offset from screen centre is roll and pitch demand, wheel is throttle.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.events = [];
    this.mouseX = 0;          // -1..1 stick demand
    this.mouseY = 0;
    this.mouseActive = false;
    this.mouseDown = false;
    this.clicks = [];
    this.wheelDelta = 0;

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      this.keys.add(k);
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
      this.events.push({ type: 'key', key: k });
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouseX = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
      this.mouseY = clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
      this.mouseActive = true;
      this.mousePx = e.clientX; this.mousePy = e.clientY;
    });
    canvas.addEventListener('mousedown', (e) => {
      this.mouseDown = true;
      this.clicks.push({ x: e.clientX, y: e.clientY });
      this.events.push({ type: 'click', x: e.clientX, y: e.clientY });
    });
    window.addEventListener('mouseup', () => { this.mouseDown = false; });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.wheelDelta += Math.sign(e.deltaY);
    }, { passive: false });

    // Touch: drag steers, a second finger's tap drops cargo.
    canvas.addEventListener('touchmove', (e) => {
      e.preventDefault();
      const t = e.touches[0];
      this.mouseX = clamp((t.clientX / window.innerWidth) * 2 - 1, -1, 1);
      this.mouseY = clamp((t.clientY / window.innerHeight) * 2 - 1, -1, 1);
      this.mouseActive = true;
    }, { passive: false });
    canvas.addEventListener('touchstart', (e) => {
      const t = e.touches[0];
      this.clicks.push({ x: t.clientX, y: t.clientY });
      this.events.push({ type: 'click', x: t.clientX, y: t.clientY });
    }, { passive: true });
  }

  held(...names) { return names.some((n) => this.keys.has(n)); }

  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  // Combined stick demand: keyboard wins while held, else the mouse.
  stick() {
    let roll = 0, pitch = 0;
    if (this.held('a', 'arrowleft')) roll -= 1;
    if (this.held('d', 'arrowright')) roll += 1;
    if (this.held('w', 'arrowup')) pitch += 1;      // W / up: nose up (arcade)
    if (this.held('s', 'arrowdown')) pitch -= 1;
    if (roll === 0 && this.mouseActive) roll = dead(this.mouseX * 1.35);
    if (pitch === 0 && this.mouseActive) pitch = dead(-this.mouseY * 1.25);
    return { roll: clamp(roll, -1, 1), pitch: clamp(pitch, -1, 1) };
  }

  rudder() {
    let r = 0;
    if (this.held('q')) r -= 1;
    if (this.held('e')) r += 1;
    return r;
  }

  throttleStep(dt) {
    let step = 0;
    if (this.held('shift')) step += dt * 0.55;
    if (this.held('control', 'ctrl')) step -= dt * 0.55;
    if (this.held('=')) step += dt * 0.55;
    if (this.held('-')) step -= dt * 0.55;
    if (this.wheelDelta !== 0) {
      step -= this.wheelDelta * 0.06;
      this.wheelDelta = 0;
    }
    return step;
  }
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function dead(v) { return Math.abs(v) < 0.07 ? 0 : v; }
