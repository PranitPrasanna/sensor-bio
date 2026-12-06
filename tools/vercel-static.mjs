// Vercel build step: copy only the browser files into public/ (nothing else in the repo is served).
import { mkdir, copyFile, rm } from 'node:fs/promises';
import path from 'node:path';
export const STATIC_FILES = ['index.html', 'styles.css', 'twin.css', 'live.css', 'brand.css', 'calm.css', 'pages.css', 'favicon.svg', 'app.js',
  'src/health.mjs', 'src/twin.mjs', 'src/twin-ui.mjs', 'src/twin3d.mjs', 'src/recovery.mjs', 'src/habits.mjs', 'src/evolution.mjs', 'src/sdk.mjs', 'vendor/three.module.min.js'];
await rm('public', { recursive: true, force: true });
for (const f of STATIC_FILES) { await mkdir(path.join('public', path.dirname(f)), { recursive: true }); await copyFile(f, path.join('public', f)); }
console.log(`Copied ${STATIC_FILES.length} browser files to public/`);
