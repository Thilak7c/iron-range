// Aiming: mouse deltas (via the same handler pointer-lock uses), sensitivity, invert Y, Q/E and R/F keys.
module.exports = async (page, ctx) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const st = () => page.evaluate(() => ({ aimYaw: +(window.__IR.aim.yaw * 57.2958).toFixed(2), aimPitch: +(window.__IR.aim.pitch * 57.2958).toFixed(2), turretYaw: +(window.__IR.turret.yaw * 57.2958).toFixed(2), gunPitch: +(window.__IR.turret.pitch * 57.2958).toFixed(2) }));
  const out = {};
  await page.evaluate(() => { window.__IR.hideLockHint = true; window.__IR.settings.sensitivity = 1; window.__IR.settings.invertY = false; });
  out.start = await st();
  await page.evaluate(() => window.__IR.aimDelta(-300, 0));       // mouse left 300 px
  await sleep(500); out.after500ms = await st();
  await sleep(1800); out.after2300ms = await st();
  await page.evaluate(() => { window.__IR.settings.sensitivity = 2; window.__IR.aimDelta(100, 0); });
  out.sens2_100px = await st();
  await page.evaluate(() => { window.__IR.settings.sensitivity = 1; window.__IR.aimDelta(0, -50); });
  out.mouseUp50 = await st();
  await page.evaluate(() => { window.__IR.settings.invertY = true; window.__IR.aimDelta(0, -50); window.__IR.settings.invertY = false; });
  out.mouseUp50Inverted = await st();
  await page.keyboard.down('KeyE'); await sleep(1000); await page.keyboard.up('KeyE');
  out.afterE1s = await st();
  await page.keyboard.down('KeyR'); await sleep(1000); await page.keyboard.up('KeyR');
  await sleep(1500); out.afterR1s = await st();
  await page.screenshot({ path: ctx.OUT.replace(/\.png$/, '_aim.png') });
  return out;
};
