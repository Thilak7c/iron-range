// Node checks for the pure game logic in index.html (the block between @core-begin and @core-end).
// Run: node tests/core.test.cjs   (no dependencies)
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const a = src.indexOf('/* @core-begin'), b = src.indexOf('/* @core-end */');
if (a < 0 || b < 0) throw new Error('core markers not found');
const core = new Function(src.slice(a, b) + '\nreturn __core;')();

let fails = 0;
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail }); if (!ok) fails++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : '')); }
const only = process.argv[2];
const section = (n) => !only || only === n;

const t0 = Date.now();
const world = core.buildWorld();
const buildMs = Date.now() - t0;
const { CFG } = core;

if (section('terrain')) {
  check('terrain builds quickly', buildMs < 4000, buildMs + ' ms');
  // heightAt reproduces grid vertices exactly
  let maxErr = 0;
  for (let k = 0; k < 2000; k++) {
    const i = Math.floor(Math.random() * world.N), j = Math.floor(Math.random() * world.N);
    const x = -world.half + i * world.cell, z = -world.half + j * world.cell;
    maxErr = Math.max(maxErr, Math.abs(world.heightAt(x, z) - world.H[j * world.S + i]));
  }
  check('heightAt matches grid vertices', maxErr < 1e-3, maxErr.toFixed(6));
  let lo = Infinity, hi = -Infinity;
  for (const h of world.H) { lo = Math.min(lo, h); hi = Math.max(hi, h); }
  check('height range is plausible', hi - lo > 60 && hi - lo < 400, `${lo.toFixed(1)} .. ${hi.toFixed(1)} m`);
  // pad is level
  const p = world.pad; let padVar = 0;
  for (let dx = -p.half; dx <= p.half; dx += 2) for (let dz = -p.half; dz <= p.half; dz += 2) padVar = Math.max(padVar, Math.abs(world.heightAt(p.x + dx, p.z + dz) - (p.y - 0.05)));
  check('start pad is level (±0.1 m)', padVar < 0.1, padVar.toFixed(3) + ' m');
  // lake: water exists at centre, deep in the middle, rim dry somewhere around
  const dc = world.waterDepthAt(world.lake.x, world.lake.z);
  check('lake is deep at its centre', dc > 4, dc.toFixed(2) + ' m');
  let wetCells = 0, total = 0;
  for (let x = -world.half; x < world.half; x += 10) for (let z = -world.half; z < world.half; z += 10) { total++; if (world.waterDepthAt(x, z) > 0) wetCells++; }
  const lakeArea = wetCells * 100;
  check('one small lake (5–25 ha)', lakeArea > 5e4 && lakeArea < 2.5e5, (lakeArea / 1e4).toFixed(1) + ' ha');
  // target sites dry and spaced apart
  let wet = 0, minGap = Infinity;
  const ground = world.sites.filter(s => s.type !== 'drone');
  for (const s of ground) if (world.waterDepthAt(s.x, s.z) > -0.5) wet++;
  for (let i = 0; i < ground.length; i++) for (let j = i + 1; j < ground.length; j++) minGap = Math.min(minGap, Math.hypot(ground[i].x - ground[j].x, ground[i].z - ground[j].z));
  check('no target site in the lake', wet === 0, wet);
  check('target sites at least 15 m apart', minGap >= 15, minGap.toFixed(1) + ' m');
  // zone distances
  const zr = { close: [100, 200], mid: [300, 500], far: [600, 900], sky: [300, 500] };
  const bad = world.sites.filter(s => { const d = Math.hypot(s.x - world.pad.x, s.z - world.pad.z); return d < zr[s.zone][0] || d > zr[s.zone][1]; });
  check('every target lies inside its zone distance band', bad.length === 0, bad.map(s => s.id));
  check('distance posts every 100 m (9 posts)', world.posts.length === 9, world.posts.map(p => p.metres).join(','));
  // world edge
  const s = { x: 1000, z: 0, vx: 5, vz: 0 };
  const at = core.applyWorldEdge(s);
  check('world edge eases the tank back and stops outward motion', at && s.x < 1000 && s.vx <= 0, s);
}

// ---------------------------------------------------------------------------
// Driving
// ---------------------------------------------------------------------------
function mockWorld({ ground = () => 0, water = () => -99, colliders = [] } = {}) {
  return { groundAt: ground, heightAt: ground, waterDepthAt: water, colliders: core.makeColliderGrid(colliders) };
}
function drive(w, s, inputFn, seconds, each) {
  const dt = 1 / 60;
  for (let t = 0; t < seconds; t += dt) { core.stepTank(s, inputFn(t, s), dt, w); if (each) each(s, t); }
  return s;
}
const contactError = (s, w) => {
  const T = CFG.TANK, P = [[T.CONTACT_X, T.CONTACT_Z], [-T.CONTACT_X, T.CONTACT_Z], [T.CONTACT_X, -T.CONTACT_Z], [-T.CONTACT_X, -T.CONTACT_Z]];
  const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
  let e = 0;
  for (const [a, b] of P) {
    const gx = s.x + fz * a + fx * b, gz = s.z - fx * a + fz * b;
    e = Math.max(e, Math.abs(w.groundAt(gx, gz) - core.tankPlaneY(s, a, b)));
  }
  return e;
};
if (section('drive')) {
  const flat = mockWorld();
  let s = core.createTankState(flat, 0, 0, 0), vmax = 0;
  drive(flat, s, () => ({ throttle: 1, steer: 0 }), 20, st => { vmax = Math.max(vmax, st.v); });
  check('top speed forward ≈ 45 km/h', Math.abs(vmax * 3.6 - 45) < 1.5, (vmax * 3.6).toFixed(1) + ' km/h');
  let t60 = null; s = core.createTankState(flat, 0, 0, 0);
  drive(flat, s, () => ({ throttle: 1, steer: 0 }), 10, (st, t) => { if (t60 === null && st.v * 3.6 >= 40) t60 = t; });
  check('smooth acceleration (0→40 km/h takes 3–8 s)', t60 > 3 && t60 < 8, t60 && t60.toFixed(2) + ' s');
  let stopT = null; drive(flat, s, () => ({ throttle: 0, steer: 0, brake: true }), 5, (st, t) => { if (stopT === null && Math.abs(st.v) < 0.01) stopT = t; });
  check('braking is smooth, not instant (1–3 s from 45 km/h)', stopT > 1 && stopT < 3, stopT && stopT.toFixed(2) + ' s');
  s = core.createTankState(flat, 0, 0, 0); let vmin = 0;
  drive(flat, s, () => ({ throttle: -1, steer: 0 }), 12, st => { vmin = Math.min(vmin, st.v); });
  check('top speed reverse ≈ 15 km/h', Math.abs(-vmin * 3.6 - 15) < 1, (-vmin * 3.6).toFixed(1) + ' km/h');
  s = core.createTankState(flat, 0, 0, 0);
  drive(flat, s, () => ({ throttle: 0, steer: 1 }), 2);
  check('pivots on the spot when stationary (tracks turn opposite ways)', Math.hypot(s.x, s.z) < 0.05 && s.leftSpeed < 0 && s.rightSpeed > 0 && s.yaw > 0.5, { yawDeg: (s.yaw * 57.3).toFixed(1), L: s.leftSpeed.toFixed(2), R: s.rightSpeed.toFixed(2) });
  s = core.createTankState(flat, 0, 0, 0); let skid = 0;
  drive(flat, s, (t) => ({ throttle: 1, steer: t > 6 ? 1 : 0 }), 9, st => { const fx = Math.sin(st.yaw), fz = Math.cos(st.yaw); const sp = Math.hypot(st.vx, st.vz); if (sp > 1) skid = Math.max(skid, Math.acos(Math.min(1, (st.vx * fx + st.vz * fz) / sp)) / core.DEG); });
  check('light skid in fast turns (2–15° slip)', skid > 2 && skid < 15, skid.toFixed(1) + '°');
  // boost
  s = core.createTankState(flat, 0, 0, 0); let vb = 0, minBoost = 1;
  drive(flat, s, () => ({ throttle: 1, steer: 0, boost: true }), 12, st => { vb = Math.max(vb, st.v); minBoost = Math.min(minBoost, st.boost); });
  check('boost is faster and drains the bar', vb * 3.6 > 50 && minBoost < 0.1, { kmh: (vb * 3.6).toFixed(1), minBoost: minBoost.toFixed(2) });

  // Slopes: 25° ramp climbable, 40° wall not
  for (const [deg, climb] of [[25, true], [40, false]]) {
    const tn = Math.tan(deg * core.DEG), w = mockWorld({ ground: (x, z) => Math.max(0, (z - 25) * tn) });
    s = core.createTankState(w, 0, 0, 0);
    drive(w, s, () => ({ throttle: 1, steer: 0 }), 25);
    const ok = climb ? s.z > 45 : s.z < 32;
    check(`${deg}° slope is ${climb ? 'climbable' : 'blocked (max ~30°)'}`, ok, { z: s.z.toFixed(1), y: s.y.toFixed(1), blocked: s.blocked });
  }
  // Deep water
  {
    const w = mockWorld({ water: (x, z) => (z - 20) * 0.15 });
    s = core.createTankState(w, 0, 0, 0); let minV = 99;
    drive(w, s, () => ({ throttle: 1, steer: 0 }), 20, st => { if (st.inWater > 0) minV = Math.min(minV, st.v); });
    const depth = (s.z - 20) * 0.15;
    check('cannot drive into deep water (stops before 1.1 m depth + hull)', depth < 1.1 + 0.15 * 3.6 && s.blocked === 'water', { depthAtCentre: depth.toFixed(2), blocked: s.blocked });
  }
  // Rocks: never penetrate, never get stuck
  {
    const rock = { x: 0.6, z: 20, r: 1.6 }, w = mockWorld({ colliders: [rock] });
    s = core.createTankState(w, 0, 0, 0); let worst = 0;
    const T = CFG.TANK;
    const pen = st => { const fx = Math.sin(st.yaw), fz = Math.cos(st.yaw), dx = rock.x - st.x, dz = rock.z - st.z;
      const lz = dx * fx + dz * fz, lx = dx * fz - dz * fx; const d = Math.hypot(lx - core.clamp(lx, -T.HALF_WID, T.HALF_WID), lz - core.clamp(lz, -T.HALF_LEN, T.HALF_LEN)); return rock.r - d; };
    drive(w, s, () => ({ throttle: 1, steer: 0 }), 8, st => { worst = Math.max(worst, pen(st)); });
    const stopped = Math.abs(s.v) < 1.5 || s.z > rock.z;
    check('rock in the way: tank stops or slides off, no penetration', worst < 0.05 && stopped, { penetration: worst.toFixed(3), z: s.z.toFixed(1), x: s.x.toFixed(2) });
    // escape like a player would: back up, then steer round it towards a point beyond the rock
    const wps = [[5.5, 22], [5.5, 30], [0, 45]]; let wi = 0;
    const steerTo = st => { const [wx, wz] = wps[wi]; if (Math.hypot(wx - st.x, wz - st.z) < 3 && wi < wps.length - 1) wi++;
      const want = Math.atan2(wps[wi][0] - st.x, wps[wi][1] - st.z); return core.clamp(core.wrapAngle(want - st.yaw) * 2, -1, 1); };
    drive(w, s, (t, st) => t < 2.2 ? { throttle: -1, steer: 0 } : { throttle: 1, steer: steerTo(st) }, 14, st => { worst = Math.max(worst, pen(st)); });
    check('never stuck on a rock (back up, steer round, carry on)', s.z > rock.z + 6 && worst < 0.05, { z: s.z.toFixed(1), penetration: worst.toFixed(3) });
    // glancing hit at speed: front corner clips the rock and slides along it
    s = core.createTankState(w, -2.7, -10, 0); drive(w, s, () => ({ throttle: 1, steer: 0 }), 8, st => { worst = Math.max(worst, pen(st)); });
    check('glancing hit slides along the rock', s.z > rock.z + 5 && worst < 0.05, { z: s.z.toFixed(1), x: s.x.toFixed(2) });
  }
  // Ground contact on the real terrain: plain, tracks, hills
  {
    const routes = [
      { x: world.pad.x, z: world.pad.z, yaw: Math.PI, inp: t => ({ throttle: 1, steer: Math.sin(t * 0.4) * 0.6 }) },
      { x: 520, z: 120, yaw: 0.6, inp: t => ({ throttle: t % 20 < 15 ? 1 : -1, steer: Math.sin(t * 0.3) }) },
      { x: -380, z: -300, yaw: 2.2, inp: t => ({ throttle: 1, steer: Math.sin(t * 0.25) * 0.8, boost: t % 10 < 3 }) },
      { x: 150, z: -560, yaw: 3.6, inp: t => ({ throttle: 1, steer: Math.cos(t * 0.35) }) },
    ];
    let worstC = 0, samples = 0, over = 0, centreWorst = 0;
    for (const r of routes) {
      s = core.createTankState(world, r.x, r.z, r.yaw);
      drive(world, s, r.inp, 60, st => {
        const e = contactError(st, world); worstC = Math.max(worstC, e); samples++; if (e > 0.2) over++;
        centreWorst = Math.max(centreWorst, Math.abs(world.groundAt(st.x, st.z) - st.y));
      });
    }
    check('tank never sinks/floats > 0.2 m at its track contacts (4 min of driving)', worstC <= 0.2, { worst: worstC.toFixed(3) + ' m', framesOver: over, samples });
    check('hull centre stays within 0.2 m of the ground under it', centreWorst <= 0.2, centreWorst.toFixed(3) + ' m');
  }
}

// ---------------------------------------------------------------------------
// Turret + gun
// ---------------------------------------------------------------------------
if (section('turret')) {
  const t = core.createTurretState(); let secs = 0;
  while (Math.abs(core.wrapAngle(Math.PI * 0.999 - t.yaw)) > 0.001 && secs < 20) { core.stepTurret(t, Math.PI * 0.999, 0, 1 / 60); secs += 1 / 60; }
  check('turret traverse ≈ 30°/s (180° in ~6 s)', Math.abs(secs - 6) < 0.15, secs.toFixed(2) + ' s');
  const g = core.createTurretState();
  for (let k = 0; k < 600; k++) core.stepTurret(g, 0, 45 * core.DEG, 1 / 60);
  const g2 = core.createTurretState();
  for (let k = 0; k < 600; k++) core.stepTurret(g2, 0, -45 * core.DEG, 1 / 60);
  check('gun elevation clamps to −8°…+20°', Math.abs(g.pitch / core.DEG - 20) < 1e-6 && Math.abs(g2.pitch / core.DEG + 8) < 1e-6, [g2.pitch / core.DEG, g.pitch / core.DEG]);
  const g3 = core.createTurretState(); core.stepTurret(g3, 0, 20 * core.DEG, 1);
  check('gun elevation is rate-limited (10°/s)', Math.abs(g3.pitch / core.DEG - 10) < 1e-6, (g3.pitch / core.DEG).toFixed(2) + '° after 1 s');
}

// ---------------------------------------------------------------------------
// Ballistics: simulated landing distance vs the closed-form answer (flat ground)
// ---------------------------------------------------------------------------
const ballisticsTable = [];
if (section('ballistics')) {
  const v = CFG.SHELL.SPEED, g = CFG.GRAVITY, h0 = 2.4;
  for (const deg of [0.5, 1, 2, 5, 10]) {
    const th = deg * core.DEG, vy = v * Math.sin(th), vx = v * Math.cos(th);
    const tFlight = (vy + Math.sqrt(vy * vy + 2 * g * h0)) / g, expected = vx * tFlight;
    const r = core.simulateShell(0, h0, 0, 0, Math.sin(th), Math.cos(th), () => 0, null, 60);
    // the in-game stepper (240 Hz sub-steps) too
    const sh = core.createShell(0, h0, 0, 0, Math.sin(th), Math.cos(th)); let px = 0, py = h0, pz = 0;
    while (sh.y > 0) { px = sh.x; py = sh.y; pz = sh.z; core.stepShell(sh, CFG.SHELL.STEP); }
    const f = py / (py - sh.y), game = Math.hypot(px + (sh.x - px) * f, pz + (sh.z - pz) * f);
    const sim = Math.hypot(r.x, r.z);
    ballisticsTable.push({ elevation: deg + '°', expected_m: +expected.toFixed(1), simulated_m: +sim.toFixed(1), inGame_m: +game.toFixed(1), error_pct: +(Math.abs(game - expected) / expected * 100).toFixed(3), flight_s: +tFlight.toFixed(2) });
  }
  console.table(ballisticsTable);
  const five = ballisticsTable.find(r => r.elevation === '5°');
  check('shell fired at +5° lands at the expected distance (±2%)', five.error_pct < 2, five);
  check('every tested elevation within ±2%', ballisticsTable.every(r => r.error_pct < 2));
  const e800 = core.elevationForRange(800, 0), e200 = core.elevationForRange(200, 0);
  check('far targets need a higher aim (800 m vs 200 m)', e800 > e200 * 3, { at200: (e200 / core.DEG).toFixed(3) + '°', at800: (e800 / core.DEG).toFixed(3) + '°' });
  const wind = { x: CFG.SHELL.WIND_HARD, z: 0 }, still = core.simulateShell(0, h0, 0, 0, Math.sin(e800), Math.cos(e800), () => 0), drift = core.simulateShell(0, h0, 0, 0, Math.sin(e800), Math.cos(e800), () => 0, wind);
  check('Hard wind drifts the shell a little (0.3–3 m at 800 m)', Math.abs(drift.x - still.x) > 0.3 && Math.abs(drift.x - still.x) < 3, (drift.x - still.x).toFixed(2) + ' m');
}

// ---------------------------------------------------------------------------
// Targets: none inside terrain or rocks, drones fly 30–80 m up, ring scoring
// ---------------------------------------------------------------------------
if (section('targets')) {
  const TT = CFG.TARGETS, sites = world.sites;
  const counts = {}; sites.forEach(s => counts[s.type] = (counts[s.type] || 0) + 1);
  check('all 6 target types are placed', ['bigBoard', 'smallBoard', 'popup', 'barrels', 'moving', 'drone'].every(t => counts[t] > 0), counts);
  let buried = [], inRock = [];
  const rocks = world.colliders.list.filter(c => c.kind === 'rock' || c.kind === 'tree');
  for (const s of sites) {
    if (s.type === 'drone') continue;
    // the board/stand footprint must sit on the ground (no part below the terrain)
    const foot = s.type === 'bigBoard' ? 2.2 : s.type === 'moving' ? 2 : 1.5;
    const bottom = s.type === 'bigBoard' ? TT.bigBoard.centreY - TT.bigBoard.radius : s.type === 'smallBoard' ? TT.smallBoard.centreY - TT.smallBoard.radius : 0.4;
    const rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw);
    for (const k of [-foot, 0, foot]) { const h = world.heightAt(s.x + rx * k, s.z + rz * k); if (h > s.groundY + bottom - 0.1) buried.push(s.id + ':' + s.type); }
    for (const c of rocks) if (Math.hypot(c.x - s.x, c.z - s.z) < c.r + foot + 2) inRock.push(s.id + ':' + s.type);
    if (s.type === 'moving') {
      const px = Math.cos(s.bearing * core.DEG), pz = Math.sin(s.bearing * core.DEG);
      for (let k = -s.railLen / 2; k <= s.railLen / 2; k += 2) { const h = world.heightAt(s.x + px * k, s.z + pz * k); if (Math.abs(h - s.groundY) > 0.6) buried.push(s.id + ':rail@' + k); }
      for (const c of rocks) if (core.segDist(c.x, c.z, s.x - px * s.railLen / 2, s.z - pz * s.railLen / 2, s.x + px * s.railLen / 2, s.z + pz * s.railLen / 2) < c.r + 3) inRock.push(s.id + ':rail');
    }
  }
  check('no target spawns inside the terrain', buried.length === 0, buried.slice(0, 5));
  check('no target spawns inside rocks or trees', inRock.length === 0, [...new Set(inRock)].slice(0, 5));
  let lo = Infinity, hi = -Infinity, clear = Infinity;
  for (const s of sites.filter(s => s.type === 'drone')) for (let t = 0; t < 120; t += 0.25) {
    const p = core.dronePosition(s, t, TT.DRONE_SPEED); const g = world.heightAt(p.x, p.z);
    lo = Math.min(lo, p.y - g); hi = Math.max(hi, p.y - g); clear = Math.min(clear, p.y - g);
  }
  check('drones fly loops 30–80 m above the ground', lo >= 28 && hi <= 82, { min: lo.toFixed(1), max: hi.toFixed(1) });
  const rs = (type, r, d) => { const x = core.boardRingScore(type, r, d); return x ? x.points : 0; };
  check('big board rings score 50 / 25 / 10', rs('bigBoard', 0.3) === 50 && rs('bigBoard', 1.0) === 25 && rs('bigBoard', 1.9) === 10 && rs('bigBoard', 2.1) === 0);
  check('small board rings score 100 / 50 / 20', rs('smallBoard', 0.2) === 100 && rs('smallBoard', 0.6) === 50 && rs('smallBoard', 1.1) === 20);
  check('Hard shrinks the inner rings', rs('bigBoard', 0.55, 'hard') === 25 && rs('bigBoard', 0.55, 'normal') === 50);
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------
if (section('scoring')) {
  const sc = core.createScore();
  let r = core.scoreShot(sc, { hit: true, base: 50, type: 'bigBoard', label: 'Centre!', dist: 800, shotIndex: 1 });
  check('distance bonus: 800 m earns ×2.6', Math.abs(r.distMult - 2.6) < 1e-9, r.distMult);
  check('first shot hit: 50 × 2.6 + 50 first-shot bonus = 180', r.points === 180, r.points);
  r = core.scoreShot(sc, { hit: true, base: 100, type: 'smallBoard', label: 'Centre!', dist: 500, shotIndex: 2 });
  check('2nd hit in a row: ×1.2 streak (100 × 2 × 1.2 = 240)', r.points === 240 && r.streakMult === 1.2, r);
  r = core.scoreShot(sc, { hit: true, base: 75, type: 'popup', label: 'Pop-up', dist: 0, shotIndex: 3 });
  check('3rd hit in a row: ×1.5', r.streakMult === 1.5 && r.points === 113, r);
  r = core.scoreShot(sc, { hit: true, base: 40, type: 'barrels', label: 'Barrels', dist: 0, shotIndex: 4 });
  const r5 = core.scoreShot(sc, { hit: true, base: 40, type: 'barrels', label: 'Barrels', dist: 0, shotIndex: 5 });
  check('4th+ hit: ×2 (capped)', r.streakMult === 2 && r5.streakMult === 2, [r.streakMult, r5.streakMult]);
  core.scoreShot(sc, { hit: false, shotIndex: 6 });
  r = core.scoreShot(sc, { hit: true, base: 200, type: 'drone', label: 'Drone', dist: 250, shotIndex: 7 });
  check('a miss resets the streak', r.streakMult === 1 && r.points === 300, r);
  check('totals: shots / hits / best streak / longest / by type', sc.shots === 7 && sc.hits === 6 && sc.bestStreak === 5 && sc.longest === 800 && sc.byType.barrels.hits === 2, { shots: sc.shots, hits: sc.hits, best: sc.bestStreak, longest: sc.longest });
  const sc2 = core.createScore(); core.scoreShot(sc2, { hit: false, shotIndex: 1 });
  r = core.scoreShot(sc2, { hit: true, base: 10, type: 'bigBoard', label: 'Outer', dist: 100, shotIndex: 2 });
  check('no first-shot bonus when the first shell missed', !r.firstShot && r.points === 12, r.points);
  check('floating text format', core.hitText({ points: 122, distMult: 2.04, streakMult: 1.2, firstShot: false }, { label: 'Centre!', dist: 520 }) === '+122 (Centre! 520 m ×2.04 · streak ×1.2)');
}

// ---------------------------------------------------------------------------
// Leaderboard
// ---------------------------------------------------------------------------
if (section('leaderboard')) {
  const S = core.sanitizeName;
  check('names: trimmed, max 12 chars', S('   Ace Gunner 4000 extra  ') === 'Ace Gunner 4', S('   Ace Gunner 4000 extra  '));
  check('names: HTML / symbols stripped', S('<img src=x onerror=alert(1)>') === 'img srcx onerroralert1' .slice(0, 12).trim() && !/[<>="()]/.test(S('<b>"x"</b>')), S('<img src=x onerror=alert(1)>'));
  check('names: spaces collapsed, accents kept, emoji removed', S('  Zoë   la  Fée 🚀 ') === 'Zoë la Fée', S('  Zoë   la  Fée 🚀 '));
  check('names: empty / null -> ""', S('') === '' && S(null) === '' && S('!!!') === '');
  const mkStore = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; };
  const st = mkStore(); let b = core.createLeaderboardStore(st);
  check('store: persistent with working storage', b.persistent === true);
  for (let i = 1; i <= 12; i++) b.add('normal', { name: 'P' + i, score: i * 100, accuracy: 50, longest: 300, date: '2026-11-25', id: 'id' + i });
  let L = b.list('normal');
  check('top 10 kept, sorted high to low', L.length === 10 && L[0].score === 1200 && L[9].score === 300, L.map(e => e.score).join(','));
  check('qualifies: 250 no, 350 yes, 0 never', !b.qualifies('normal', 250) && b.qualifies('normal', 350) && !b.qualifies('easy', 0));
  const r = b.add('normal', { name: 'Tie', score: 1200, accuracy: 1, longest: 1, date: '2026-11-25', id: 'tie' });
  check('tie goes below the existing entry (rank 2)', r.rank === 1, r.rank);
  check('difficulties are separate', b.list('easy').length === 0 && b.list('hard').length === 0);
  b = core.createLeaderboardStore(st);
  check('saved across a reload (re-created store reads storage)', b.list('normal').length === 10 && b.list('normal')[0].name === 'P12');
  st.setItem(core.LB_KEY, JSON.stringify({ normal: [{ name: '<script>x</script>', score: 5e3, accuracy: 900, longest: -5, date: '<b>', id: '"><' }, { bogus: 1 }], hard: 'nope' }));
  b = core.createLeaderboardStore(st); L = b.list('normal');
  check('tampered storage is cleaned', L.length === 1 && L[0].name === 'scriptxscrip' && L[0].accuracy === 100 && L[0].longest === 0 && L[0].date === '' && b.list('hard').length === 0, L[0]);
  st.setItem(core.LB_KEY, '{not json'); b = core.createLeaderboardStore(st);
  check('corrupt JSON -> fresh empty board, still saving, no throw', b.persistent === true && b.list('normal').length === 0);
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };
  b = core.createLeaderboardStore(broken);
  const r2 = b.add('easy', { name: 'Mem', score: 10, accuracy: 0, longest: 0, date: '', id: 'm' });
  check('storage throws -> in-memory board still works', b.persistent === false && r2.rank === 0 && b.list('easy').length === 1);
  b = core.createLeaderboardStore(null); check('no storage at all -> in-memory', b.persistent === false);
  const quota = mkStore(); b = core.createLeaderboardStore(quota); quota.setItem = () => { throw new Error('QuotaExceeded'); };
  b.add('hard', { name: 'Q', score: 5, accuracy: 0, longest: 0, date: '', id: 'q' });
  check('write failure mid-game switches to memory mode', b.persistent === false && b.list('hard').length === 1);
  b = core.createLeaderboardStore(st); b.add('easy', { name: 'X', score: 1, accuracy: 0, longest: 0, date: '', id: 'x' }); b.clear();
  check('clear empties every difficulty', ['easy', 'normal', 'hard'].every(d => b.list(d).length === 0) && core.createLeaderboardStore(st).list('easy').length === 0);
}

module.exports = { core, world, check, results, ballisticsTable, get fails() { return fails; } };
if (require.main === module) {
  console.log(`\n${results.length - fails}/${results.length} checks passed`);
  process.exit(fails ? 1 : 0);
}
