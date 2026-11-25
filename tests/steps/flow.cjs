// Game flow: menu -> play (button) -> pause -> settings/help -> resume -> fire 20 shells -> results (ammo) ->
// play again -> time runs out -> results (time) -> free drive crate refill -> menu.  Run with --start menu.
module.exports = async (page, ctx) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const shot = n => page.screenshot({ path: ctx.OUT.replace(/\.png$/, '_' + n + '.png') });
  const state = () => page.evaluate(() => ({ state: window.__IR.game.state, screen: [...document.querySelectorAll('#screens .screen')].filter(e => !e.classList.contains('hidden')).map(e => e.id).join(',') }));
  const click = sel => page.evaluate(s => document.querySelector(s).click(), sel);
  const out = {};
  await page.evaluate(() => { window.__IR.hideLockHint = true; });
  out.boot = await state();
  await click('#scr-menu [data-act="help"]'); await sleep(300); out.help = await state(); await shot('help');
  await click('#scr-help [data-act="back"]');
  await click('#scr-menu [data-act="settings"]'); await sleep(300); out.settings = await state(); await shot('settings');
  await click('#scr-settings .seg[data-seg="graphics"] [data-val="low"]'); out.gfxLow = await page.evaluate(() => window.__IR.settings.graphics);
  await click('#scr-settings .seg[data-seg="graphics"] [data-val="high"]');
  await click('#scr-settings [data-act="back"]');
  await click('#scr-menu [data-act="play"]'); await sleep(500); out.play = await state();
  out.timeStart = await page.evaluate(() => window.__IR.game.time);
  await page.evaluate(() => window.__IR.pauseGame()); await sleep(400);
  out.paused = await state();
  const t0 = await page.evaluate(() => window.__IR.game.time); await sleep(1200);
  out.timeFrozen = (await page.evaluate(() => window.__IR.game.time)) === t0;
  await shot('pause');
  await click('#scr-pause [data-act="resume"]'); await sleep(300); out.resumed = await state();
  // fire all 20 shells quickly (reload skipped for the test)
  await page.evaluate(async () => { const IR = window.__IR; for (let k = 0; k < 20; k++) { IR.gun.reload = 0; IR.fire(); await new Promise(r => setTimeout(r, 60)); } });
  out.ammoAfter = await page.evaluate(() => window.__IR.gun.ammo);
  out.cannotFire = await page.evaluate(() => { const IR = window.__IR; IR.gun.reload = 0; const n = IR.gun.shotsFired; IR.fire(); return IR.gun.shotsFired === n; });
  await sleep(14000);
  out.afterAmmo = await state();
  out.result = await page.evaluate(() => window.__IR.game.result);
  out.resTitle = await page.evaluate(() => document.getElementById('resTitle').textContent);
  await shot('results');
  // play again, then run the clock out
  await click('#scr-results [data-act="again"]'); await sleep(400); out.again = await state();
  await page.evaluate(() => { window.__IR.game.time = 1.0; }); await sleep(1800);
  out.afterTime = await state(); out.resTitle2 = await page.evaluate(() => document.getElementById('resTitle').textContent);
  // free drive: ammo refill near the crate
  await click('#scr-results [data-act="quit"]'); await sleep(300); out.menuAgain = await state();
  await click('#scr-menu [data-act="free"]'); await sleep(300);
  out.free = await page.evaluate(async () => { const IR = window.__IR; IR.gun.ammo = 3; const c = IR.world.crate; const t = IR.ts; t.x = c.x + 4; t.z = c.z; await new Promise(r => setTimeout(r, 500)); return { ammo: IR.gun.ammo, time: document.getElementById('timeVal').textContent }; });
  return out;
};
