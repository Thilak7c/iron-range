// 5-minute automated Range Challenge run with a scripted aim bot.  Run with --start menu.
//
// The bot plays through the real game systems: it drives with the normal drive input (autoDrive), aims by
// handing the turret a world aim point (__IR.botAim -> same path as the mouse/crosshair), waits for the
// turret to settle, and fires with the real fire() (3 s reload, 20 shells). It picks targets it has a clear
// ballistic line to (solveAim + lead for moving targets/drones), and moves up the main track between volleys.
//
// Rounds are played back to back (Normal, Hard, Easy, ...) until 5 minutes of play have passed; each
// round ends by itself (time or ammo). After each round the test:
//   - recomputes every hit's points independently (base table x distance x streak + first-shot bonus) and
//     compares them with the game's numbers, the HUD total and the results screen
//   - enters a name through the real name box and checks the leaderboard entry
// At the end the page is reloaded and the saved leaderboard is checked again.
module.exports = async (page, ctx) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const RUN_MS = +(process.env.AIMBOT_MS || 5 * 60 * 1000);          // env overrides for quick smoke runs
  const ROUND_SECS = +(process.env.AIMBOT_ROUND || 0);
  const shot = n => page.screenshot({ path: ctx.OUT.replace(/\.png$/, '_' + n + '.png') });
  await page.evaluate(() => { try { localStorage.removeItem('ironRange.leaderboard.v1'); } catch (e) {} });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction('window.__IR && window.__IR.ready', { timeout: 120000 });

  // ---------------- the bot (runs inside the page, once per game frame) ----------------
  await page.evaluate(() => {
    const IR = window.__IR, THREE = IR.THREE, V = (x, y, z) => new THREE.Vector3(x, y, z);
    IR.hideLockHint = true;
    const main = IR.world.tracks.find(t => t.name === 'main').points;
    const pad = IR.world.pad;
    const along = d => { let best = main[0], bd = 1e9; for (const p of main) { const e = Math.abs(Math.hypot(p.x - pad.x, p.z - pad.z) - d); if (e < bd) { bd = e; best = p; } } return best; };
    const STOPS = [null, along(190), along(330), along(470), along(600)];        // firing positions (null = start)
    const bot = IR.bot = { log: [], stop: 0, shotsHere: 0, mode: 'pick', target: null, aimTimer: 0, driveTo: null, stuck: 0, lastPos: null, events: [] };

    // where a target's hit point will be after `T` seconds
    function predict(tg, T) {
      const P = new THREE.Vector3();
      if (tg.type === 'drone') {
        const sp = IR.settings.difficulty === 'hard' ? IR.CFG.TARGETS.DRONE_SPEED_HARD : IR.CFG.TARGETS.DRONE_SPEED;
        const p = IR.dronePosition(tg.site, tg.t0 + T, sp); return P.set(p.x, p.y, p.z);
      }
      if (tg.type === 'moving') {
        const v = IR.settings.difficulty === 'hard' ? IR.CFG.TARGETS.MOVING_SPEED_HARD : IR.CFG.TARGETS.MOVING_SPEED, half = tg.site.railLen / 2 - 1.2;
        const s = tg.s + v * T, ph = (s % (half * 4)) / (half * 4), tri = ph < 0.5 ? ph * 4 - 1 : 3 - ph * 4;
        return tg.group.localToWorld(P.set(half * Math.sin(tri * Math.PI / 2), 0.65 + 0.95, 0.05));
      }
      tg.parts[0].obj.getWorldPosition(P);
      if (tg.type === 'barrels') P.y += 0.2;
      return P;
    }
    // Solve the shot (with lead), then fly it through the real hit tests and the terrain: is it a hit?
    function plan(tg) {
      IR.updateBarrelWorld();
      const m = IR.muzzlePos;
      let T = 0, sol = null, P = null;
      for (let k = 0; k < 4; k++) { P = predict(tg, T + 0.25); sol = IR.solveAim(m.x, m.y, m.z, P.x, P.y, P.z, IR.wind); T = sol.tFlight; }
      const d = Math.hypot(P.x - m.x, P.z - m.z);
      // terrain clearance along the path
      let x = m.x, y = m.y, z = m.z, vx = sol.dir.x * 400, vy = sol.dir.y * 400, vz = sol.dir.z * 400;
      for (let t = 0; t < T - 0.02; t += 1 / 120) {
        vy -= 9.81 / 120; x += vx / 120; y += vy / 120; z += vz / 120;
        if (Math.hypot(x - m.x, z - m.z) > 6 && y < IR.heightAt(x, z) + 0.3) return null;
      }
      // the turret can only aim -8..+20 degrees relative to the hull; skip shots outside that
      const pitch = Math.asin(sol.dir.y) / (Math.PI / 180) - IR.ts.pitch / (Math.PI / 180);
      if (pitch < -7 || pitch > 19) return null;
      return { tg, P, dir: sol.dir, T, d };
    }
    function value(p) {
      const base = { bigBoard: 35, smallBoard: 55, popup: 75, barrels: 40, moving: 150, drone: 200 }[p.tg.type];
      const size = { bigBoard: 2, smallBoard: 1.2, popup: 1.2, barrels: 1, moving: 1.1, drone: 1.3 }[p.tg.type];
      const pHit = Math.min(1, size / (0.35 + p.d * 0.0022) * (p.tg.type === 'drone' || p.tg.type === 'moving' ? 0.6 : 1));
      const fresh = IR.botScores.some(e => e.hit && e.type === p.tg.type) ? 1 : 3;     // try every target type at least once
      return base * (1 + p.d / 500) * pHit * fresh * (p.tg.type === 'popup' ? (p.tg.up > p.T + 1.6 ? 1 : 0) : 1);
    }
    function pick() {
      let best = null, bv = 0;
      for (const tg of IR.targets) {
        if (!tg.hittable() && !(tg.type === 'popup' && !tg.down)) continue;
        if (tg.type === 'popup' && (tg.down || tg.up < 2.5)) continue;
        const pos = predict(tg, 0); const d = Math.hypot(pos.x - IR.ts.x, pos.z - IR.ts.z);
        if (d > 900 || d < 30) continue;
        const p = plan(tg); if (!p) continue;
        const v = value(p); if (v > bv) { bv = v; best = p; }
      }
      return best;
    }
    function drive(dt) {
      const T = bot.driveTo, dx = T.x - IR.ts.x, dz = T.z - IR.ts.z, dist = Math.hypot(dx, dz);
      if (dist < 6) { IR.autoDrive = { throttle: 0, steer: 0, brake: true }; return true; }
      let e = Math.atan2(dx, dz) - IR.ts.yaw; e = Math.atan2(Math.sin(e), Math.cos(e));
      // unstick: if barely moving for 2 s, back up while turning
      bot.stuck = Math.abs(IR.ts.v) < 0.6 ? bot.stuck + dt : 0;
      if (bot.stuck > 2) { IR.autoDrive = { throttle: -1, steer: -Math.sign(e) || 1, brake: false }; if (bot.stuck > 3.5) bot.stuck = 0; return false; }
      IR.autoDrive = { throttle: Math.abs(e) > 0.8 ? 0.2 : 1, steer: Math.max(-1, Math.min(1, e * 2.5)), boost: dist > 60 && Math.abs(e) < 0.2 && IR.ts.boost > 0.3, brake: false };
      return false;
    }
    IR.botStep = dt => {
      if (IR.game.state !== 'playing') { IR.autoDrive = null; IR.botAim = null; return; }
      const gun = IR.gun;
      if (bot.mode === 'drive') {
        IR.botAim = null;
        if (drive(dt)) { bot.mode = 'settle'; bot.aimTimer = 0.6; bot.shotsHere = 0; }
        return;
      }
      IR.autoDrive = { throttle: 0, steer: 0, brake: true };
      if (bot.mode === 'settle') { bot.aimTimer -= dt; if (bot.aimTimer <= 0 && Math.abs(IR.ts.v) < 0.3) bot.mode = 'pick'; return; }
      if (gun.ammo <= 0) return;
      if (bot.mode === 'pick') {
        if (gun.reload > 0.9) return;                                         // start aiming near the end of the reload
        const best = bot.shotsHere >= 5 ? null : pick();
        if (!best || value(best) < 25) {                                      // nothing worth it here -> move up the track
          bot.stop = Math.min(STOPS.length - 1, bot.stop + 1);
          if (STOPS[bot.stop]) { bot.driveTo = STOPS[bot.stop]; bot.mode = 'drive'; bot.log.push('drive to stop ' + bot.stop); }
          else bot.shotsHere = 0;
          return;
        }
        bot.target = best.tg; bot.mode = 'aim'; bot.aimTimer = 0;
      }
      if (bot.mode === 'aim') {
        const p = plan(bot.target);
        if (!p || (!bot.target.hittable() && bot.target.type !== 'popup')) { bot.mode = 'pick'; return; }
        IR.updateBarrelWorld();
        IR.botAim = IR.muzzlePos.clone().addScaledVector(V(p.dir.x, p.dir.y, p.dir.z), 1500);
        IR.aim.yaw = Math.atan2(p.dir.x, p.dir.z); IR.aim.pitch = Math.asin(p.dir.y);   // keep the camera looking the same way
        bot.aimTimer += dt;
        const err = IR.barrelDir.angleTo(V(p.dir.x, p.dir.y, p.dir.z));
        if (err < 0.0006 && gun.reload <= 0) {
          if (IR.fire()) { bot.events.push({ fired: bot.target.type, d: Math.round(p.d) }); bot.shotsHere++; bot.mode = 'pick'; }
        } else if (bot.aimTimer > 9) bot.mode = 'pick';                       // took too long (e.g. out of traverse) -> re-pick
      }
    };
    IR.systems.push({ update(dt) { if (IR.botStep) IR.botStep(dt); } });
    // record every scored shot exactly as the game reports it
    IR.botScores = [];
    IR.scoreListeners.push(x => IR.botScores.push({ hit: x.r.hit, type: x.r.type || null, label: x.r.label || null, base: x.r.base || 0, dist: x.r.dist || 0,
      shotIndex: x.r.shotIndex, points: x.res.points, streakMult: x.res.streakMult || 0, distMult: x.res.distMult || 0, first: !!x.res.firstShot }));
  });

  // ---------------- independent scoring check (written from the spec, not the game code) ----------------
  const BASE = { popup: 75, barrels: 40, moving: 150, drone: 200 };
  const RINGS = { bigBoard: { 'Outer': 10, 'Middle': 25, 'Centre!': 50 }, smallBoard: { 'Outer': 20, 'Middle': 50, 'Centre!': 100 } };
  function verify(events) {
    let streak = 0, total = 0, mismatches = [];
    for (const e of events) {
      if (!e.hit) { streak = 0; continue; }
      streak++;
      const base = RINGS[e.type] ? RINGS[e.type][e.label] : BASE[e.type];
      const sm = streak >= 4 ? 2 : streak === 3 ? 1.5 : streak === 2 ? 1.2 : 1;
      const expect = Math.round(base * (1 + e.dist / 500) * sm) + (e.shotIndex === 1 ? 50 : 0);
      if (expect !== e.points || base !== e.base) mismatches.push({ e, expect, base });
      total += expect;
    }
    return { total, mismatches };
  }

  const rounds = [];
  const diffs = ['normal', 'hard', 'easy'];
  const t0 = Date.now();
  let r = 0;
  while (Date.now() - t0 < RUN_MS) {
    const diff = diffs[r % diffs.length];
    await page.evaluate(d => {
      const IR = window.__IR; IR.settings.difficulty = d; IR.botScores.length = 0;
      Object.assign(IR.bot, { stop: 0, shotsHere: 0, mode: 'pick', target: null, events: [], log: [] });
      IR.startRound('challenge');
    }, diff);
    if (ROUND_SECS) await page.evaluate(s => { window.__IR.game.time = s; }, ROUND_SECS);
    const roundStart = Date.now();
    let shotAt = 0;
    while (true) {
      await sleep(1000);
      const st = await page.evaluate(() => window.__IR.game.state);
      if (st !== 'playing') break;
      if (!shotAt && Date.now() - roundStart > 25000) { shotAt = 1; await shot(`round${r + 1}_play`); }
      if (Date.now() - roundStart > 200000) break;                          // safety
    }
    await sleep(600);
    const res = await page.evaluate(() => {
      const IR = window.__IR, g = id => document.getElementById(id).textContent;
      return { result: IR.game.result, events: IR.botScores.slice(), fired: IR.bot.events.slice(), log: IR.bot.log.slice(),
        screen: { score: g('resScore'), hits: g('resHits'), acc: g('resAcc'), longest: g('resLong'), streak: g('resStreak'), title: g('resTitle') },
        hudScore: +document.getElementById('scoreVal').textContent };
    });
    const v = verify(res.events);
    // name entry through the real input box
    const name = `Bot ${diff[0].toUpperCase()}${r + 1}`;
    const qualifies = await page.evaluate(() => !!document.querySelector('#nameEntry input'));
    let saved = null;
    if (qualifies) {
      await page.focus('#nameEntry input');
      await page.evaluate(() => { document.querySelector('#nameEntry input').value = ''; });
      await page.keyboard.type(name);
      await page.keyboard.press('Enter'); await sleep(400);
      saved = await page.evaluate(d => { const e = window.__IR.board.list(d); const row = document.querySelector('#nameEntry tr.me'); return { list: e.map(x => [x.name, x.score, x.accuracy, x.longest]), highlighted: row ? [...row.children].map(c => c.textContent) : null }; }, diff);
    }
    await shot(`round${r + 1}_results`);
    rounds.push({
      round: r + 1, difficulty: diff, seconds: Math.round((Date.now() - roundStart) / 1000), endedBy: res.result.reason,
      shots: res.result.shots, hits: res.result.hits, accuracy: res.result.accuracy, longest: res.result.longest, bestStreak: res.result.bestStreak,
      score: res.result.score, recomputedScore: v.total, hudScore: res.hudScore, resultsScreen: res.screen,
      pointsMatch: v.mismatches.length === 0 && v.total === res.result.score && res.hudScore === res.result.score && +res.screen.score === res.result.score,
      mismatches: v.mismatches.slice(0, 3), byType: res.result.byType,
      hitsList: res.events.filter(e => e.hit).map(e => `${e.type}${e.label && e.label !== e.type ? '/' + e.label : ''} ${Math.round(e.dist)}m ×${e.distMult.toFixed(2)} s×${e.streakMult}${e.first ? ' +first' : ''} = ${e.points}`),
      misses: res.events.filter(e => !e.hit).length,
      route: res.log, leaderboard: saved, name,
    });
    r++;
  }
  // reload: the leaderboard must still be there
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction('window.__IR && window.__IR.ready', { timeout: 120000 });
  const afterReload = await page.evaluate(() => { const IR = window.__IR; const o = {}; for (const d of ['easy', 'normal', 'hard']) o[d] = IR.board.list(d).map(e => [e.name, e.score]); return { boards: o, persistent: IR.board.persistent }; });
  await page.evaluate(() => { const IR = window.__IR; IR.hideLockHint = true; IR.settings.difficulty = 'normal'; IR.showBoardScreen('normal'); document.querySelector('#scr-menu [data-act="board"]').click(); });
  await sleep(400); await shot('leaderboard');
  return { totalSeconds: Math.round((Date.now() - t0) / 1000), rounds, afterReload };
};
