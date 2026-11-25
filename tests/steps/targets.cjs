// Targets: shoot one of each type (test shells from 70 m), check the hit is detected and the
// reaction happens (falls / scatters / drops), then check the reset after 10 s. Screenshots.
module.exports = async (page, ctx) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const out = {};
  await page.evaluate(() => {
    const IR = window.__IR; IR.hideLockHint = true; IR.freezeTargets = true; IR.hits = [];
    IR.shotListeners.push(e => { if (e.type !== 'fired') IR.hits.push({ type: e.type, target: e.hit && e.hit.target ? e.hit.target.type : (e.hit ? e.hit.kind : null), label: e.hit && e.hit.info ? e.hit.info.label : null, base: e.hit && e.hit.info ? e.hit.info.base : null }); });
    // make sure a pop-up is standing
    const pop = IR.targets.find(t => t.type === 'popup'); pop.raise(); pop.hinge.rotation.x = 0;
  });
  // close-up screenshot of the close zone boards
  await page.evaluate(() => { const IR = window.__IR; IR.freezeCamera = true; const s = IR.targets[1].site; IR.camera.position.set(s.x + Math.sin(s.yaw) * 14 + 4, s.groundY + 3, s.z + Math.cos(s.yaw) * 14); IR.camera.lookAt(s.x, s.groundY + 2.5, s.z); });
  await sleep(800); await page.screenshot({ path: ctx.OUT.replace(/\.png$/, '_board.png') });
  const types = ['bigBoard', 'smallBoard', 'popup', 'barrels', 'moving', 'drone'];
  out.shots = [];
  for (const type of types) {
    const idx = await page.evaluate(t => window.__IR.targets.findIndex(x => x.type === t && x.hittable()), type);
    const info = await page.evaluate(i => window.__IR.testShot(i), idx);
    await sleep(700);
    const state = await page.evaluate(i => { const t = window.__IR.targets[i]; return { hittable: t.hittable(), down: t.down, scattered: t.scattered, state: t.state }; }, idx);
    out.shots.push({ type, idx, info, after: state });
    if (type === 'barrels' || type === 'drone') {
      await page.evaluate(i => { const IR = window.__IR, t = IR.targets[i]; const p = t.group.getWorldPosition(new IR.THREE.Vector3()); const s = t.site; IR.camera.position.set(p.x + Math.sin(s.yaw || 0) * 18 + 6, (t.type === 'drone' ? p.y - 6 : s.groundY + 4), p.z + Math.cos(s.yaw || 0) * 18); IR.camera.lookAt(p.x, t.type === 'drone' ? p.y - 8 : s.groundY + 1, p.z); }, idx);
      await sleep(type === 'drone' ? 900 : 350);
      await page.screenshot({ path: ctx.OUT.replace(/\.png$/, '_' + type + '.png') });
    }
  }
  out.hits = await page.evaluate(() => window.__IR.hits);
  await page.evaluate(() => { window.__IR.freezeTargets = false; });
  await sleep(10800);
  out.afterReset = await page.evaluate(() => window.__IR.targets.filter(t => t.type !== 'popup').map(t => t.hittable()).every(Boolean));
  await page.evaluate(() => { window.__IR.freezeCamera = false; window.__IR.freezeTargets = false; });
  return out;
};
