// Renders the fallback stills from the real scene. Usage: node tests/stills.cjs [url] [ids]
const path = require('path'); const { chromium } = require(process.env.PWMOD || 'playwright');
const [url = 'http://localhost:4173/', only] = process.argv.slice(2);
const HERO = { beginning: 0, origin: 0.172, creation: 0.396, heart: 0.472, awakening: 0.68, gravity: 0.826, arrival: 0.93 };
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
  await p.goto(`${url}?debug&quality=high`);
  await p.waitForFunction(() => window.__aether?.live.intro >= 1, null, { timeout: 120000 });
  await p.addStyleTag({ content: '.chrome,.copy,.notes,.arrive,.cursor,.intro{display:none!important}' });
  for (const [id, at] of Object.entries(HERO)) {
    if (only && !only.split(',').includes(id)) continue;
    // the picture stands next to real text, so the rendered headline is switched off
    await p.evaluate((q) => { window.__aether.jump(q); }, at); await p.waitForTimeout(1500);
    await p.evaluate(() => { const f = window.__aether.film; for (const k of ['t1o', 't2o', 't3o', 't4o', 't5o', 't6o']) f[k] = 1; f.t7i = 0; });
    await p.waitForTimeout(5000);
    await p.screenshot({ path: path.join(__dirname, '../public/stills', `${id}.jpg`), type: 'jpeg', quality: 84, timeout: 90000 });
  }
  await b.close();
})();
