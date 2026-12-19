'use strict';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

function angleDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

function fmtTime(t) {
  if (t == null || !isFinite(t)) return '--:--.--';
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const cs = Math.floor((t * 100) % 100);
  return m + ':' + String(s).padStart(2, '0') + '.' + String(cs).padStart(2, '0');
}

const SAVE_KEY = 'asyncRushSave_v1';
const DEFAULT_SAVE = {
  stars: 0, unlocked: ['hatch'], selected: 'hatch',
  bestLap: null, bestRace: null, races: 0, wins: 0, muted: false, ownerMode: false,
};
const Save = {
  data: null,
  load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      this.data = Object.assign({}, DEFAULT_SAVE, raw ? JSON.parse(raw) : {});
    } catch (e) {
      this.data = Object.assign({}, DEFAULT_SAVE);
    }
    if (!Array.isArray(this.data.unlocked) || !this.data.unlocked.length) this.data.unlocked = ['hatch'];
    if (!isCarUnlocked(carDef(this.data.selected))) this.data.selected = 'hatch';
  },
  save() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.data)); } catch (e) { /* storage unavailable */ }
  },
};

const CARS = [
  { id: 'hatch', name: 'Rusty Hatch', unlockStars: 0, maxSpeed: 250, accel: 95, handling: 2.7, grip: 8.0, color: '#90a4ae',
    desc: 'Your reliable first car. Light, nimble, easy to drift.' },
  { id: 'coupe', name: 'Street Coupe', unlockStars: 3, maxSpeed: 300, accel: 120, handling: 2.9, grip: 8.8, color: '#42a5f5',
    desc: 'Balanced tarmac missile. Quick everywhere.' },
  { id: 'muscle', name: 'Muscle Car', unlockStars: 8, maxSpeed: 345, accel: 150, handling: 2.5, grip: 8.2, color: '#ef5350',
    desc: 'Brutal acceleration. Rewards brave right feet.' },
  { id: 'super', name: 'Supercar', unlockStars: 15, maxSpeed: 395, accel: 175, handling: 3.2, grip: 10.5, color: '#ffca28',
    desc: 'High-downforce weapon. Corners like it is on rails.' },
  { id: 'hyper', name: 'Hypercar', unlockStars: 25, maxSpeed: 450, accel: 205, handling: 3.5, grip: 12.0, color: '#ab47bc',
    desc: 'The endgame. 300+ km/h of pure attitude.' },
];
function carDef(id) { return CARS.find(c => c.id === id) || CARS[0]; }
function isCarUnlocked(c) { return Save.data.ownerMode === true || Save.data.unlocked.includes(c.id); }
Save.load();

class Track {
  constructor() {
    const cx = 900, cy = 700;
    const straightLength = 3600, radius = 460;
    const dense = [];
    const lineSteps = Math.ceil(straightLength / 6);
    const arcSteps = Math.ceil(Math.PI * radius / 6);
    for (let j = 0; j < lineSteps; j++) {
      const t = j / lineSteps;
      dense.push({ x: cx - straightLength / 2 + straightLength * t, y: cy + radius });
    }
    for (let j = 0; j < arcSteps; j++) {
      const a = Math.PI / 2 - Math.PI * j / arcSteps;
      dense.push({ x: cx + straightLength / 2 + radius * Math.cos(a), y: cy + radius * Math.sin(a) });
    }
    for (let j = 0; j < lineSteps; j++) {
      const t = j / lineSteps;
      dense.push({ x: cx + straightLength / 2 - straightLength * t, y: cy - radius });
    }
    for (let j = 0; j < arcSteps; j++) {
      const a = -Math.PI / 2 - Math.PI * j / arcSteps;
      dense.push({ x: cx - straightLength / 2 + radius * Math.cos(a), y: cy + radius * Math.sin(a) });
    }
    const cum = [0];
    for (let i = 1; i <= dense.length; i++) {
      const a = dense[i - 1], b = dense[i % dense.length];
      cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
    }
    this.length = cum[dense.length];
    this.ds = 6;
    const n = Math.floor(this.length / this.ds);
    this.samples = [];
    let seg = 0;
    for (let i = 0; i < n; i++) {
      const s = i * this.ds;
      while (seg < dense.length - 1 && cum[seg + 1] < s) seg++;
      const a = dense[seg], b = dense[(seg + 1) % dense.length];
      const segLen = cum[seg + 1] - cum[seg] || 1;
      const t = clamp((s - cum[seg]) / segLen, 0, 1);
      this.samples.push({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), s, tx: 0, ty: 0, nx: 0, ny: 0, curv: 0 });
    }
    const n2 = this.samples.length;
    for (let i = 0; i < n2; i++) {
      const prev = this.samples[(i - 1 + n2) % n2], next = this.samples[(i + 1) % n2];
      const sm = this.samples[i];
      const dx = next.x - prev.x, dy = next.y - prev.y;
      const len = Math.hypot(dx, dy) || 1;
      sm.tx = dx / len; sm.ty = dy / len;
      sm.nx = -sm.ty; sm.ny = sm.tx;
    }
    for (let i = 0; i < n2; i++) {
      const prev = this.samples[(i - 1 + n2) % n2], next = this.samples[(i + 1) % n2];
      const h0 = Math.atan2(prev.ty, prev.tx), h1 = Math.atan2(next.ty, next.tx);
      this.samples[i].curv = angleDiff(h0, h1) / (2 * this.ds);
    }
    this.width = 150;
  }

  wrapS(s) { return ((s % this.length) + this.length) % this.length; }

  pointAtDistance(s) {
    s = this.wrapS(s);
    const f = s / this.ds;
    const i = Math.floor(f) % this.samples.length;
    const j = (i + 1) % this.samples.length;
    const t = f - Math.floor(f);
    const a = this.samples[i], b = this.samples[j];
    return {
      x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t),
      tx: lerp(a.tx, b.tx, t), ty: lerp(a.ty, b.ty, t),
      nx: lerp(a.nx, b.nx, t), ny: lerp(a.ny, b.ny, t),
    };
  }

  nearest(x, y, hint) {
    const n = this.samples.length;
    let best = -1, bestD = Infinity;
    if (hint == null) {
      for (let i = 0; i < n; i++) {
        const sm = this.samples[i];
        const d = (sm.x - x) * (sm.x - x) + (sm.y - y) * (sm.y - y);
        if (d < bestD) { bestD = d; best = i; }
      }
    } else {
      for (let k = -70; k <= 70; k++) {
        const i = ((hint + k) % n + n) % n;
        const sm = this.samples[i];
        const d = (sm.x - x) * (sm.x - x) + (sm.y - y) * (sm.y - y);
        if (d < bestD) { bestD = d; best = i; }
      }
    }
    return best;
  }

  maxCurvatureAhead(s, dist) {
    const n = this.samples.length;
    const start = Math.floor(this.wrapS(s) / this.ds);
    const count = Math.ceil(dist / this.ds);
    let m = 0;
    for (let k = 0; k < count; k++) {
      const c = Math.abs(this.samples[(start + k) % n].curv);
      if (c > m) m = c;
    }
    return m;
  }
}

let nextCarId = 1;
class Car {
  constructor(def, track, x, y, angle, isPlayer) {
    this.id = nextCarId++;
    this.def = def;
    this.track = track;
    this.isPlayer = !!isPlayer;
    this.name = def.name;
    this.x = x; this.y = y; this.angle = angle;
    this.vx = 0; this.vy = 0;
    this.steerVisual = 0;
    this.lap = 0;
    this.nearIdx = track.nearest(x, y, null);
    this.trackS = track.wrapS(this.nearIdx * track.ds);
    this.lapStart = 0;
    this.lapTimes = [];
    this.finished = false;
    this.finishTime = null;
    this.offroad = false;
    this.slip = 0;
    this.speed = 0;
    this.braking = false;
    this.crashCooldown = 0;
    this.ai = null;
    this.onLap = null;
  }

  get forwardSpeed() { return this.vx * Math.cos(this.angle) + this.vy * Math.sin(this.angle); }
  get progress() { return this.lap * this.track.length + this.trackS; }

  updateLap(prevS, s) {
    const L = this.track.length;
    if (prevS > L * 0.75 && s < L * 0.25) {
      this.lap++;
      if (this.onLap) this.onLap(this.lap);
    } else if (prevS < L * 0.25 && s > L * 0.75) {
      this.lap--;
    }
  }

  step(dt, ctrl) {
    const track = this.track;
    const cos = Math.cos(this.angle), sin = Math.sin(this.angle);
    let vF = this.vx * cos + this.vy * sin;
    let vL = -this.vx * sin + this.vy * cos;

    this.nearIdx = track.nearest(this.x, this.y, this.nearIdx);
    const sm = track.samples[this.nearIdx];
    const dx = this.x - sm.x, dy = this.y - sm.y;
    const lateral = dx * sm.nx + dy * sm.ny;
    this.offroad = Math.abs(lateral) > track.width / 2 + 6;
    const prevS = this.trackS;
    this.trackS = track.wrapS(this.nearIdx * track.ds + (dx * sm.tx + dy * sm.ty));
    this.updateLap(prevS, this.trackS);

    const throttle = ctrl.throttle || 0;
    const brake = ctrl.brake || 0;
    const steer = ctrl.steer || 0;
    const hb = ctrl.handbrake ? 1 : 0;
    this.braking = brake > 0;

    const maxF = this.offroad ? this.def.maxSpeed * 0.42 : this.def.maxSpeed;
    let engine = throttle * this.def.accel * clamp(1 - vF / maxF, 0, 1);
    if (throttle > 0 && vF < 0) engine = throttle * this.def.accel;
    vF += engine * dt;
    if (brake > 0) {
      if (vF > 5) vF -= brake * 340 * dt;
      else vF -= brake * this.def.accel * 0.55 * dt;
    }
    const dragK = this.offroad ? 2.4 : 0.35;
    vF -= vF * dragK * dt;
    if (throttle === 0 && brake === 0) vF -= vF * 0.4 * dt;
    vF = clamp(vF, -this.def.maxSpeed * 0.3, maxF);

    let gripNow = this.def.grip * (hb ? 0.22 : 1) * (this.offroad ? 0.55 : 1);
    gripNow *= (1 - 0.35 * clamp(Math.abs(vF) / this.def.maxSpeed, 0, 1));
    vL *= Math.exp(-gripNow * dt);

    this.vx = vF * cos - vL * sin;
    this.vy = vF * sin + vL * cos;

    const sp = Math.abs(vF);
    const authority = this.def.handling * clamp(sp / 90, 0, 1) * (1 - 0.45 * clamp(sp / this.def.maxSpeed, 0, 1));
    this.angle += steer * authority * dt * (vF < -1 ? -1 : 1) * (hb ? 1.35 : 1);
    this.steerVisual = lerp(this.steerVisual, steer, clamp(dt * 8, 0, 1));

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.speed = Math.hypot(this.vx, this.vy);
    this.slip = Math.abs(vL);
    if (this.crashCooldown > 0) this.crashCooldown -= dt;
  }
}

function aiControls(car, raceTime, playerProgress) {
  const ai = car.ai;
  const track = car.track;
  const speed = car.speed;
  const look = 70 + speed * 0.5;
  const t = track.pointAtDistance(car.trackS + look);
  const desired = Math.atan2(t.y - car.y, t.x - car.x);
  const steer = clamp(angleDiff(car.angle, desired) * 2.4, -1, 1);

  const view = 120 + speed * 2.2;
  const curv = Math.max(track.maxCurvatureAhead(car.trackS, view), 0.0001);
  const latAccel = car.def.grip * 38 * ai.skill;
  let target = Math.sqrt(latAccel / curv);
  target = Math.min(target, car.def.maxSpeed * ai.pace);
  if (playerProgress != null) {
    const gap = playerProgress - car.progress;
    target *= clamp(1 + gap / 12000, 0.92, 1.1);
  }
  target *= 1 + 0.03 * Math.sin(raceTime * 0.7 + ai.phase);

  const fwd = car.forwardSpeed;
  let throttle = 0, brake = 0;
  if (fwd < target) throttle = clamp((target - fwd) / 40, 0, 1);
  if (fwd > target * 1.12) { brake = clamp((fwd - target * 1.12) / 60, 0, 1); throttle = 0; }
  return { throttle, brake, steer, handbrake: false };
}

function collideCars(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const minDist = 34;
  if (dist >= minDist || dist === 0) return 0;
  const nx = dx / dist, ny = dy / dist;
  const overlap = minDist - dist;
  a.x -= nx * overlap / 2; a.y -= ny * overlap / 2;
  b.x += nx * overlap / 2; b.y += ny * overlap / 2;
  const relVel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (relVel < 0) {
    const j = -(1 + 0.4) * relVel / 2;
    a.vx -= j * nx; a.vy -= j * ny;
    b.vx += j * nx; b.vy += j * ny;
    return Math.abs(relVel);
  }
  return 0;
}

function projectPoint(camX, camY, camAngle, camHeight, focal, horizon, screenW, wx, wy) {
  const dx = wx - camX, dy = wy - camY;
  const cos = Math.cos(camAngle), sin = Math.sin(camAngle);
  const z = dx * cos + dy * sin;
  const x = -dx * sin + dy * cos;
  if (z < 1) return null;
  return {
    sx: screenW / 2 + (x / z) * focal,
    sy: horizon + (camHeight / z) * focal,
    scale: focal / z,
    z,
  };
}

const GEARS = [0, 0.24, 0.42, 0.6, 0.78, 1.01];
function rpmOf(car) {
  const f = clamp(car.forwardSpeed / car.def.maxSpeed, 0, 1);
  let g = 0;
  while (g < GEARS.length - 2 && f > GEARS[g + 1]) g++;
  const rpm01 = clamp((f - GEARS[g]) / (GEARS[g + 1] - GEARS[g]), 0, 1);
  return { gear: g + 1, rpm01: 0.18 + 0.82 * rpm01, frac: f };
}

class GameAudio {
  constructor() { this.ctx = null; this.muted = false; }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 600;
    this.osc1 = ctx.createOscillator();
    this.osc1.type = 'sawtooth';
    this.osc2 = ctx.createOscillator();
    this.osc2.type = 'square';
    const g2 = ctx.createGain(); g2.gain.value = 0.4;
    this.osc1.connect(this.engineFilter);
    this.osc2.connect(g2); g2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.osc1.start(); this.osc2.start();

    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;

    this.screechSrc = ctx.createBufferSource();
    this.screechSrc.buffer = buf; this.screechSrc.loop = true;
    this.screechFilter = ctx.createBiquadFilter();
    this.screechFilter.type = 'bandpass';
    this.screechFilter.frequency.value = 2200;
    this.screechFilter.Q.value = 2.5;
    this.screechGain = ctx.createGain();
    this.screechGain.gain.value = 0;
    this.screechSrc.connect(this.screechFilter);
    this.screechFilter.connect(this.screechGain);
    this.screechGain.connect(this.master);
    this.screechSrc.start();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.9;
  }

  updateEngine(rpm01, throttle, active) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const f = 42 + rpm01 * 165;
    this.osc1.frequency.setTargetAtTime(f, t, 0.03);
    this.osc2.frequency.setTargetAtTime(f * 0.5, t, 0.03);
    this.engineFilter.frequency.setTargetAtTime(350 + throttle * 1400 + rpm01 * 900, t, 0.05);
    const vol = active ? 0.045 + throttle * 0.06 + rpm01 * 0.035 : 0;
    this.engineGain.gain.setTargetAtTime(vol, t, 0.08);
  }

  updateScreech(slip, offroad, active) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const amount = active ? clamp((slip - 25) / 110, 0, 1) : 0;
    this.screechGain.gain.setTargetAtTime(amount * (offroad ? 0.1 : 0.22), t, 0.05);
    this.screechFilter.frequency.setTargetAtTime(offroad ? 500 : 2200, t, 0.05);
  }

  beep(freq, dur, vol) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square'; osc.frequency.value = freq;
    g.gain.setValueAtTime(vol || 0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  crash(intensity) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const vol = clamp(intensity / 250, 0.05, 0.5);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 900;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + 0.3);
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'sine'; osc.frequency.setValueAtTime(90, t);
    osc.frequency.exponentialRampToValueAtTime(40, t + 0.18);
    og.gain.setValueAtTime(vol, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    osc.connect(og); og.connect(this.master);
    osc.start(t); osc.stop(t + 0.22);
  }

  silenceCars() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(0, t, 0.1);
    this.screechGain.gain.setTargetAtTime(0, t, 0.1);
  }
}

// ===== UI =====

const $ = id => document.getElementById(id);
const canvas = $('game-canvas');
const ctx2d = canvas.getContext('2d');
const mini = $('minimap');
const miniCtx = mini.getContext('2d');
const track = new Track();
const audio = new GameAudio();

const keys = {};
window.addEventListener('keydown', e => {
  keys[e.key.toLowerCase()] = true;
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(e.key.toLowerCase())) e.preventDefault();
  if (e.key === 'Escape') togglePause();
  if (e.key.toLowerCase() === 'm') toggleMute();
});
window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

const CAM_HEIGHT = 55;
const FOCAL = () => canvas.height * 0.8;
const HORIZON = () => canvas.height * 0.42;
const MAX_DIST = 1500;
const NEAR_Z = 45;

const Race = {
  state: 'menu',
  mode: 'race',
  cars: [],
  player: null,
  time: 0,
  laps: 3,
  countdown: 0,
  lastCount: 4,
  positions: [],
  pausedFrom: null,
  recordAtStart: null,
};

function playerControls() {
  const left = keys['a'] || keys['arrowleft'];
  const right = keys['d'] || keys['arrowright'];
  return {
    throttle: (keys['w'] || keys['arrowup']) ? 1 : 0,
    brake: (keys['s'] || keys['arrowdown']) ? 1 : 0,
    steer: (right ? 1 : 0) - (left ? 1 : 0),
    handbrake: !!keys[' '],
  };
}

function startRace(mode) {
  audio.ensure();
  Race.mode = mode;
  Race.cars = [];
  Race.time = 0;
  Race.laps = 3;
  Race.state = 'countdown';
  Race.countdown = 3.99;
  Race.lastCount = 4;
  Race.recordAtStart = Save.data.bestLap;

  const def = carDef(Save.data.selected);
  const grid = [
    { s: 50, lat: -32 }, { s: 50, lat: 32 },
    { s: 110, lat: -32 }, { s: 110, lat: 32 },
  ];
  const aiDefs = [carDef('coupe'), carDef('muscle'), carDef('super')];
  const skills = [0.97, 0.93, 0.89];
  const order = mode === 'race' ? [0, 1, 2, 3] : [3];

  order.forEach(slot => {
    const g = grid[slot];
    const p = track.pointAtDistance(g.s);
    const x = p.x + p.nx * g.lat, y = p.y + p.ny * g.lat;
    const angle = Math.atan2(p.ty, p.tx);
    const isPlayer = slot === 3;
    const car = new Car(isPlayer ? def : aiDefs[slot], track, x, y, angle, isPlayer);
    if (isPlayer) car.name = def.name;
    else {
      car.name = ['Rival Vega', 'Rival Toro', 'Rival Blade'][slot];
      car.ai = { skill: skills[slot], pace: skills[slot], phase: slot * 2.1 };
    }
    car.onLap = lap => onLap(car, lap);
    Race.cars.push(car);
    if (isPlayer) Race.player = car;
  });

  showScreen(null);
  $('hud').classList.remove('hidden');
  $('countdown').classList.remove('hidden');
  updateHudStatic();
}

function onLap(car, lap) {
  const lapTime = Race.time - car.lapStart;
  car.lapStart = Race.time;
  car.lapTimes.push(lapTime);
  if (car.isPlayer) {
    if (Save.data.bestLap == null || lapTime < Save.data.bestLap) {
      Save.data.bestLap = lapTime;
      Save.save();
      showMessage('NEW LAP RECORD! ' + fmtTime(lapTime));
      audio.beep(990, 0.25, 0.15);
    } else {
      showMessage('Lap ' + lap + ': ' + fmtTime(lapTime));
    }
  }
  if (lap >= Race.laps && !car.finished) {
    car.finished = true;
    car.finishTime = Race.time;
    if (car.isPlayer) finishRace();
  }
}

function finishRace() {
  Race.state = 'finished';
  audio.silenceCars();
  const player = Race.player;
  const sorted = [...Race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  const pos = sorted.indexOf(player) + 1;
  const total = player.finishTime;

  let starsEarned = 0;
  const newRecords = [];
  if (Race.mode === 'race') {
    starsEarned = [3, 2, 1, 0][pos - 1] || 0;
    Save.data.races++;
    if (pos === 1) Save.data.wins++;
    if (Save.data.bestRace == null || total < Save.data.bestRace) {
      Save.data.bestRace = total;
      newRecords.push('race');
    }
  } else {
    const playerBest = Math.min(...player.lapTimes);
    if (Race.recordAtStart == null || playerBest < Race.recordAtStart) {
      starsEarned = 1;
      newRecords.push('lap');
    }
  }
  Save.data.stars += starsEarned;

  const unlocks = [];
  for (const c of CARS) {
    if (Save.data.stars >= c.unlockStars && !Save.data.unlocked.includes(c.id)) {
      Save.data.unlocked.push(c.id);
      unlocks.push(c.name);
    }
  }
  Save.save();

  $('results-title').textContent = Race.mode === 'race'
    ? ['🥇 Victory!', '🥈 2nd place', '🥉 3rd place', '4th place'][pos - 1]
    : '⏱️ Time Trial complete';
  const rows = $('results-rows');
  rows.innerHTML = '';
  if (Race.mode === 'race') {
    sorted.forEach((c, i) => {
      const div = document.createElement('div');
      div.className = 'result-row' + (c.isPlayer ? ' me' : '');
      const time = c.finished ? fmtTime(c.finishTime) : 'DNF';
      div.innerHTML = '<span>' + (i + 1) + '. ' + c.name + '</span><span>' + time + '</span>';
      rows.appendChild(div);
    });
  }
  const best = document.createElement('div');
  best.className = 'result-row me';
  best.innerHTML = '<span>Your best lap</span><span>' + fmtTime(Math.min(...player.lapTimes)) +
    (newRecords.includes('lap') ? ' <span class="new-record">NEW RECORD!</span>' : '') + '</span>';
  rows.appendChild(best);
  const totalRow = document.createElement('div');
  totalRow.className = 'result-row me';
  totalRow.innerHTML = '<span>Total time</span><span>' + fmtTime(total) + (newRecords.includes('race') ? ' <span class="new-record">NEW RECORD!</span>' : '') + '</span>';
  rows.appendChild(totalRow);

  $('results-stars').textContent = '⭐ +' + starsEarned + ' stars  (' + Save.data.stars + ' total)';
  $('results-unlocks').innerHTML = unlocks.length ? '🚗 Unlocked: ' + unlocks.join(', ') : '';
  showScreen('screen-results');
  $('hud').classList.add('hidden');
  audio.beep(660, 0.2); setTimeout(() => audio.beep(880, 0.35), 200);
}

function updateRace(dt) {
  if (Race.state === 'countdown') {
    Race.countdown -= dt;
    const n = Math.ceil(Race.countdown);
    if (n !== Race.lastCount && n > 0) {
      Race.lastCount = n;
      $('countdown-text').textContent = n;
      $('countdown-text').classList.remove('go');
      audio.beep(440, 0.15);
    }
    if (Race.countdown <= 0) {
      Race.state = 'racing';
      $('countdown-text').textContent = 'GO!';
      $('countdown-text').classList.add('go');
      audio.beep(880, 0.4, 0.22);
      setTimeout(() => $('countdown').classList.add('hidden'), 700);
    }
    return;
  }
  if (Race.state !== 'racing') return;

  Race.time += dt;
  const player = Race.player;

  for (const car of Race.cars) {
    if (car.finished) continue;
    let ctrl;
    if (car.isPlayer) ctrl = playerControls();
    else ctrl = aiControls(car, Race.time, player.progress);
    car.step(dt, ctrl);
  }

  for (let i = 0; i < Race.cars.length; i++) {
    for (let j = i + 1; j < Race.cars.length; j++) {
      const impact = collideCars(Race.cars[i], Race.cars[j]);
      if (impact > 60) {
        const involvesPlayer = Race.cars[i].isPlayer || Race.cars[j].isPlayer;
        if (involvesPlayer) {
          const car = Race.cars[i].isPlayer ? Race.cars[i] : Race.cars[j];
          if (car.crashCooldown <= 0) {
            audio.crash(impact);
            car.crashCooldown = 0.4;
          }
        }
      }
    }
  }

  updatePositions();
  updateHud();
  updateAudio();
}

function updatePositions() {
  Race.positions = [...Race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
}

function updateAudio() {
  const p = Race.player;
  if (!p) return;
  const { rpm01 } = rpmOf(p);
  const throttle = playerControls().throttle;
  const active = Race.state === 'racing' && !p.finished;
  audio.updateEngine(rpm01, throttle, active);
  audio.updateScreech(p.slip, p.offroad, active && p.speed > 40);
}

let messageTimer = null;
function showMessage(text) {
  const el = $('hud-message');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

function updateHudStatic() {
  $('hud-lap').textContent = 'LAP 1/' + Race.laps;
}

function updateHud() {
  const p = Race.player;
  const lapNum = clamp(p.lap + 1, 1, Race.laps);
  $('hud-lap').textContent = 'LAP ' + lapNum + '/' + Race.laps;
  const pos = Race.positions.indexOf(p) + 1;
  $('hud-pos').textContent = 'POS ' + pos + '/' + Race.cars.length;
  const lapProgress = clamp(p.trackS / track.length, 0, 1);
  const totalProgress = clamp((p.lap + lapProgress) / Race.laps, 0, 1);
  $('hud-progress').style.width = (totalProgress * 100).toFixed(1) + '%';
  $('hud-laptime').textContent = fmtTime(Race.time - p.lapStart);
  $('hud-lastlap').textContent = fmtTime(p.lapTimes.length ? p.lapTimes[p.lapTimes.length - 1] : null);
  $('hud-bestlap').textContent = fmtTime(p.lapTimes.length ? Math.min(...p.lapTimes) : Save.data.bestLap);
  $('hud-total').textContent = fmtTime(Race.time);
}

function showScreen(id) {
  for (const el of document.querySelectorAll('.screen')) el.classList.add('hidden');
  if (id) $(id).classList.remove('hidden');
}

function goMenu() {
  Race.state = 'menu';
  Race.cars = [];
  Race.player = null;
  audio.silenceCars();
  $('hud').classList.add('hidden');
  $('countdown').classList.add('hidden');
  $('menu-stars').textContent = Save.data.stars;
  $('menu-bestlap').textContent = fmtTime(Save.data.bestLap);
  $('menu-bestrace').textContent = fmtTime(Save.data.bestRace);
  showScreen('screen-menu');
}

function togglePause() {
  if (Race.state === 'racing' || Race.state === 'countdown') {
    Race.pausedFrom = Race.state;
    Race.state = 'paused';
    showScreen('screen-pause');
    audio.silenceCars();
  } else if (Race.state === 'paused') {
    Race.state = Race.pausedFrom;
    showScreen(null);
  }
}

function toggleMute() {
  Save.data.muted = !Save.data.muted;
  Save.save();
  audio.setMuted(Save.data.muted);
  $('btn-mute').textContent = Save.data.muted ? '🔇' : '🔊';
}

function renderGarage() {
  $('garage-stars').textContent = '⭐ ' + Save.data.stars + ' stars';
  const ownerBtn = $('btn-owner');
  ownerBtn.textContent = Save.data.ownerMode
    ? '🔒 Owner mode ON — click to re-lock cars'
    : '🔓 Owner mode — unlock all cars';
  ownerBtn.classList.toggle('owner-on', Save.data.ownerMode);
  const next = CARS.find(c => !isCarUnlocked(c));
  if (next) {
    $('garage-next-label').textContent = 'Next unlock: ' + next.name + ' — ' + Save.data.stars + '/' + next.unlockStars + ' stars';
    const prev = CARS[CARS.indexOf(next) - 1];
    const base = prev ? prev.unlockStars : 0;
    const have = clamp(Save.data.stars - base, 0, next.unlockStars - base);
    const need = next.unlockStars - base;
    $('garage-next-bar').style.width = (have / need * 100).toFixed(1) + '%';
  } else {
    $('garage-next-label').textContent = Save.data.ownerMode ? 'Owner mode: every car is unlocked.' : 'All cars unlocked. You legend.';
    $('garage-next-bar').style.width = '100%';
  }
  const container = $('garage-cars');
  container.innerHTML = '';
  const stats = [
    ['Speed', c => c.maxSpeed / 450],
    ['Accel', c => c.accel / 205],
    ['Handling', c => c.handling / 3.5],
    ['Grip', c => c.grip / 12],
  ];
  for (const c of CARS) {
    const unlocked = isCarUnlocked(c);
    const card = document.createElement('div');
    card.className = 'car-card' + (unlocked ? '' : ' locked');
    let statHtml = '';
    for (const [label, fn] of stats) {
      statHtml += '<div class="stat-row"><label>' + label + '</label><div class="bar"><div style="width:' +
        (fn(c) * 100).toFixed(0) + '%"></div></div></div>';
    }
    let status, btn;
    if (!unlocked) {
      status = '🔒 Unlocks at ' + c.unlockStars + ' stars';
      btn = '<button class="big-btn" disabled>Locked</button>';
    } else if (Save.data.selected === c.id) {
      status = '✔ Selected';
      btn = '<button class="big-btn selected" disabled>In use</button>';
    } else {
      status = '';
      btn = '<button class="big-btn select-car" data-car="' + c.id + '">Select</button>';
    }
    card.innerHTML =
      '<div class="car-name">' + c.name + '</div>' +
      '<div class="car-swatch" style="background:' + c.color + '"></div>' +
      '<div class="car-desc">' + c.desc + '</div>' + statHtml +
      '<div class="car-status">' + status + '</div>' + btn;
    container.appendChild(card);
  }
  container.querySelectorAll('.select-car').forEach(btn => {
    btn.addEventListener('click', () => {
      Save.data.selected = btn.dataset.car;
      Save.save();
      audio.ensure(); audio.beep(660, 0.08, 0.1);
      renderGarage();
    });
  });
}

function renderRecords() {
  $('rec-bestlap').textContent = fmtTime(Save.data.bestLap);
  $('rec-bestrace').textContent = fmtTime(Save.data.bestRace);
  $('rec-races').textContent = Save.data.races;
  $('rec-wins').textContent = Save.data.wins;
}

$('btn-race').addEventListener('click', () => startRace('race'));
$('btn-tt').addEventListener('click', () => startRace('tt'));
$('btn-garage').addEventListener('click', () => { renderGarage(); showScreen('screen-garage'); });
$('btn-records').addEventListener('click', () => { renderRecords(); showScreen('screen-records'); });
$('btn-resume').addEventListener('click', togglePause);
$('btn-restart').addEventListener('click', () => startRace(Race.mode));
$('btn-quit').addEventListener('click', goMenu);
$('btn-again').addEventListener('click', () => startRace(Race.mode));
$('btn-pause').addEventListener('click', togglePause);
$('btn-mute').addEventListener('click', toggleMute);
$('btn-owner').addEventListener('click', () => {
  Save.data.ownerMode = !Save.data.ownerMode;
  if (!Save.data.ownerMode && !isCarUnlocked(carDef(Save.data.selected))) Save.data.selected = 'hatch';
  Save.save();
  renderGarage();
});
$('btn-reset-records').addEventListener('click', () => {
  if (confirm('Reset all records, stars and unlocks?')) {
    const muted = Save.data.muted;
    Save.data = Object.assign({}, DEFAULT_SAVE, { muted });
    Save.save();
    renderRecords();
  }
});
document.querySelectorAll('[data-back="menu"]').forEach(btn => btn.addEventListener('click', goMenu));

const roadside = [];
{
  let i = 0;
  for (let s = 180; s < track.length; s += 230, i++) {
    const p = track.pointAtDistance(s);
    const side = i % 2 === 0 ? -1 : 1;
    const type = ['barrier', 'tires', 'sign', 'barrier', 'tires'][i % 5];
    const lat = side * (track.width / 2 + 34 + (i * 37) % 50);
    roadside.push({ x: p.x + p.nx * lat, y: p.y + p.ny * lat, type, s });
  }
  for (let s = 0; s < track.length; s += 90) {
    const curv = track.samples[Math.floor(s / track.ds) % track.samples.length].curv;
    if (Math.abs(curv) > 0.0045) {
      const p = track.pointAtDistance(s);
      const side = curv > 0 ? -1 : 1;
      const lat = side * (track.width / 2 + 22);
      roadside.push({ x: p.x + p.nx * lat, y: p.y + p.ny * lat, type: 'chevron', dir: curv > 0 ? 1 : -1, s });
    }
  }
  for (const s of [400, 1700, 2900]) {
    const p = track.pointAtDistance(s);
    const lat = track.width / 2 + 60;
    roadside.push({ x: p.x + p.nx * lat, y: p.y + p.ny * lat, type: 'billboard', s });
  }
}

function drawRoadScene(cam) {
  const W = canvas.width, H = canvas.height;
  const horizon = HORIZON(), focal = FOCAL();

  const sky = ctx2d.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#2f6fb2');
  sky.addColorStop(1, '#cfe8ff');
  ctx2d.fillStyle = sky;
  ctx2d.fillRect(0, 0, W, horizon + 1);

  const sunX = W * 0.78, sunY = horizon * 0.35, sunR = H * 0.09;
  const sun = ctx2d.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunR * 2.4);
  sun.addColorStop(0, 'rgba(255,244,196,0.95)');
  sun.addColorStop(0.35, 'rgba(255,236,170,0.5)');
  sun.addColorStop(1, 'rgba(255,236,170,0)');
  ctx2d.fillStyle = sun;
  ctx2d.fillRect(sunX - sunR * 2.4, sunY - sunR * 2.4, sunR * 4.8, sunR * 4.8);

  ctx2d.fillStyle = 'rgba(255,255,255,0.75)';
  for (const cl of [[0.15, 0.18, 1], [0.45, 0.1, 0.7], [0.6, 0.28, 0.85]]) {
    const cx = W * cl[0] + Math.sin(performance.now() / 9000 + cl[0] * 10) * 30;
    const cy = horizon * cl[1];
    const s = H * 0.02 * cl[2];
    ctx2d.beginPath();
    ctx2d.ellipse(cx, cy, s * 3, s, 0, 0, TAU);
    ctx2d.ellipse(cx + s * 2, cy + s * 0.3, s * 2, s * 0.8, 0, 0, TAU);
    ctx2d.ellipse(cx - s * 2, cy + s * 0.4, s * 1.6, s * 0.7, 0, 0, TAU);
    ctx2d.fill();
  }

  const ground = ctx2d.createLinearGradient(0, horizon, 0, H);
  ground.addColorStop(0, '#858b90');
  ground.addColorStop(1, '#565c61');
  ctx2d.fillStyle = ground;
  ctx2d.fillRect(0, horizon, W, H - horizon);

  const camIdx = track.nearest(cam.x, cam.y, null);
  const camS = track.samples[camIdx].s;
  const n = track.samples.length;
  const proj = (wx, wy) => projectPoint(cam.x, cam.y, cam.angle, CAM_HEIGHT, focal, horizon, W, wx, wy);

  const sections = [];
  for (let k = 0; k < n; k += 2) {
    const sm = track.samples[(camIdx + k) % n];
    const ahead = track.wrapS(sm.s - camS);
    if (ahead > MAX_DIST) break;
    const hw = track.width / 2;
    const c = proj(sm.x, sm.y);
    if (!c || c.z < NEAR_Z) continue;
    const lo = proj(sm.x - sm.nx * (hw + 14), sm.y - sm.ny * (hw + 14));
    const li = proj(sm.x - sm.nx * hw, sm.y - sm.ny * hw);
    const ri = proj(sm.x + sm.nx * hw, sm.y + sm.ny * hw);
    const ro = proj(sm.x + sm.nx * (hw + 14), sm.y + sm.ny * (hw + 14));
    if (!lo || !li || !ri || !ro) continue;
    sections.push({ s: sm.s, z: c.z, lo, li, ri, ro });
  }

  const quad = (a1, a2, b1, b2, color) => {
    ctx2d.fillStyle = color;
    ctx2d.beginPath();
    ctx2d.moveTo(a1.sx, a1.sy);
    ctx2d.lineTo(a2.sx, a2.sy);
    ctx2d.lineTo(b1.sx, b1.sy);
    ctx2d.lineTo(b2.sx, b2.sy);
    ctx2d.closePath();
    ctx2d.fill();
  };

  for (let i = sections.length - 1; i > 0; i--) {
    const far = sections[i], near = sections[i - 1];
    quad(near.lo, near.li, far.li, far.lo, '#686e73');
    quad(near.ri, near.ro, far.ro, far.ri, '#686e73');
    const slab = Math.floor(far.s / 90) % 2 === 0;
    quad(near.li, near.ri, far.ri, far.li, slab ? '#858b90' : '#7f858a');
    if (Math.floor(near.s / 90) !== Math.floor(far.s / 90)) {
      ctx2d.strokeStyle = 'rgba(70, 75, 79, 0.45)';
      ctx2d.lineWidth = 1;
      ctx2d.beginPath();
      ctx2d.moveTo(near.li.sx, near.li.sy);
      ctx2d.lineTo(near.ri.sx, near.ri.sy);
      ctx2d.stroke();
    }
  }

  const drawables = [];
  for (const obj of roadside) {
    const ahead = track.wrapS(obj.s - camS);
    if (ahead < 30 || ahead > MAX_DIST) continue;
    const p = proj(obj.x, obj.y);
    if (!p || p.z < NEAR_Z) continue;
    drawables.push({ z: p.z, kind: 'obj', obj, p });
  }
  for (const car of Race.cars) {
    if (car.isPlayer) continue;
    const p = proj(car.x, car.y);
    if (!p || p.z < NEAR_Z || p.z > MAX_DIST) continue;
    drawables.push({ z: p.z, kind: 'car', car, p });
  }
  const gantryP = proj(track.samples[0].x, track.samples[0].y);
  if (gantryP && gantryP.z >= NEAR_Z && gantryP.z < MAX_DIST) {
    drawables.push({ z: gantryP.z, kind: 'gantry', p: gantryP });
  }
  drawables.sort((a, b) => b.z - a.z);

  for (const d of drawables) {
    if (d.kind === 'car') drawCarRear(d.car, d.p);
    else if (d.kind === 'gantry') drawGantry(d.p);
    else drawRoadsideObject(d.obj, d.p);
  }

  const fog = ctx2d.createLinearGradient(0, horizon - 4, 0, horizon + H * 0.22);
  fog.addColorStop(0, 'rgba(207,232,255,0.95)');
  fog.addColorStop(1, 'rgba(207,232,255,0)');
  ctx2d.fillStyle = fog;
  ctx2d.fillRect(0, horizon - 4, W, H * 0.22 + 4);
}

function drawRoadsideObject(obj, p) {
  const sc = p.scale, x = p.sx, y = p.sy;
  if (obj.type === 'barrier') {
    const w = 46 * sc, h = 13 * sc;
    for (let i = 0; i < 4; i++) {
      ctx2d.fillStyle = i % 2 === 0 ? '#a0a6ab' : '#737a80';
      ctx2d.fillRect(x - w / 2 + i * w / 4, y - h, w / 4, h);
    }
  } else if (obj.type === 'tires') {
    for (let i = 0; i < 3; i++) {
      ctx2d.fillStyle = '#1c1c1c';
      ctx2d.beginPath(); ctx2d.arc(x, y - 6 * sc - i * 9 * sc, 7 * sc, 0, TAU); ctx2d.fill();
      ctx2d.fillStyle = '#424242';
      ctx2d.beginPath(); ctx2d.arc(x, y - 6 * sc - i * 9 * sc, 3 * sc, 0, TAU); ctx2d.fill();
    }
  } else if (obj.type === 'sign') {
    ctx2d.fillStyle = '#78909c';
    ctx2d.fillRect(x - 1.5 * sc, y - 42 * sc, 3 * sc, 42 * sc);
    ctx2d.fillStyle = '#1565c0';
    ctx2d.fillRect(x - 15 * sc, y - 62 * sc, 30 * sc, 20 * sc);
    ctx2d.fillStyle = '#ffffff';
    ctx2d.font = 'bold ' + Math.max(6, 11 * sc) + 'px sans-serif';
    ctx2d.textAlign = 'center';
    ctx2d.fillText('ASYNC', x, y - 48 * sc);
  } else if (obj.type === 'chevron') {
    ctx2d.fillStyle = '#78909c';
    ctx2d.fillRect(x - 1.5 * sc, y - 30 * sc, 3 * sc, 30 * sc);
    ctx2d.fillStyle = '#ffca28';
    ctx2d.fillRect(x - 13 * sc, y - 48 * sc, 26 * sc, 18 * sc);
    ctx2d.strokeStyle = '#212121';
    ctx2d.lineWidth = Math.max(1.5, 3 * sc);
    ctx2d.beginPath();
    const dir = obj.dir;
    ctx2d.moveTo(x - dir * 6 * sc, y - 44 * sc);
    ctx2d.lineTo(x + dir * 5 * sc, y - 39 * sc);
    ctx2d.lineTo(x - dir * 6 * sc, y - 34 * sc);
    ctx2d.stroke();
  } else if (obj.type === 'billboard') {
    ctx2d.fillStyle = '#37474f';
    ctx2d.fillRect(x - 2 * sc, y - 55 * sc, 4 * sc, 55 * sc);
    ctx2d.fillStyle = '#101418';
    ctx2d.fillRect(x - 34 * sc, y - 92 * sc, 68 * sc, 38 * sc);
    ctx2d.strokeStyle = '#40c4ff';
    ctx2d.lineWidth = Math.max(1, 2 * sc);
    ctx2d.strokeRect(x - 34 * sc, y - 92 * sc, 68 * sc, 38 * sc);
    ctx2d.fillStyle = '#40c4ff';
    ctx2d.font = 'italic bold ' + Math.max(7, 15 * sc) + 'px sans-serif';
    ctx2d.textAlign = 'center';
    ctx2d.fillText('ASYNC RUSH', x, y - 68 * sc);
  }
}

function drawCarRear(car, p) {
  const sc = p.scale, x = p.sx, y = p.sy;
  const w = 22 * sc, bodyH = 15 * sc;
  ctx2d.fillStyle = 'rgba(0,0,0,0.35)';
  ctx2d.beginPath();
  ctx2d.ellipse(x, y, 13 * sc, 4 * sc, 0, 0, TAU);
  ctx2d.fill();
  ctx2d.fillStyle = '#151a1e';
  ctx2d.fillRect(x - w / 2 - 2 * sc, y - 6 * sc, 4 * sc, 6 * sc);
  ctx2d.fillRect(x + w / 2 - 2 * sc, y - 6 * sc, 4 * sc, 6 * sc);
  ctx2d.fillStyle = car.def.color;
  ctx2d.beginPath();
  ctx2d.roundRect(x - w / 2, y - bodyH, w, bodyH, 3 * sc);
  ctx2d.fill();
  ctx2d.fillStyle = 'rgba(20,30,40,0.9)';
  ctx2d.beginPath();
  ctx2d.roundRect(x - w * 0.32, y - bodyH - 7 * sc, w * 0.64, 8 * sc, 2 * sc);
  ctx2d.fill();
  ctx2d.fillStyle = car.braking ? '#ff1744' : '#b71c1c';
  ctx2d.fillRect(x - w / 2 + 2 * sc, y - bodyH + 3 * sc, 4 * sc, 3 * sc);
  ctx2d.fillRect(x + w / 2 - 6 * sc, y - bodyH + 3 * sc, 4 * sc, 3 * sc);
}

function drawGantry(p) {
  const sc = p.scale, x = p.sx, y = p.sy;
  const halfW = (track.width / 2 + 10) * sc;
  const h = 95 * sc;
  ctx2d.fillStyle = '#37474f';
  ctx2d.fillRect(x - halfW - 3 * sc, y - h, 6 * sc, h);
  ctx2d.fillRect(x + halfW - 3 * sc, y - h, 6 * sc, h);
  const cols = 12, cw = (halfW * 2) / cols;
  for (let i = 0; i < cols; i++) {
    for (let r = 0; r  < 2; r++) {
      ctx2d.fillStyle = (i + r) % 2 === 0 ? '#f5f5f5' : '#212121';
      ctx2d.fillRect(x - halfW + i * cw, y - h - 14 * sc + r * 7 * sc, cw, 7 * sc);
    }
  }
  ctx2d.fillStyle = '#101418';
  ctx2d.fillRect(x - halfW, y - h + 2 * sc, halfW * 2, 12 * sc);
  ctx2d.fillStyle = '#40c4ff';
  ctx2d.font = 'italic bold ' + Math.max(7, 11 * sc) + 'px sans-serif';
  ctx2d.textAlign = 'center';
  ctx2d.fillText('START / FINISH', x, y - h + 11 * sc);
}

function drawDashGauge(gx, gy, gr, value, maxValue, tickCount, majorEvery, caption, unit, accent, displayText) {
  const start = Math.PI * 0.75;
  const sweep = Math.PI * 1.5;
  const angle = v => start + clamp(v / maxValue, 0, 1) * sweep;

  const bezel = ctx2d.createLinearGradient(gx - gr, gy - gr, gx + gr, gy + gr);
  bezel.addColorStop(0, '#596772');
  bezel.addColorStop(0.45, '#11181e');
  bezel.addColorStop(1, '#35424d');
  ctx2d.fillStyle = bezel;
  ctx2d.beginPath();
  ctx2d.arc(gx, gy, gr, 0, TAU);
  ctx2d.fill();

  const face = ctx2d.createRadialGradient(gx - gr * 0.25, gy - gr * 0.3, gr * 0.05, gx, gy, gr);
  face.addColorStop(0, '#26323b');
  face.addColorStop(1, '#080d11');
  ctx2d.fillStyle = face;
  ctx2d.beginPath();
  ctx2d.arc(gx, gy, gr * 0.88, 0, TAU);
  ctx2d.fill();
  ctx2d.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx2d.lineWidth = 1;
  ctx2d.beginPath();
  ctx2d.arc(gx, gy, gr * 0.9, 0, TAU);
  ctx2d.stroke();

  ctx2d.strokeStyle = accent;
  ctx2d.lineWidth = gr * 0.035;
  ctx2d.lineCap = 'round';
  ctx2d.beginPath();
  ctx2d.arc(gx, gy, gr * 0.91, start, angle(value));
  ctx2d.stroke();
  ctx2d.lineCap = 'butt';

  ctx2d.textAlign = 'center';
  ctx2d.textBaseline = 'middle';
  for (let i = 0; i <= tickCount; i++) {
    const v = maxValue * i / tickCount;
    const a = angle(v);
    const major = i % majorEvery === 0;
    const inner = gr * (major ? 0.68 : 0.76);
    ctx2d.strokeStyle = major ? '#d7dee3' : '#78858f';
    ctx2d.lineWidth = major ? 2 : 1;
    ctx2d.beginPath();
    ctx2d.moveTo(gx + Math.cos(a) * inner, gy + Math.sin(a) * inner);
    ctx2d.lineTo(gx + Math.cos(a) * gr * 0.84, gy + Math.sin(a) * gr * 0.84);
    ctx2d.stroke();
    if (major) {
      ctx2d.fillStyle = '#aeb9c2';
      ctx2d.font = Math.max(8, gr * 0.13) + 'px sans-serif';
      const label = maxValue > 20 ? String(Math.round(v)) : v.toFixed(0);
      ctx2d.fillText(label, gx + Math.cos(a) * gr * 0.53, gy + Math.sin(a) * gr * 0.53);
    }
  }

  const na = angle(value);
  ctx2d.strokeStyle = accent;
  ctx2d.lineWidth = Math.max(2, gr * 0.025);
  ctx2d.lineCap = 'round';
  ctx2d.beginPath();
  ctx2d.moveTo(gx - Math.cos(na) * gr * 0.12, gy - Math.sin(na) * gr * 0.12);
  ctx2d.lineTo(gx + Math.cos(na) * gr * 0.78, gy + Math.sin(na) * gr * 0.78);
  ctx2d.stroke();
  ctx2d.lineCap = 'butt';
  ctx2d.fillStyle = '#d7dee3';
  ctx2d.beginPath();
  ctx2d.arc(gx, gy, gr * 0.045, 0, TAU);
  ctx2d.fill();

  ctx2d.fillStyle = accent;
  ctx2d.font = 'bold ' + gr * 0.18 + 'px sans-serif';
  ctx2d.fillText(caption, gx, gy - gr * 0.36);
  ctx2d.fillStyle = '#e8eef2';
  ctx2d.font = 'bold ' + gr * 0.3 + 'px sans-serif';
  ctx2d.fillText(displayText, gx, gy + gr * 0.36);
  ctx2d.fillStyle = '#90a4ae';
  ctx2d.font = gr * 0.12 + 'px sans-serif';
  ctx2d.fillText(unit, gx, gy + gr * 0.56);
}

function drawSteeringWheel(p, wheelX, wheelY, wheelR) {
  const H = canvas.height;
  ctx2d.save();
  ctx2d.translate(wheelX, wheelY);
  ctx2d.rotate(p.steerVisual * 0.55);
  ctx2d.lineCap = 'round';

  ctx2d.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx2d.lineWidth = H * 0.026;
  ctx2d.beginPath();
  ctx2d.arc(0, 0, wheelR + H * 0.004, 0, TAU);
  ctx2d.stroke();

  const rim = ctx2d.createLinearGradient(-wheelR, -wheelR, wheelR, wheelR);
  rim.addColorStop(0, '#4b545c');
  rim.addColorStop(0.25, '#151a1f');
  rim.addColorStop(0.6, '#2d353c');
  rim.addColorStop(1, '#0c1014');
  ctx2d.strokeStyle = rim;
  ctx2d.lineWidth = H * 0.022;
  ctx2d.beginPath();
  ctx2d.arc(0, 0, wheelR, 0, TAU);
  ctx2d.stroke();

  ctx2d.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx2d.lineWidth = Math.max(1, H * 0.002);
  ctx2d.beginPath();
  ctx2d.arc(0, 0, wheelR - H * 0.009, Math.PI * 1.05, Math.PI * 1.85);
  ctx2d.stroke();
  ctx2d.strokeStyle = '#0b0f13';
  ctx2d.lineWidth = H * 0.024;
  ctx2d.beginPath();
  ctx2d.arc(0, 0, wheelR, Math.PI * 0.15, Math.PI * 0.85);
  ctx2d.stroke();

  const spoke = ctx2d.createLinearGradient(-wheelR, -wheelR, wheelR, wheelR);
  spoke.addColorStop(0, '#46515a');
  spoke.addColorStop(0.5, '#171e24');
  spoke.addColorStop(1, '#303a42');
  ctx2d.strokeStyle = spoke;
  ctx2d.lineWidth = wheelR * 0.14;
  for (const a of [Math.PI / 2, Math.PI * 1.2, Math.PI * 1.8]) {
    ctx2d.beginPath();
    ctx2d.moveTo(Math.cos(a) * wheelR * 0.2, Math.sin(a) * wheelR * 0.2);
    ctx2d.lineTo(Math.cos(a) * wheelR * 0.88, Math.sin(a) * wheelR * 0.88);
    ctx2d.stroke();
  }

  const hub = ctx2d.createRadialGradient(-wheelR * 0.08, -wheelR * 0.1, wheelR * 0.02, 0, 0, wheelR * 0.34);
  hub.addColorStop(0, '#4a565f');
  hub.addColorStop(1, '#11171c');
  ctx2d.fillStyle = hub;
  ctx2d.beginPath();
  ctx2d.arc(0, 0, wheelR * 0.34, 0, TAU);
  ctx2d.fill();
  ctx2d.strokeStyle = '#59636c';
  ctx2d.lineWidth = 2;
  ctx2d.stroke();
  ctx2d.fillStyle = '#0b1116';
  ctx2d.beginPath();
  ctx2d.arc(0, 0, wheelR * 0.27, 0, TAU);
  ctx2d.fill();

  ctx2d.fillStyle = '#40c4ff';
  ctx2d.font = 'italic bold ' + wheelR * 0.28 + 'px sans-serif';
  ctx2d.textAlign = 'center';
  ctx2d.textBaseline = 'middle';
  ctx2d.fillText('AR', 0, -wheelR * 0.03);
  ctx2d.fillStyle = '#d7dee3';
  ctx2d.font = 'bold ' + wheelR * 0.07 + 'px sans-serif';
  ctx2d.fillText('ASYNC RUSH', 0, wheelR * 0.17);

  for (const [a, color] of [[Math.PI * 1.2, '#ff5252'], [Math.PI * 1.8, '#69f0ae']]) {
    ctx2d.fillStyle = color;
    ctx2d.beginPath();
    ctx2d.arc(Math.cos(a) * wheelR * 0.62, Math.sin(a) * wheelR * 0.62, wheelR * 0.045, 0, TAU);
    ctx2d.fill();
  }
  ctx2d.restore();
}

function drawCockpit(p) {
  const W = canvas.width, H = canvas.height;
  const dashH = H * 0.24;

  const dash = ctx2d.createLinearGradient(0, H - dashH * 1.3, 0, H);
  dash.addColorStop(0, '#2b343c');
  dash.addColorStop(0.55, '#151c22');
  dash.addColorStop(1, '#090d11');
  ctx2d.fillStyle = dash;
  ctx2d.beginPath();
  ctx2d.moveTo(0, H);
  ctx2d.lineTo(0, H - dashH * 0.7);
  ctx2d.quadraticCurveTo(W / 2, H - dashH * 1.3, W, H - dashH * 0.7);
  ctx2d.lineTo(W, H);
  ctx2d.closePath();
  ctx2d.fill();
  ctx2d.strokeStyle = '#46545f';
  ctx2d.lineWidth = 2;
  ctx2d.stroke();

  ctx2d.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx2d.lineWidth = 1;
  ctx2d.beginPath();
  ctx2d.moveTo(0, H - dashH * 0.52);
  ctx2d.quadraticCurveTo(W / 2, H - dashH * 1.08, W, H - dashH * 0.52);
  ctx2d.stroke();

  const { gear, rpm01 } = rpmOf(p);
  const lights = 6;
  const litCount = Math.round(rpm01 * lights);
  const lightY = H - dashH * 1.16;
  ctx2d.fillStyle = 'rgba(5,8,10,0.78)';
  ctx2d.beginPath();
  ctx2d.roundRect(W / 2 - 120, lightY - 14, 240, 28, 14);
  ctx2d.fill();
  for (let i = 0; i < lights; i++) {
    const lx = W / 2 + (i - (lights - 1) / 2) * 34;
    let color = '#263238';
    if (i < litCount) color = i < 3 ? '#69f0ae' : i < 5 ? '#ffd54f' : '#ff5252';
    ctx2d.fillStyle = color;
    ctx2d.beginPath();
    ctx2d.arc(lx, lightY, 7, 0, TAU);
    ctx2d.fill();
    if (i < litCount) {
      ctx2d.shadowColor = color;
      ctx2d.shadowBlur = 14;
      ctx2d.fill();
      ctx2d.shadowBlur = 0;
    }
  }

  const screenW = Math.min(W * 0.28, 380), screenH = dashH * 0.32;
  const screenX = W / 2 - screenW / 2, screenY = H - dashH * 0.82;
  ctx2d.fillStyle = '#071015';
  ctx2d.beginPath();
  ctx2d.roundRect(screenX, screenY, screenW, screenH, 8);
  ctx2d.fill();
  ctx2d.strokeStyle = '#35424e';
  ctx2d.lineWidth = 2;
  ctx2d.stroke();
  ctx2d.textAlign = 'center';
  ctx2d.textBaseline = 'middle';
  ctx2d.fillStyle = '#40c4ff';
  ctx2d.font = 'italic bold ' + screenH * 0.28 + 'px sans-serif';
  ctx2d.fillText('ASYNC RUSH', W / 2, screenY + screenH * 0.36);
  ctx2d.fillStyle = '#9fb3c0';
  ctx2d.font = screenH * 0.18 + 'px sans-serif';
  ctx2d.fillText(p.def.name.toUpperCase(), W / 2, screenY + screenH * 0.7);

  const gr = H * 0.118;
  const kmh = Math.round(Math.abs(p.forwardSpeed) * 0.75);
  drawDashGauge(W * 0.18, H * 0.885, gr, rpm01 * 8, 8, 16, 2, 'TACH', 'RPM', '#40c4ff', (rpm01 * 8).toFixed(1));
  drawDashGauge(W * 0.82, H * 0.885, gr, kmh, 340, 17, 5, p.forwardSpeed < -1 ? 'GEAR R' : 'GEAR ' + gear, 'km/h', '#ff5252', String(kmh));
  drawSteeringWheel(p, W / 2, H + dashH * 0.12, H * 0.155);
  ctx2d.textBaseline = 'alphabetic';
}

function renderMinimap() {
  miniCtx.clearRect(0, 0, mini.width, mini.height);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const sm of track.samples) {
    minX = Math.min(minX, sm.x); maxX = Math.max(maxX, sm.x);
    minY = Math.min(minY, sm.y); maxY = Math.max(maxY, sm.y);
  }
  const pad = 14;
  const scale = Math.min((mini.width - pad * 2) / (maxX - minX), (mini.height - pad * 2) / (maxY - minY));
  const ox = pad + ((mini.width - pad * 2) - (maxX - minX) * scale) / 2;
  const oy = pad + ((mini.height - pad * 2) - (maxY - minY) * scale) / 2;
  const tx = x => ox + (x - minX) * scale;
  const ty = y => oy + (y - minY) * scale;
  miniCtx.strokeStyle = '#546e7a';
  miniCtx.lineWidth = 5;
  miniCtx.lineJoin = 'round';
  miniCtx.beginPath();
  track.samples.forEach((sm, i) => {
    if (i === 0) miniCtx.moveTo(tx(sm.x), ty(sm.y));
    else miniCtx.lineTo(tx(sm.x), ty(sm.y));
  });
  miniCtx.closePath();
  miniCtx.stroke();
  for (const car of Race.cars) {
    miniCtx.fillStyle = car.isPlayer ? '#ffffff' : '#ff7043';
    miniCtx.beginPath();
    miniCtx.arc(tx(car.x), ty(car.y), car.isPlayer ? 4.5 : 3.5, 0, TAU);
    miniCtx.fill();
  }
}

const showcase = { s: 300 };
let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min((now - lastFrame) / 1000, 0.05);
  lastFrame = now;
  if (Race.state !== 'paused') updateRace(dt);
  const inRace = Race.player && ['racing', 'countdown', 'paused', 'finished'].includes(Race.state);
  let cam;
  if (inRace) {
    cam = Race.player;
  } else {
    showcase.s = track.wrapS(showcase.s + dt * 170);
    const p = track.pointAtDistance(showcase.s);
    cam = { x: p.x, y: p.y, angle: Math.atan2(p.ty, p.tx) };
  }
  drawRoadScene(cam);
  if (inRace) drawCockpit(Race.player);
  if (Race.cars.length) renderMinimap();
  requestAnimationFrame(frame);
}

$('btn-mute').textContent = Save.data.muted ? '🔇' : '🔊';
audio.setMuted(Save.data.muted);
goMenu();
requestAnimationFrame(frame);
