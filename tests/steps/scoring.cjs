// Scoring in the browser: hit 3 targets in a row, miss once, hit again; check points, streak, feed, floaters.
module.exports = async (page, ctx) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  await page.evaluate(() => {
    const IR = window.__IR; IR.hideLockHint = true; IR.freezeTargets = true; IR.resetScore(); IR.results = [];
    IR.scoreListeners.push(x => IR.results.push({ hit: x.r.hit, type: x.r.type, dist: x.r.dist && Math.round(x.r.dist), points: x.res.points, streak: x.res.streakMult, first: x.res.firstShot }));
  });
  const shoot = async type => {
    const idx = await page.evaluate(t => window.__IR.targets.findIndex(x => x.type === t && x.hittable()), type);
    await page.evaluate(i => window.__IR.testShot(i), idx); await sleep(600);
  };
  await shoot('bigBoard'); await shoot('smallBoard'); await shoot('barrels');
  await sleep(200);
  await page.screenshot({ path: ctx.OUT.replace(/\.png$/, '_feed.png') });
  // a deliberate miss: a shell straight into the ground next to the tank
  await page.evaluate(() => { const IR = window.__IR; const o = new IR.THREE.Vector3(IR.ts.x, IR.ts.y + 3, IR.ts.z); IR.testShot(0, o); const sh = IR.shells[IR.shells.length - 1]; sh.vy = -80; sh.vx = 0; sh.vz = 20; });
  await sleep(800);
  await shoot('moving');
  await sleep(1500);
  return page.evaluate(() => ({ results: window.__IR.results, score: window.__IR.round.score.score, shown: document.getElementById('scoreVal').textContent,
    feedRows: document.getElementById('hitFeed').children.length, streakText: document.getElementById('streakVal').textContent }));
};
