// Drives the tank with scripted input for a few seconds and screenshots it mid-drive.
module.exports = async (page, ctx) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const snap = async () => page.evaluate(() => { const s = window.__IR.ts; return { x: +s.x.toFixed(1), z: +s.z.toFixed(1), kmh: +(s.v * 3.6).toFixed(1), yawDeg: +(s.yaw * 57.3).toFixed(0), pitch: +(s.pitch * 57.3).toFixed(1), roll: +(s.roll * 57.3).toFixed(1) }; });
  const out = { start: await snap() };
  await page.evaluate(() => { window.__IR.autoDrive = { throttle: 1, steer: 0, boost: false, brake: false }; });
  await sleep(5000); out.after5s = await snap();
  await page.evaluate(() => { window.__IR.autoDrive = { throttle: 1, steer: 0.6, boost: true, brake: false }; });
  await sleep(2500); out.turning = await snap();
  await page.screenshot({ path: ctx.OUT.replace(/\.png$/, '_driving.png') });
  await page.evaluate(() => { window.__IR.autoDrive = { throttle: 0, steer: 0, boost: false, brake: true }; });
  await sleep(2500); out.braked = await snap();
  await page.evaluate(() => { window.__IR.autoDrive = null; });
  return out;
};
