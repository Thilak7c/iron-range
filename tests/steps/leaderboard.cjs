// Leaderboard in the browser: play -> score -> end -> type a hostile name -> save (highlight, New best!) ->
// reload page -> still there -> Tab overlay -> clear with the in-game confirm.
module.exports = async (page, ctx) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const shot = n => page.screenshot({ path: ctx.OUT.replace(/\.png$/, '_' + n + '.png') });
  const out = {};
  await page.evaluate(() => { try { localStorage.removeItem('ironRange.leaderboard.v1'); } catch (e) {} });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction('window.__IR && window.__IR.ready', { timeout: 120000 });
  await page.evaluate(() => { window.__IR.hideLockHint = true; window.__IR.startRound('challenge'); window.__IR.freezeTargets = true; });
  // two hits
  for (const type of ['bigBoard', 'drone']) {
    await page.evaluate(t => { const IR = window.__IR; IR.testShot(IR.targets.findIndex(x => x.type === t && x.hittable())); }, type);
    await sleep(900);
  }
  out.score = await page.evaluate(() => window.__IR.round.score.score);
  await page.evaluate(() => window.__IR.endRound('time')); await sleep(400);
  out.entryShown = await page.evaluate(() => !!document.querySelector('#nameEntry input'));
  // type a hostile name through the real input (keyboard events)
  await page.focus('#nameEntry input');
  await page.evaluate(() => { document.querySelector('#nameEntry input').value = ''; });
  await page.keyboard.type('<b>Ace</b> & "Gunner"!!');
  out.typed = await page.evaluate(() => document.querySelector('#nameEntry input').value);
  out.tankDidNotMove = await page.evaluate(() => window.__IR.game.state === 'results');
  await page.keyboard.press('Enter'); await sleep(500);
  out.celebrating = await page.evaluate(() => !document.getElementById('celebrate').classList.contains('hidden'));
  out.highlightRow = await page.evaluate(() => { const r = document.querySelector('#nameEntry tr.me'); return r ? [...r.children].map(c => c.textContent) : null; });
  out.noInjectedElements = await page.evaluate(() => document.querySelectorAll('#nameEntry td b').length === 0);
  await shot('saved');
  // reload: entry persists
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction('window.__IR && window.__IR.ready', { timeout: 120000 });
  out.afterReload = await page.evaluate(() => window.__IR.board.list(window.__IR.settings.difficulty).map(e => [e.name, e.score]));
  out.persistent = await page.evaluate(() => window.__IR.board.persistent);
  // menu leaderboard screen
  await page.evaluate(() => { window.__IR.hideLockHint = true; document.querySelector('#scr-menu [data-act="board"]').click(); });
  await sleep(300); out.boardRows = await page.evaluate(() => document.querySelectorAll('#boardBody tbody tr').length);
  await shot('board');
  await page.evaluate(() => document.querySelector('#scr-board [data-act="back"]').click());
  // Tab overlay during play
  await page.evaluate(() => window.__IR.startRound('challenge')); await sleep(300);
  await page.keyboard.down('Tab'); await sleep(300);
  out.tabShown = await page.evaluate(() => !document.getElementById('tabBoard').classList.contains('hidden'));
  await shot('tab');
  await page.keyboard.up('Tab'); await sleep(100);
  out.tabHidden = await page.evaluate(() => document.getElementById('tabBoard').classList.contains('hidden'));
  // clear via settings with confirm
  await page.evaluate(() => window.__IR.goMenu());
  await page.evaluate(() => document.querySelector('#scr-menu [data-act="settings"]').click());
  await page.evaluate(() => document.getElementById('clearBtn').click()); await sleep(200);
  out.confirmShown = await page.evaluate(() => !document.getElementById('clearConfirm').classList.contains('hidden'));
  await shot('confirm');
  await page.evaluate(() => document.getElementById('clearNo').click());
  out.keptAfterCancel = await page.evaluate(() => window.__IR.board.list(window.__IR.settings.difficulty).length);
  await page.evaluate(() => { document.getElementById('clearBtn').click(); document.getElementById('clearYes').click(); });
  out.afterClear = await page.evaluate(() => window.__IR.board.list(window.__IR.settings.difficulty).length);
  out.storageAfterClear = await page.evaluate(() => localStorage.getItem('ironRange.leaderboard.v1'));
  return out;
};
