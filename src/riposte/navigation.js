// BenDBSS, MIT; 31ca050d8ce59f4885c01a3237f68cdf186c9b60 src/03-nav.js navLinkClear.
export function navLinkClear(boxes,x0, z0, h0, x1, z1, h1,radius=.30) {
  const top = Math.max(h0, h1), low = Math.min(h0, h1), dx = x1 - x0, dz = z1 - z0;
  for (const c of boxes) {
    if (c.max.y <= top + 0.3 || c.min.y >= low + 1.7) continue;
    let t0 = 0, t1 = 1;
    for (const [o, d, lo, hi] of [[x0, dx, c.min.x-radius, c.max.x+radius], [z0, dz, c.min.z-radius, c.max.z+radius]]) {
      if (Math.abs(d) < 1e-9) { if (o <= lo || o >= hi) { t0 = 2; break; } continue; }
      const u = (lo - o) / d, v = (hi - o) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
    }
    if (t0 < t1) return false;
  }
  return true;
}
