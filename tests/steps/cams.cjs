// Cameras: chase view, terrain avoidance on a hillside, gunner sight 1x/2x/4x, rangefinder.
module.exports = async (page, ctx) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const shot = n => page.screenshot({ path: ctx.OUT.replace(/\.png$/, '_' + n + '.png') });
  const out = {};
  await page.evaluate(() => { window.__IR.hideLockHint = true; });
  await sleep(600); out.chase = await page.evaluate(() => ({ range: window.__IR.rangefinder.dist, camY: window.__IR.camera.position.y, ground: window.__IR.world.heightAt(window.__IR.camera.position.x, window.__IR.camera.position.z) }));
  await shot('chase');
  await page.keyboard.press('KeyC'); await sleep(900);
  out.sight1x = await page.evaluate(() => ({ mode: window.__IR.cam.mode, fov: window.__IR.camera.fov, range: Math.round(window.__IR.rangefinder.dist) }));
  await shot('sight1x');
  await page.evaluate(() => { window.__IR.cam.zoomHeld = true; window.__IR.cam.zoomLevel = 4; }); await sleep(900);
  out.sight4x = await page.evaluate(() => ({ fov: +window.__IR.camera.fov.toFixed(2) }));
  await shot('sight4x');
  await page.evaluate(() => { window.__IR.cam.zoomHeld = false; }); await page.keyboard.press('KeyC');
  // terrain avoidance: put the tank on a hillside with the aim looking uphill, camera must stay above ground
  out.hill = await page.evaluate(async () => {
    const IR = window.__IR; let worst = 99;
    IR.ts = IR.createTankState(IR.world, 470, 60, 1.2);
    for (let k = 0; k < 120; k++) {
      IR.aim.yaw = 1.2 + k * 0.05; IR.aim.pitch = -0.2 + (k % 20) * 0.02;
      await new Promise(r => requestAnimationFrame(r));
      const c = IR.camera.position; worst = Math.min(worst, c.y - IR.world.heightAt(c.x, c.z));
    }
    return { minClearance: +worst.toFixed(2) };
  });
  await shot('hill');
  return out;
};
