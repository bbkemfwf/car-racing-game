const fs = require('fs');
const src = fs.readFileSync(require('path').join(__dirname, '..', 'game.js'), 'utf8');
const pure = src.split('// ===== UI =====')[0];

const tests = `
let failures = 0;
function check(name, cond) {
  console.log((cond ? 'PASS' : 'FAIL') + ' ' + name);
  if (!cond) failures++;
}

const track = new Track();
check('track has enough samples', track.samples.length > 500);
check('track length reasonable', track.length > 3000 && track.length < 12000);
const p0 = track.pointAtDistance(0);
const s0 = track.samples[0];
check('pointAtDistance(0) matches sample 0', Math.hypot(p0.x - s0.x, p0.y - s0.y) < 0.01);
const pWrap = track.pointAtDistance(track.length + 100);
const p100 = track.pointAtDistance(100);
check('pointAtDistance wraps', Math.hypot(pWrap.x - p100.x, pWrap.y - p100.y) < 0.01);

for (const idx of [0, 100, 500, track.samples.length - 1]) {
  const sm = track.samples[idx];
  const found = track.nearest(sm.x + 3, sm.y - 2, null);
  check('nearest full scan idx ' + idx, Math.abs(found - idx) <= 1);
  const foundHint = track.nearest(sm.x + 3, sm.y - 2, idx);
  check('nearest hint idx ' + idx, Math.abs(foundHint - idx) <= 1);
}

let maxC = 0;
for (let s = 0; s < track.length; s += 50) maxC = Math.max(maxC, track.maxCurvatureAhead(s, 200));
check('track has corners (curvature > 0.002)', maxC > 0.002);
let straightSamples = 0;
for (const sm of track.samples) if (Math.abs(sm.curv) < 0.0001) straightSamples++;
check('track has long straight sections', straightSamples > track.samples.length * 0.5);

let minD = Infinity;
const n = track.samples.length;
for (let i = 0; i < n; i++) {
  for (let j = i + 1; j < n; j++) {
    const ds = Math.min(j - i, n - (j - i)) * track.ds;
    if (ds < 500) continue;
    const d = Math.hypot(track.samples[i].x - track.samples[j].x, track.samples[i].y - track.samples[j].y);
    if (d < minD) minD = d;
  }
}
check('track sections never overlap (min dist > width)', minD > track.width);

const def = carDef('hatch');
const start = track.pointAtDistance(100);
const car = new Car(def, track, start.x, start.y, Math.atan2(start.ty, start.tx), true);
for (let i = 0; i < 60; i++) car.step(1 / 60, { throttle: 1, brake: 0, steer: 0 });
check('car accelerates (1s)', car.forwardSpeed > 50);
for (let i = 0; i < 60; i++) car.step(1 / 60, { throttle: 1, brake: 0, steer: 0 });
check('car accelerates (2s)', car.forwardSpeed > 90);

for (let i = 0; i < 3000; i++) car.step(1 / 60, { throttle: 1, brake: 0, steer: 0 });
check('top speed bounded by maxSpeed', car.forwardSpeed <= def.maxSpeed + 1);

const before = car.forwardSpeed;
for (let i = 0; i < 60; i++) car.step(1 / 60, { throttle: 0, brake: 1, steer: 0 });
check('braking slows car', car.forwardSpeed < before);

const centerNearest = track.nearest(900, 700, null);
const centerSm = track.samples[centerNearest];
check('track center is far from road', Math.hypot(centerSm.x - 900, centerSm.y - 700) > track.width);
const car2 = new Car(def, track, 900, 700, 0, true);
for (let i = 0; i < 60; i++) car2.step(1 / 60, { throttle: 1, brake: 0, steer: 0 });
check('offroad detected', car2.offroad === true);
check('offroad speed capped', car2.forwardSpeed <= def.maxSpeed * 0.42 + 1);

const car3 = new Car(def, track, start.x, start.y, 0, true);
car3.trackS = track.length - 20;
car3.updateLap(track.length - 20, 10);
check('lap increments crossing line forward', car3.lap === 1);
car3.updateLap(10, track.length - 10);
check('lap decrements crossing line backward', car3.lap === 0);

let laps = 0;
car3.onLap = () => laps++;
car3.updateLap(track.length - 20, 10);
check('onLap callback fires', laps === 1 && car3.lap === 1);

const aiCar = new Car(carDef('coupe'), track, start.x, start.y, Math.atan2(start.ty, start.tx), false);
aiCar.ai = { skill: 0.93, pace: 0.93, phase: 0 };
let aiLapTimes = [];
aiCar.onLap = () => {};
for (let i = 0; i < 120; i++) {
  const ctrl = aiControls(aiCar, i / 60, null);
  aiCar.step(1 / 60, ctrl);
}
check('AI car drives forward', aiCar.forwardSpeed > 50);
check('AI stays near track', !aiCar.offroad);
check('AI makes progress', aiCar.trackS > 100);

let aiOffroadFrames = 0, aiMinSpeed = Infinity;
for (let i = 0; i < 5400 && aiCar.lap < 1; i++) {
  const ctrl = aiControls(aiCar, i / 60, null);
  aiCar.step(1 / 60, ctrl);
  if (aiCar.offroad) aiOffroadFrames++;
  if (i > 300) aiMinSpeed = Math.min(aiMinSpeed, aiCar.speed);
}
check('AI completes a full lap', aiCar.lap >= 1);
check('AI rarely leaves track during lap', aiOffroadFrames < 60);
check('AI never gets stuck', aiMinSpeed > 25);
console.log('  AI lap time ~' + (aiCar.lapTimes.length ? 'recorded' : 'n/a') + ', offroad frames: ' + aiOffroadFrames);

const a = new Car(def, track, 0, 0, 0, true);
const b = new Car(def, track, 20, 0, 0, false);
a.vx = 100; b.vx = 0;
const impact = collideCars(a, b);
check('collision separates cars', Math.hypot(a.x - b.x, a.y - b.y) >= 33.9);
check('collision reports impact', impact > 50);

const fast = new Car(carDef('hyper'), track, 0, 0, 0, true);
fast.vx = 400;
const rpm = rpmOf(fast);
check('rpm gear high at speed', rpm.gear >= 4 && rpm.rpm01 > 0.2 && rpm.rpm01 <= 1);

check('fmtTime formats', fmtTime(83.456) === '1:23.45');
check('fmtTime null', fmtTime(null) === '--:--.--');

const store = {};
global.localStorage = {
  getItem: k => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = v; },
};
Save.data.stars = 7;
Save.data.unlocked.push('coupe');
Save.save();
Save.data.stars = 0;
Save.load();
check('save/load persists stars and unlocks', Save.data.stars === 7 && Save.data.unlocked.includes('coupe'));

for (const c of CARS) {
  if (Save.data.stars >= c.unlockStars && !Save.data.unlocked.includes(c.id)) Save.data.unlocked.push(c.id);
}
check('unlock at 7 stars grants coupe only', Save.data.unlocked.includes('coupe') && !Save.data.unlocked.includes('muscle'));

// projection math
const projAhead = projectPoint(0, 0, 0, 55, 640, 300, 1280, 100, 0);
check('projection: point ahead centers horizontally', projAhead && Math.abs(projAhead.sx - 640) < 0.01);
check('projection: point ahead below horizon', projAhead && projAhead.sy > 300);
check('projection: scale = focal/z', projAhead && Math.abs(projAhead.scale - 6.4) < 0.01);
const projRight = projectPoint(0, 0, 0, 55, 640, 300, 1280, 100, 50);
check('projection: point to the right appears right', projRight && projRight.sx > 640);
const projLeft = projectPoint(0, 0, 0, 55, 640, 300, 1280, 100, -50);
check('projection: point to the left appears left', projLeft && projLeft.sx < 640);
check('projection: point behind camera is null', projectPoint(0, 0, 0, 55, 640, 300, 1280, -50, 0) === null);
const projRotated = projectPoint(0, 0, Math.PI / 2, 55, 640, 300, 1280, 0, 100);
check('projection: rotated camera looks along +y', projRotated && Math.abs(projRotated.sx - 640) < 0.01);
const nearProj = projectPoint(0, 0, 0, 55, 640, 300, 1280, 55, 0);
check('projection: near point low on screen', nearProj && nearProj.sy > projAhead.sy);

// owner mode unlocks
Save.data.ownerMode = false;
Save.data.unlocked = ['hatch'];
check('owner mode off: coupe locked', isCarUnlocked(carDef('coupe')) === false);
Save.data.ownerMode = true;
check('owner mode on: every car unlocked', CARS.every(c => isCarUnlocked(c)));
Save.data.ownerMode = false;
check('owner mode off again: coupe locked', isCarUnlocked(carDef('coupe')) === false);

console.log(failures === 0 ? 'ALL TESTS PASSED' : failures + ' FAILURES');
process.exit(failures === 0 ? 0 : 1);
`;

fs.writeFileSync(require('path').join(require('os').tmpdir(), 'async-rush-combined.cjs'), pure + tests);
require(require('path').join(require('os').tmpdir(), 'async-rush-combined.cjs'));
