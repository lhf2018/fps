// Finds the longest busy stretches in a V8 CPU profile (from stutter-probe PROFILE=...)
// and prints self/total time per function inside each one.
//   node scripts/profile-burst.mjs profile.json [bursts=3]
import { readFileSync } from 'node:fs';

const [file, count = '3'] = process.argv.slice(2);
const p = JSON.parse(readFileSync(file, 'utf8'));
const byId = new Map(p.nodes.map(n => [n.id, n]));
const parent = new Map();
for (const n of p.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const idle = new Set(p.nodes.filter(n => ['(idle)', '(program)', '(garbage collector)'].includes(n.callFrame.functionName) && n.callFrame.functionName !== '(garbage collector)').map(n => n.id));

let t = p.startTime;
const samples = p.samples.map((id, i) => ({ id, t: (t += p.timeDeltas[i]) }));
// Busy runs: consecutive non-idle samples, tolerating gaps < 2 ms.
const runs = [];
let cur = null;
for (const s of samples) {
  if (idle.has(s.id)) { if (cur && s.t - cur.end > 2000) { runs.push(cur); cur = null; } continue; }
  if (!cur) cur = { start: s.t, end: s.t, list: [] };
  cur.end = s.t; cur.list.push(s);
}
if (cur) runs.push(cur);
runs.sort((a, b) => (b.end - b.start) - (a.end - a.start));

const label = id => { const f = byId.get(id).callFrame; return `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`; };
for (const r of runs.slice(0, +count)) {
  console.log(`\n=== burst ${((r.end - r.start) / 1000).toFixed(1)} ms at +${((r.start - p.startTime) / 1e6).toFixed(2)} s, ${r.list.length} samples`);
  const self = new Map(), total = new Map();
  for (const s of r.list) {
    self.set(s.id, (self.get(s.id) ?? 0) + 1);
    const seen = new Set();
    for (let id = s.id; id != null; id = parent.get(id)) { const k = label(id); if (seen.has(k)) continue; seen.add(k); total.set(k, (total.get(k) ?? 0) + 1); }
  }
  const selfByLabel = new Map();
  for (const [id, n] of self) selfByLabel.set(label(id), (selfByLabel.get(label(id)) ?? 0) + n);
  const pct = n => (100 * n / r.list.length).toFixed(0).padStart(3) + '%';
  console.log(' self:'); for (const [k, n] of [...selfByLabel].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log('  ', pct(n), k);
  console.log(' total:'); for (const [k, n] of [...total].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log('  ', pct(n), k);
}
