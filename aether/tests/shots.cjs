// Usage: node tests/shots.cjs [url] [out] [list of percent] [desktop|mobile]
const path = require('path');
const { chromium } = require(process.env.PWMOD || 'playwright');
const [url = 'http://localhost:4173/', out = path.join(__dirname, 'out'), list = '0,15,30,45,60,75,90,100', device = 'desktop'] = process.argv.slice(2);
const fs = require('fs');
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const mobile = device === 'mobile';
  const p = await b.newPage({ viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 810 }, deviceScaleFactor: Number(process.env.DPR || 1), hasTouch: mobile, isMobile: mobile });
  const log = [];
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') log.push(`${m.type()}: ${m.text().slice(0, 900)}`); });
  p.on('pageerror', (e) => log.push('pageerror: ' + String(e.stack).slice(0, 900)));
  const t0 = Date.now();
  await p.goto(`${url}?debug&quality=${process.env.Q || 'high'}`);
  try { await p.waitForFunction(() => window.__aether?.getState().started && window.__aether.live.intro >= 0.999, null, { timeout: 240000, polling: 500 }); } catch { log.push('not started'); }
  console.log('started after', ((Date.now() - t0) / 1000).toFixed(1), 's');
  for (const pc of list.split(',')) {
    await p.evaluate((q) => { window.__aether.jump(q / 100); }, Number(pc));
    await p.waitForTimeout(Number(process.env.WAIT || 4500));
    await p.screenshot({ path: path.join(out, `${device}-${String(pc).padStart(3, '0')}.png`), timeout: 120000 });
  }
  const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  console.log('horizontal overflow', o, 'px'); console.log([...new Set(log)].join('\n') || 'console clean');
  await b.close();
})();
