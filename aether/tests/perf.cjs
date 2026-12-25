// Draw calls, triangles and frame rate per chapter. Usage: node tests/perf.cjs [url] [tier]
const { chromium } = require(process.env.PWMOD || 'playwright');
const [url = 'http://localhost:4173/', tier = 'high'] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await p.addInitScript(() => {
    const c = (window.__c = { d: 0, t: 0, f: 0 }), P = WebGL2RenderingContext.prototype;
    for (const [n, k, i] of [['drawElements', 1, 0], ['drawArrays', 2, 0], ['drawElementsInstanced', 1, 4], ['drawArraysInstanced', 2, 3]]) {
      const o = P[n]; P[n] = function (...a) { c.d++; if (a[0] === 4) c.t += (a[k] / 3) * (i ? a[i] : 1); return o.apply(this, a); };
    }
    const tick = () => { c.f++; requestAnimationFrame(tick); }; tick();
  });
  await p.goto(`${url}?debug&quality=${tier}`);
  await p.waitForFunction(() => window.__aether?.live.intro >= 1, null, { timeout: 120000 });
  console.log(tier, await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); return g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL); }));
  for (const at of [0, 0.17, 0.33, 0.472, 0.68, 0.826, 1]) {
    await p.evaluate((q) => window.__aether.jump(q), at); await p.waitForTimeout(1500);
    const r = await p.evaluate(async () => { const c = window.__c; c.d = c.t = c.f = 0; const t = performance.now(); await new Promise((r) => setTimeout(r, 2500)); const f = Math.max(1, c.f); return { draws: Math.round(c.d / f), ktris: Math.round(c.t / f / 1000), fps: +((f / (performance.now() - t)) * 1000).toFixed(1) }; });
    console.log(String(at).padEnd(6), JSON.stringify(r));
  }
  await b.close();
})();
