// Takes extra screenshots from fixed camera positions (used for terrain / scenery checks).
// Positions are [x, y-above-ground, z, lookX, lookY-above-ground, lookZ].
const path = require('path');
const VIEWS = {
  overview: [0, 900, 700, 0, 0, -150],
  pad: [8, 12, 300, 0, 6, -100],
  lake: [-330, 40, 120, -560, 0, -60],
  far: [40, 25, -120, 0, 10, -500],
  ground: [3, 2.2, 262, 0, 2, 200],
  tank: [-7.5, 2.2, 242, 0, 1.0, 250.5],
  tankRear: [6, 3.2, 259, 0, 1.2, 249],
};
module.exports = async (page, ctx) => {
  const out = {};
  // Stop any camera system from overriding the view while we take pictures.
  await page.evaluate(() => { window.__IR.freezeCamera = true; });
  for (const [name, v] of Object.entries(VIEWS)) {
    await page.evaluate((v) => {
      const { camera, world } = window.__IR;
      const g1 = world.heightAt(v[0], v[2]), g2 = world.heightAt(v[3], v[5]);
      camera.position.set(v[0], g1 + v[1], v[2]);
      camera.lookAt(v[3], g2 + v[4], v[5]);
      camera.updateMatrixWorld();
    }, v);
    await new Promise(r => setTimeout(r, 900));
    const file = ctx.OUT.replace(/\.png$/, `_${name}.png`);
    await page.screenshot({ path: file });
    out[name] = await page.evaluate(() => window.__IR.glInfo());
  }
  await page.evaluate(() => { window.__IR.freezeCamera = false; });
  return out;
};
