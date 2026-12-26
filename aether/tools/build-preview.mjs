// One self contained HTML file that opens with a double click, for reviews only. The launch build stays `npm run build`.
// Usage: node tools/build-preview.mjs [output]
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { build } from 'vite';

const HOST = 'https://aether.invalid/'; // never requested, every address below it is answered from the file itself
const tmp = 'dist-preview', out = process.argv[2] ?? 'aether-preview.html';
await build({ base: HOST, logLevel: 'warn', build: { outDir: tmp, emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 4000, rolldownOptions: { output: { codeSplitting: false } } } });

const b64 = (f) => readFileSync(`${tmp}/${f}`).toString('base64');
const TYPE = { glb: 'model/gltf-binary', ktx2: 'image/ktx2', png: 'image/png', jpg: 'image/jpeg', js: 'text/javascript', wasm: 'application/wasm' };
const files = {};
for (const dir of ['models', 'textures', 'basis', 'stills'])
  for (const f of readdirSync(`${tmp}/${dir}`)) files[`${dir}/${f}`] = [TYPE[f.split('.').pop()], b64(`${dir}/${f}`)];

const assets = readdirSync(`${tmp}/assets`), one = (ext) => {
  const hit = assets.filter((f) => f.endsWith(ext) && !f.startsWith('basis'));
  if (hit.length !== 1) throw new Error(`expected one ${ext} file, found ${hit}`);
  return readFileSync(`${tmp}/assets/${hit[0]}`, 'utf8');
};
const safe = (js) => js.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
const css = one('.css').replace(/url\((["']?)https:\/\/aether\.invalid\/(fonts\/[^)"']+)\1\)/g, (_, q, f) => `url(data:font/woff2;base64,${b64(f)})`);
const js = one('.js').replaceAll('import.meta.url', JSON.stringify(HOST));

const prelude = `(() => {
  const files = ${JSON.stringify(files)}, host = ${JSON.stringify(HOST)};
  const real = window.fetch.bind(window), set = HTMLImageElement.prototype.setAttribute;
  const find = (u) => (u.startsWith(host) ? files[u.slice(host.length)] : undefined);
  window.fetch = (input, init) => {
    const f = find(typeof input === 'string' ? input : input.url ?? String(input));
    if (!f) return real(input, init);
    const s = atob(f[1]), bytes = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    return Promise.resolve(new Response(bytes, { headers: { 'content-type': f[0], 'content-length': String(s.length) } }));
  };
  const local = (v) => { const f = find(String(v)); return f ? 'data:' + f[0] + ';base64,' + f[1] : v; };
  HTMLImageElement.prototype.setAttribute = function (k, v) { return set.call(this, k, k === 'src' ? local(v) : v); };
  const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  Object.defineProperty(HTMLImageElement.prototype, 'src', { ...src, set(v) { src.set.call(this, local(v)); } });
})();`;

const html = readFileSync(`${tmp}/index.html`, 'utf8')
  .replace(/\s*<link rel="(preload|modulepreload|stylesheet)"[^>]*>/g, '')
  .replace(/\s*<script type="module"[^>]*><\/script>/g, '')
  .replace(/\s*<meta property="og:image"[^>]*>/, '')
  .replace(/href="[^"]*favicon\.svg"/, () => `href="data:image/svg+xml;base64,${b64('favicon.svg')}"`)
  .replace('</head>', () => `<style>${css}</style>\n</head>`)
  .replace('</body>', () => `<script>${safe(prelude)}</script>\n<script type="module">${safe(js)}</script>\n</body>`);
writeFileSync(out, html);
rmSync(tmp, { recursive: true });
console.log(out, (html.length / 1048576).toFixed(1), 'MB');
