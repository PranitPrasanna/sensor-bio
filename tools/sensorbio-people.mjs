// Save the people you want to choose from in Lumi (name + email only) from a Sensor Bio dashboard CSV export.
// Usage: npm run sensorbio:people -- ~/Downloads/daily_summary_report_YYYY-MM-DD.csv
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
const file = process.argv[2];
if (!file) { console.error('Usage: npm run sensorbio:people -- <export.csv>'); process.exit(1); }
const text = readFileSync(file, 'utf8').replace(/^﻿/, '');
const rows = []; let row = [], f = '', q = false;
for (let i = 0; i < text.length; i++) { const c = text[i];
  if (q) { if (c === '"' && text[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; }
  else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; }
  else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; } else f += c; }
if (f || row.length) { row.push(f); rows.push(row); }
const [head, ...body] = rows; const ni = head.findIndex(h => /^name$/i.test(h.trim())), ei = head.findIndex(h => /^e-?mail$/i.test(h.trim()));
if (ni < 0) { console.error('The CSV needs a Name column.'); process.exit(1); }
const people = body.filter(r => r[ni]?.trim()).map(r => ({ name: r[ni].trim(), email: ei >= 0 ? (r[ei] || '').trim() : '' }));
const out = path.resolve(process.env.SENSORBIO_PEOPLE || 'data/sensorbio-people.json');
mkdirSync(path.dirname(out), { recursive: true, mode: 0o700 });
writeFileSync(out, JSON.stringify({ importedAt: new Date().toISOString(), people }, null, 1), { mode: 0o600 });
console.log(`Saved ${people.length} people to ${path.relative(process.cwd(), out)} (names and emails only).`);
