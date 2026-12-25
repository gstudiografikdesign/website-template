// Browser checks of every interaction. Usage: node tests/interact.cjs [url] [group]
const { chromium } = require(process.env.PWMOD || 'playwright');
const [url = 'http://localhost:4173/', only] = process.argv.slice(2);
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
let failed = 0;
const ok = (name, v, info = '') => { if (!v) failed++; console.log(`${v ? 'pass' : 'FAIL'}  ${name}${info !== '' ? `  (${info})` : ''}`); };
const wait = (p, f, a, t = 30000) => p.waitForFunction(f, a, { timeout: t, polling: 100 }).then(() => true, () => false);

async function open(b, query = '', ctx = {}) {
  const c = await b.newContext({ viewport: { width: 1280, height: 720 }, ...ctx }), p = await c.newPage(), errors = [];
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text())); p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(`${url}?debug&quality=low${query}`);
  return { p, errors, close: () => c.close() };
}
const started = (p) => wait(p, () => window.__aether?.getState().started && window.__aether.live.intro >= 1, null, 90000);

const groups = {
  async film(b) {
    const { p, errors, close } = await open(b);
    const seen = []; const t = setInterval(() => p.evaluate(() => window.__aether?.getState().progress).then((v) => v !== undefined && seen.push(v)).catch(() => {}), 60);
    ok('film starts after loading', await started(p)); clearInterval(t);
    ok('progress only moves forward', seen.every((v, i) => !i || v >= seen[i - 1]), `${new Set(seen).size} steps`);
    ok('exactly one h1', (await p.locator('h1').count()) === 1);
    // wheel scrolling drives the timeline, and reverses it exactly
    const snap = () => p.evaluate(() => { const { film, live } = window.__aether; return JSON.stringify([film, live.camera].map((o) => Object.values(o).map((v) => +(+v).toFixed(3)))); });
    await p.evaluate(() => window.__aether.jump(0.3)); await p.waitForTimeout(1200); const a = await snap();
    await p.evaluate(() => window.__aether.jump(0.95)); await p.waitForTimeout(700);
    await p.evaluate(() => window.__aether.jump(0.62)); await p.waitForTimeout(700);
    await p.evaluate(() => window.__aether.jump(0.3)); await p.waitForTimeout(1200);
    ok('timeline is fully reversible', a === (await snap()));
    await p.mouse.move(600, 400); for (let i = 0; i < 6; i++) { await p.mouse.wheel(0, 400); await p.waitForTimeout(80); }
    ok('wheel moves the film', await wait(p, () => window.__aether.film.p > 0.305));
    await p.locator('.rail button').nth(4).click();
    ok('rail jumps to chapter five', await wait(p, () => window.__aether.getState().chapter === 4 && Math.abs(window.__aether.film.p - 0.68) < 0.01 && window.__aether.live.curtain < 0.01));
    await p.locator('.top__menu').click();
    ok('menu opens and takes focus', await wait(p, () => document.querySelector('#menu').contains(document.activeElement)));
    await p.keyboard.press('Escape'); ok('escape closes the menu', await wait(p, () => !window.__aether.getState().menu));
    await p.locator('.top__menu').click(); await p.locator('.menu__list button').nth(5).click();
    ok('menu travels to the next chapter', await wait(p, () => window.__aether.getState().chapter === 5 && Math.abs(window.__aether.film.p - 0.826) < 0.01, null, 40000));
    await p.evaluate(() => window.__aether.jump(1)); await p.getByRole('button', { name: 'Configure your AETHER' }).click(); await wait(p, () => window.__aether.live.configure > 0.99);
    await p.locator('.top__menu').click(); await p.locator('.menu__list button').nth(2).click();
    ok('menu leaves the configurator', await wait(p, () => window.__aether.getState().mode === 'film' && window.__aether.live.configure < 0.01 && Math.abs(window.__aether.film.p - 0.396) < 0.01));
    await p.evaluate(() => document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
    ok('context loss is announced', await wait(p, () => window.__aether.getState().lost));
    ok('no console errors', errors.length === 0, errors.join(' | ').slice(0, 300));
    await close();
  },
  async context(b) {
    const { p, errors, close } = await open(b); await started(p);
    await p.evaluate(() => { window.__x = document.querySelector('.stage canvas').getContext('webgl2').getExtension('WEBGL_lose_context'); window.__x.loseContext(); });
    await p.waitForTimeout(400); await p.evaluate(() => window.__x.restoreContext());
    ok('scene rebuilds after context recovery', await wait(p, () => !window.__aether.getState().lost && window.__aether.getState().ready, null, 60000));
    await p.evaluate(() => window.__aether.jump(1)); await p.waitForTimeout(3000);
    const buf = await p.screenshot({ clip: { x: 500, y: 400, width: 300, height: 120 } });
    ok('recovered scene draws the car', buf.length > 15000, `${buf.length} bytes`);
    ok('no page errors', errors.filter((e) => !/context/i.test(e)).length === 0, errors.join(' | ').slice(0, 300));
    await close();
  },
  async configurator(b) {
    const { p, errors, close } = await open(b); await started(p);
    await p.evaluate(() => window.__aether.jump(1));
    await p.getByRole('button', { name: 'Configure your AETHER' }).click();
    ok('configurator opens', await wait(p, () => window.__aether.live.configure > 0.99));
    const L = () => p.evaluate(() => { const { live, getState } = window.__aether; const s = getState(); return { yaw: live.tYaw, dist: live.tDist, pitch: live.tPitch, lights: live.tLights, inside: live.interior, paint: s.paint, wheel: s.wheel, view: s.view }; });
    let a = await L(); await p.mouse.move(700, 350); await p.mouse.down(); await p.mouse.move(400, 330, { steps: 6 }); await p.mouse.up();
    let c = await L(); ok('drag rotates', Math.abs(c.yaw - a.yaw) > 0.4);
    for (let i = 0; i < 40; i++) await p.mouse.wheel(0, 200); c = await L(); ok('zoom out is limited', c.dist === 10.5, c.dist);
    for (let i = 0; i < 40; i++) await p.mouse.wheel(0, -200); c = await L(); ok('zoom in is limited', c.dist === 5.4, c.dist);
    for (let i = 0; i < 5; i++) { await p.locator('.dock [aria-label="Exterior finish"] [role=radio]').nth(i).click(); if ((await L()).paint !== i) ok(`paint ${i}`, false); }
    ok('five finishes selectable', (await L()).paint === 4);
    await p.locator('.dock [aria-label="Wheel finish"] [role=radio]').nth(2).click(); ok('wheel finish changes', (await L()).wheel === 2);
    await p.getByRole('button', { name: 'Lights' }).click(); await p.waitForTimeout(100); ok('lights toggle', (await L()).lights === 0);
    await p.getByRole('button', { name: 'Interior' }).click(); ok('interior view', await wait(p, () => window.__aether.live.interior > 0.99));
    await p.getByRole('button', { name: 'Exterior', exact: true }).click(); ok('exterior view', await wait(p, () => window.__aether.live.interior < 0.01));
    await p.getByRole('button', { name: 'Reset view' }).click(); c = await L(); ok('reset view', c.dist === 7.2 && c.pitch === 0.12);
    await p.locator('.surface').focus(); a = await L(); await p.keyboard.press('ArrowRight'); ok('keyboard rotates', (await L()).yaw !== a.yaw);
    await p.keyboard.press('Escape'); ok('escape returns to the film', await wait(p, () => window.__aether.live.configure < 0.01));
    ok('no console errors', errors.length === 0, errors.join(' | ').slice(0, 300));
    await close();
  },
  async form(b) {
    const { p, errors, close } = await open(b); await started(p);
    const posts = []; p.on('request', (r) => r.method() === 'POST' && posts.push(r.url()));
    await p.evaluate(() => window.__aether.setState({ form: true }));
    ok('demo mode is stated', await p.getByText('Demo mode.').isVisible());
    await p.getByRole('button', { name: 'Send demo request' }).click();
    ok('empty form shows four errors', (await p.locator('.field__err:not(:empty)').count()) === 4);
    ok('focus moves to the first error', (await p.evaluate(() => document.activeElement.name)) === 'name');
    await p.getByLabel('Full name').fill('Ada Example'); await p.getByLabel('Email').fill('ada@nope'); await p.getByLabel('Country').fill('Germany'); await p.locator('[name=consent]').check();
    await p.getByRole('button', { name: 'Send demo request' }).click(); ok('invalid email is caught', await p.getByText('Please enter a valid email address.').isVisible());
    await p.getByLabel('Email').fill('ada@example.com'); await p.getByRole('button', { name: 'Send demo request' }).click();
    ok('valid form confirms the demo', await p.getByText('Demo complete.').waitFor({ timeout: 5000 }).then(() => true, () => false));
    ok('nothing was sent', posts.length === 0);
    await p.keyboard.press('Escape'); ok('escape closes the dialog', await wait(p, () => !document.querySelector('dialog').open && !window.__aether.getState().form));
    ok('no console errors', errors.length === 0, errors.join(' | ').slice(0, 300));
    await close();
  },
  async modes(b) {
    let s = await open(b, '&nowebgl'); await s.p.waitForSelector('.fallback');
    await s.p.evaluate(async () => { for (const i of document.images) { i.loading = 'eager'; await i.decode().catch(() => {}); } });
    ok('fallback shows seven stills', await s.p.evaluate(() => [...document.images].filter((i) => i.naturalWidth === 1600).length === 7));
    ok('fallback scrolls', await s.p.evaluate(() => { scrollTo(0, 2000); return scrollY > 1000; })); await s.close();
    s = await open(b, '', { reducedMotion: 'reduce' }); ok('reduced motion starts', await started(s.p));
    await s.p.evaluate(() => scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * 0.6));
    ok('reduced motion shows the composed chapter', await wait(s.p, () => Math.abs(window.__aether.film.p - 0.68) < 0.001 && window.__aether.live.curtain === 0)); await s.close();
    for (const w of [320, 390, 768, 1440, 2560]) { s = await open(b, '&nowebgl', { viewport: { width: w, height: 800 } }); await s.p.waitForSelector('.fallback'); const o = await s.p.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(`no overflow at ${w}`, o <= 0, o); await s.close(); }
  },
};
(async () => {
  const b = await chromium.launch({ args: ARGS });
  for (const [k, f] of Object.entries(groups)) if (!only || only.split(',').includes(k)) { console.log(`\n${k}`); try { await f(b); } catch (e) { ok(k, false, String(e).slice(0, 400)); } }
  await b.close(); process.exit(failed ? 1 : 0);
})();
