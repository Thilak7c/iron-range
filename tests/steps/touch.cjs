// Touch-only device: fake the media queries before load, reload, check the note shows; desktop: hidden.
module.exports = async (page, ctx) => {
  const desktopHidden = await page.evaluate(() => document.getElementById('touchNote').classList.contains('hidden'));
  await page.evaluateOnNewDocument(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = q => /any-pointer: coarse/.test(q) ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} }
      : /any-pointer: fine|any-hover: hover/.test(q) ? { matches: false, media: q, addEventListener() {}, removeEventListener() {} } : real(q);
  });
  await page.setViewport({ width: 820, height: 1180, hasTouch: true, isMobile: true });
  await page.reload({ waitUntil: 'load' });
  await new Promise(r => setTimeout(r, 1500));
  const touchShown = await page.evaluate(() => !document.getElementById('touchNote').classList.contains('hidden') && document.getElementById('touchNote').textContent.includes('Best played with a keyboard and mouse.'));
  await page.screenshot({ path: ctx.OUT.replace(/\.png$/, '_touch.png') });
  await page.evaluate(() => document.getElementById('touchContinue').click());
  const dismissed = await page.evaluate(() => document.getElementById('touchNote').classList.contains('hidden'));
  return { desktopHidden, touchShown, dismissed };
};
