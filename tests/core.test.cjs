// Node checks for the pure game logic in index.html (the block between @core-begin and @core-end).
// Run: node tests/core.test.cjs   (no dependencies)
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const a = src.indexOf('/* @core-begin'), b = src.indexOf('/* @core-end */');
if (a < 0 || b < 0) throw new Error('core markers not found');
const core = new Function(src.slice(a, b) + '\nreturn __core;')();

let fails = 0;
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail }); if (!ok) fails++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : '')); }
const only = process.argv[2];
const section = (n) => !only || only === n;

const t0 = Date.now();
const world = core.buildWorld();
const buildMs = Date.now() - t0;
const { CFG } = core;

if (section('terrain')) {
  check('terrain builds quickly', buildMs < 4000, buildMs + ' ms');
  // heightAt reproduces grid vertices exactly
  let maxErr = 0;
  for (let k = 0; k < 2000; k++) {
    const i = Math.floor(Math.random() * world.N), j = Math.floor(Math.random() * world.N);
    const x = -world.half + i * world.cell, z = -world.half + j * world.cell;
    maxErr = Math.max(maxErr, Math.abs(world.heightAt(x, z) - world.H[j * world.S + i]));
  }
  check('heightAt matches grid vertices', maxErr < 1e-3, maxErr.toFixed(6));
  let lo = Infinity, hi = -Infinity;
  for (const h of world.H) { lo = Math.min(lo, h); hi = Math.max(hi, h); }
  check('height range is plausible', hi - lo > 60 && hi - lo < 400, `${lo.toFixed(1)} .. ${hi.toFixed(1)} m`);
  // pad is level
  const p = world.pad; let padVar = 0;
  for (let dx = -p.half; dx <= p.half; dx += 2) for (let dz = -p.half; dz <= p.half; dz += 2) padVar = Math.max(padVar, Math.abs(world.heightAt(p.x + dx, p.z + dz) - (p.y - 0.05)));
  check('start pad is level (±0.1 m)', padVar < 0.1, padVar.toFixed(3) + ' m');
  // lake: water exists at centre, deep in the middle, rim dry somewhere around
  const dc = world.waterDepthAt(world.lake.x, world.lake.z);
  check('lake is deep at its centre', dc > 4, dc.toFixed(2) + ' m');
  let wetCells = 0, total = 0;
  for (let x = -world.half; x < world.half; x += 10) for (let z = -world.half; z < world.half; z += 10) { total++; if (world.waterDepthAt(x, z) > 0) wetCells++; }
  const lakeArea = wetCells * 100;
  check('one small lake (5–25 ha)', lakeArea > 5e4 && lakeArea < 2.5e5, (lakeArea / 1e4).toFixed(1) + ' ha');
  // target sites dry and spaced apart
  let wet = 0, minGap = Infinity;
  const ground = world.sites.filter(s => s.type !== 'drone');
  for (const s of ground) if (world.waterDepthAt(s.x, s.z) > -0.5) wet++;
  for (let i = 0; i < ground.length; i++) for (let j = i + 1; j < ground.length; j++) minGap = Math.min(minGap, Math.hypot(ground[i].x - ground[j].x, ground[i].z - ground[j].z));
  check('no target site in the lake', wet === 0, wet);
  check('target sites at least 15 m apart', minGap >= 15, minGap.toFixed(1) + ' m');
  // zone distances
  const zr = { close: [100, 200], mid: [300, 500], far: [600, 900], sky: [300, 500] };
  const bad = world.sites.filter(s => { const d = Math.hypot(s.x - world.pad.x, s.z - world.pad.z); return d < zr[s.zone][0] || d > zr[s.zone][1]; });
  check('every target lies inside its zone distance band', bad.length === 0, bad.map(s => s.id));
  check('distance posts every 100 m (9 posts)', world.posts.length === 9, world.posts.map(p => p.metres).join(','));
  // world edge
  const s = { x: 1000, z: 0, vx: 5, vz: 0 };
  const at = core.applyWorldEdge(s);
  check('world edge eases the tank back and stops outward motion', at && s.x < 1000 && s.vx <= 0, s);
}

module.exports = { core, world, check, results, get fails() { return fails; } };
if (require.main === module) {
  console.log(`\n${results.length - fails}/${results.length} checks passed`);
  process.exit(fails ? 1 : 0);
}
