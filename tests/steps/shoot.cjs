// Shooting: fire, reload lock-out, ammo count, impact position vs prediction, screenshots.
module.exports = async (page, ctx) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const out = {};
  await page.evaluate(() => {
    const IR = window.__IR; IR.hideLockHint = true; IR.events = [];
    IR.shotListeners.push(e => IR.events.push({ type: e.type, dist: e.dist && Math.round(e.dist), x: e.point && +e.point.x.toFixed(1), z: e.point && +e.point.z.toFixed(1), t: performance.now() }));
    IR.aim.pitch = -0.012;
  });
  await sleep(2500);                                               // let the gun settle on the aim
  out.firstShot = await page.evaluate(() => ({ fired: window.__IR.fire(), ammo: window.__IR.gun.ammo }));
  await sleep(120);
  await page.screenshot({ path: ctx.OUT.replace(/\.png$/, '_muzzle.png') });
  out.secondShotDuringReload = await page.evaluate(() => window.__IR.fire());
  await sleep(1500);
  await page.screenshot({ path: ctx.OUT.replace(/\.png$/, '_impact.png') });
  await sleep(1700);
  out.afterReload = await page.evaluate(() => ({ fired: window.__IR.fire(), ammo: window.__IR.gun.ammo }));
  await sleep(500);
  // empty the magazine quickly by skipping reloads, then check firing is refused
  out.empty = await page.evaluate(async () => { const IR = window.__IR; let n = 0; while (IR.gun.ammo > 0 && n < 40) { IR.gun.reload = 0; IR.fire(); n++; await new Promise(r => setTimeout(r, 30)); } IR.gun.reload = 0; return { ammo: IR.gun.ammo, refused: !IR.fire() }; });
  await sleep(3000);
  out.events = await page.evaluate(() => window.__IR.events.slice(0, 6));
  return out;
};
