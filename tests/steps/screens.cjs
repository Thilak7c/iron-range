// README screenshots -> docs/screenshots/*.png  (run with --start menu --w 1600 --h 900)
const path = require('path'), fs = require('fs');
module.exports = async (page, ctx) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const dir = path.join(ctx.ROOT, 'docs', 'screenshots'); fs.mkdirSync(dir, { recursive: true });
  const snap = n => page.screenshot({ path: path.join(dir, n + '.png') });
  const ev = (f, a) => page.evaluate(f, a);
  await ev(() => { const IR = window.__IR; IR.hideLockHint = true; IR.settings.graphics = 'high'; IR.applyGraphics(); IR.settings.difficulty = 'normal'; });
  await sleep(1500); await snap('01-main-menu');
  await ev(() => document.querySelector('#scr-menu [data-act="help"]').click()); await sleep(400); await snap('02-controls');
  await ev(() => document.querySelector('#scr-help [data-act="back"]').click());
  // chase cam on the main track with dust
  await ev(() => { const IR = window.__IR; IR.startRound('challenge'); IR.autoDrive = { throttle: 1, steer: 0.05 }; IR.aim.yaw += 0.35; });
  await sleep(7000); await snap('03-chase-cam');
  await ev(() => { window.__IR.autoDrive = { throttle: 0, steer: 0, brake: true }; }); await sleep(2500);
  // shots at a few targets (test shells) for the hit feed / floating text
  await ev(() => { window.__IR.freezeTargets = true; });
  for (const t of ['bigBoard', 'popup', 'drone']) {
    await ev(t => { const IR = window.__IR; if (t === 'popup') { const p = IR.targets.find(x => x.type === 'popup'); p.raise(); p.hinge.rotation.x = 0; IR.targets.forEach(x => x.group.updateMatrixWorld(true)); }
      IR.testShot(IR.targets.findIndex(x => x.type === t && x.hittable()), new IR.THREE.Vector3(IR.ts.x, IR.ts.y + 3, IR.ts.z)); }, t);
    await sleep(t === 'drone' ? 400 : 1300);
  }
  await snap('04-hits-and-feed');
  await ev(() => { window.__IR.freezeTargets = false; });
  // gunner sight, 4x, looking at the mid zone
  await ev(() => { const IR = window.__IR; IR.startRound('challenge'); });
  await sleep(500);
  await ev(() => { const IR = window.__IR; const s = IR.targets.find(x => x.type === 'barrels').site; IR.aim.yaw = Math.atan2(s.x - IR.ts.x, s.z - IR.ts.z); IR.aim.pitch = 0.0; IR.cam.mode = 'gunner'; IR.cam.zoomHeld = true; IR.cam.zoomLevel = 4; });
  await sleep(5000); await snap('05-gunner-sight');
  await ev(() => { const IR = window.__IR; IR.cam.zoomHeld = false; IR.cam.mode = 'chase'; });
  // aerial overview of the range
  await ev(() => { const IR = window.__IR; IR.freezeCamera = true; const p = IR.world.pad; IR.camera.position.set(p.x + 260, IR.world.heightAt(p.x, p.z) + 260, p.z + 260); IR.camera.lookAt(p.x - 40, 20, p.z - 420); });
  await sleep(1500); await snap('06-range-overview');
  // lake
  await ev(() => { const IR = window.__IR; IR.camera.position.set(-360, IR.world.heightAt(-360, 60) + 30, 60); IR.camera.lookAt(-560, IR.world.heightAt(-560, -60) + 2, -60); });
  await sleep(1500); await snap('07-lake');
  await ev(() => { window.__IR.freezeCamera = false; });
  // High vs Low, same view
  await ev(() => { const IR = window.__IR; IR.startRound('free'); IR.aim.yaw += 0.6; }); await sleep(3000); await snap('08-graphics-high');
  await ev(() => { const IR = window.__IR; IR.settings.graphics = 'low'; IR.applyGraphics(); }); await sleep(2500); await snap('09-graphics-low');
  await ev(() => { const IR = window.__IR; IR.settings.graphics = 'high'; IR.applyGraphics(); });
  // results + leaderboard
  await ev(() => { const IR = window.__IR; IR.startRound('challenge'); IR.freezeTargets = true; });
  for (const t of ['smallBoard', 'barrels', 'moving']) { await ev(t => { const IR = window.__IR; IR.testShot(IR.targets.findIndex(x => x.type === t && x.hittable())); }, t); await sleep(900); }
  await ev(() => { window.__IR.freezeTargets = false; window.__IR.endRound('time'); }); await sleep(500);
  if (await ev(() => !!document.querySelector('#nameEntry input'))) {
    await page.focus('#nameEntry input'); await ev(() => { document.querySelector('#nameEntry input').value = ''; });
    await page.keyboard.type('Ranger 07'); await page.keyboard.press('Enter'); await sleep(3600);
  }
  await snap('10-results');
  await ev(() => window.__IR.goMenu());
  await ev(() => document.querySelector('#scr-menu [data-act="settings"]').click()); await sleep(400); await snap('11-settings');
  return fs.readdirSync(dir);
};
