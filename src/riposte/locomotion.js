// BenDBSS, MIT; 31ca050d8ce59f4885c01a3237f68cdf186c9b60 src/06ac-loco.js.
const TAU=Math.PI*2, clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),lerp=(a,b,t)=>a+(b-a)*t,hyp=Math.hypot;
export function locoFamSel(F, th, s) {
  const n = F.length;
  let i = 0; while (i < n && F[i].a <= th) i++;
  const A = F[(i - 1 + n) % n], B = F[i % n];
  let span = B.a - A.a, d = th - A.a;
  if (span <= 0) span += TAU; if (d < 0) d += TAU;
  const t = clamp(d / span, 0, 1);
  s.A = A.c; s.B = B.c; s.t = t; s.v = lerp(A.c.v, B.c.v, t); s.cyc = lerp(A.c.cyc, B.c.cyc, t); s.k = hyp(lerp(A.ux, B.ux, t), lerp(A.uz, B.uz, t)); s.ty = lerp(A.c.ty, B.c.ty, t);
  return s;
}
