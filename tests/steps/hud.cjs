// HUD: drive a bit with the turret turned, check compass / speed / boost / elevation readouts, screenshot.
module.exports = async (page, ctx) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  await page.evaluate(() => { const IR = window.__IR; IR.hideLockHint = true; IR.autoDrive = { throttle: 1, steer: 0.3, boost: true }; IR.aim.yaw += 0.9; IR.aim.pitch = 0.12; });
  await sleep(4000);
  const r = await page.evaluate(() => {
    const IR = window.__IR, g = id => document.getElementById(id).textContent;
    return { speed: g('speedVal'), boostScale: document.getElementById('boostFill').style.transform, elev: g('elevVal'), ammo: g('ammoVal'), range: g('rangeVal'),
      hullBearing: Math.round(IR.bearingOf(IR.ts.yaw)), tankKmh: Math.round(Math.abs(IR.ts.v) * 3.6) };
  });
  await page.screenshot({ path: ctx.OUT.replace(/\.png$/, '_drive.png') });
  await page.evaluate(() => { window.__IR.autoDrive = null; });
  return r;
};
