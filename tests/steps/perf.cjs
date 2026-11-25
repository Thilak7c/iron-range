// Performance at the harness viewport (run with --w 1920 --h 1080 --gpu d3d11).
// For each graphics preset and a few camera situations:
//   - rAF frame time over 5 s (what the player sees; capped by vsync at 60 fps)
//   - GPU time per frame from timer queries (the GPU work itself, independent of vsync / CPU load)
//   - draw calls and triangles of the main pass (renderer.info; the shadow pass is extra)
module.exports = async (page, ctx) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const out = {};
  const SCENES = {
    pad: async () => page.evaluate(() => { const IR = window.__IR; IR.autoDrive = null; IR.cam.mode = 'chase'; }),
    driving: async () => page.evaluate(() => { const IR = window.__IR; IR.cam.mode = 'chase'; IR.autoDrive = { throttle: 1, steer: 0.15, boost: false }; }),
    sight: async () => page.evaluate(() => { const IR = window.__IR; IR.autoDrive = null; IR.cam.mode = 'gunner'; IR.cam.zoomHeld = true; IR.cam.zoomLevel = 4; }),
  };
  for (const preset of ['high', 'low']) {
    out[preset] = {};
    for (const [name, setup] of Object.entries(SCENES)) {
      await page.evaluate(p => { const IR = window.__IR; IR.settings.graphics = p; IR.applyGraphics(); IR.hideLockHint = true; IR.startRound('free'); }, preset);
      await setup();
      await sleep(2500);
      const r = await page.evaluate(async () => {
        const IR = window.__IR, fs = IR.frameStats;
        const f0 = fs.frames, a0 = fs.acc; fs.worst = 0;
        await new Promise(r => setTimeout(r, 5000));
        const raf = { fps: +((fs.frames - f0) / (fs.acc - a0)).toFixed(1), avgMs: +((fs.acc - a0) / (fs.frames - f0) * 1000).toFixed(2), worstMs: +(fs.worst * 1000).toFixed(1) };
        // GPU time per frame (EXT_disjoint_timer_query_webgl2), measured around the game's own renders
        const gl = IR.renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
        let gpuMs = null, gpuP95 = null;
        if (ext) {
          const R = IR.renderer, orig = R.render.bind(R), qs = [];
          R.render = (sc, ca) => { const q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); orig(sc, ca); gl.endQuery(ext.TIME_ELAPSED_EXT); qs.push(q); };
          await new Promise(r => setTimeout(r, 1500)); R.render = orig; await new Promise(r => setTimeout(r, 300));
          const t = []; for (const q of qs) { if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) t.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); }
          t.sort((a, b) => a - b); if (t.length) { gpuMs = +(t.reduce((a, b) => a + b, 0) / t.length).toFixed(2); gpuP95 = +t[Math.floor(t.length * 0.95)].toFixed(2); }
        }
        IR.renderer.render(IR.scene, IR.camera);
        const calls = IR.renderer.info.render.calls, tris = IR.renderer.info.render.triangles;
        const fsJs = IR.frameStats;
        return { raf, gpuMs, gpuP95, calls, triangles: tris,
          pixelRatio: IR.renderer.getPixelRatio(), size: [IR.renderer.domElement.width, IR.renderer.domElement.height] };
      });
      out[preset][name] = r;
      if (name === 'driving') await page.screenshot({ path: ctx.OUT.replace(/\.png$/, `_${preset}.png`) });
    }
  }
  await page.evaluate(() => { const IR = window.__IR; IR.autoDrive = null; IR.settings.graphics = 'high'; IR.applyGraphics(); });
  return out;
};
