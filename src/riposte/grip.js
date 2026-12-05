// Adapted from Riposte: Frontline, BenDBSS (MIT).
// Revision 31ca050d8ce59f4885c01a3237f68cdf186c9b60; see public/credits/riposte-frontline/LICENSE.
import * as THREE from 'three';
const V3=THREE.Vector3, clamp=THREE.MathUtils.clamp;
export function gripShape(o) { // { c, h (demi-côtés), r (arrondi), rx : inclinaison autour de x } ou { a, b, r } (capsule)
  if (o.a) return { cap: true, a: new V3(...o.a), b: new V3(...o.b), r: o.r };
  return { c: new V3(...o.c), h: new V3(o.h[0] - o.r, o.h[1] - o.r, o.h[2] - o.r), r: o.r, qi: new THREE.Quaternion().setFromAxisAngle(new V3(1, 0, 0), -(o.rx || 0)) };
}
/* Appelée des milliers de fois par image (prise des deux mains en vue subjective, mains des soldats) : rien n'y est alloué,
   pas même par Math.hypot (une fonction intégrée qui alloue, contrairement à Math.sqrt) */
const _gp = new V3(), _gsq = new V3();
export function gripSdf(shapes, p) {
  let d = 1e9;
  for (let k = 0; k < shapes.length; k++) {
    const S = shapes[k];
    let e;
    if (S.cap) {
      _gsq.subVectors(S.b, S.a); const t = clamp(_gp.subVectors(p, S.a).dot(_gsq) / Math.max(1e-9, _gsq.lengthSq()), 0, 1);
      e = _gp.copy(S.a).addScaledVector(_gsq, t).distanceTo(p) - S.r;
    } else {
      _gp.subVectors(p, S.c).applyQuaternion(S.qi);
      const qx = Math.abs(_gp.x) - S.h.x, qy = Math.abs(_gp.y) - S.h.y, qz = Math.abs(_gp.z) - S.h.z;
      const ox = qx > 0 ? qx : 0, oy = qy > 0 ? qy : 0, oz = qz > 0 ? qz : 0;
      e = Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - S.r;
    }
    if (e < d) d = e;
  }
  return d;
}
