// Audio: render every synthesised sound offline (peak/RMS), then start the live context with a key press,
// drive + fire, toggle mute with M and check the master gain.
module.exports = async (page, ctx) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const out = {};
  out.offline = await page.evaluate(() => window.__IR.audioSelfTest());
  await page.evaluate(() => { window.__IR.hideLockHint = true; });
  await page.keyboard.press('KeyX');                       // user gesture -> AudioContext
  await sleep(300);
  out.ctxState = await page.evaluate(() => window.__IR.audio.ctx && window.__IR.audio.ctx.state);
  await page.evaluate(() => { const IR = window.__IR; IR.autoDrive = { throttle: 1, steer: 0, boost: false }; });
  await sleep(2500);
  out.engine = await page.evaluate(() => { const E = window.__IR.audio.engine; return { hz: +E.o1.frequency.value.toFixed(1), gain: +E.eg.gain.value.toFixed(3), rumble: +E.rg.gain.value.toFixed(3) }; });
  await page.evaluate(() => { const IR = window.__IR; IR.autoDrive = null; IR.gun.reload = 0; IR.fire(); });
  await sleep(400);
  const vol = () => page.evaluate(() => +window.__IR.audio.master.gain.value.toFixed(3));
  out.volBefore = await vol();
  await page.keyboard.press('KeyM'); await sleep(400); out.mutedGain = await vol(); out.mutedSetting = await page.evaluate(() => window.__IR.settings.muted);
  await page.keyboard.press('KeyM'); await sleep(400); out.unmutedGain = await vol();
  return out;
};
