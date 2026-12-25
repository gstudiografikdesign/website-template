import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/** The preview answers with the same security headers as the host, so the policy is exercised before launch. */
const headers = Object.fromEntries(
  readFileSync(new URL('./public/_headers', import.meta.url), 'utf8').split('/assets/*')[0].split('\n')
    .filter((l) => /^ {2}\S+:/.test(l) && !/Strict-Transport/.test(l)).map((l) => { const i = l.indexOf(':'); return [l.slice(2, i), l.slice(i + 1).trim()]; }),
);

export default defineConfig({
  base: './',
  plugins: [react()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  preview: { headers },
});
