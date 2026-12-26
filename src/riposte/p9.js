import {satinFinish} from '../satin-finish.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
// Adapted from Riposte: Frontline, BenDBSS (MIT).
// Revision 31ca050d8ce59f4885c01a3237f68cdf186c9b60; see public/credits/riposte-frontline/LICENSE.
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

const hyp=Math.hypot, V3=THREE.Vector3;
const G_BOX=new THREE.BoxGeometry(1,1,1), G_CYL=new THREE.CylinderGeometry(1,1,1,20);
function part(parent,geo,mat,x,y,z,sx=1,sy=1,sz=1,rx=0,ry=0,rz=0){const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.rotation.set(rx,ry,rz);parent.add(m);return m;}
const bx=(p,m,x,y,z,w,h,d,rx,ry,rz)=>part(p,G_BOX,m,x,y,z,w,h,d,rx,ry,rz);
const cz=(p,m,x,y,z,r,len)=>part(p,G_CYL,m,x,y,z,r,len,r,Math.PI/2);
const cy=(p,m,x,y,z,r,len,rx=Math.PI/2,ry=0,rz=0)=>part(p,G_CYL,m,x,y,z,r,len,r,rx,ry,rz);
const rb=(p,m,x,y,z,w,h,d,r=.004,rx=0,ry=0,rz=0)=>part(p,new RoundedBoxGeometry(w,h,d,2,r),m,x,y,z,1,1,1,rx,ry,rz);
const PROF_GEO = new Map();
/* Trace le contour pts sur un chemin (forme ou trou), coins arrondis par des courbes de Bézier quadratiques */
function profTrace(s, pts, rc) {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const P = pts[(i + n - 1) % n], V = pts[i], N = pts[(i + 1) % n], r0 = V.length > 2 ? V[2] : rc;
    const a = hyp(P[0] - V[0], P[1] - V[1]) || 1e-9, b = hyp(N[0] - V[0], N[1] - V[1]) || 1e-9, r = Math.min(r0, a * 0.5, b * 0.5);
    if (r < 1e-5) { if (i) s.lineTo(V[0], V[1]); else s.moveTo(V[0], V[1]); continue; }
    const sx = V[0] + (P[0] - V[0]) * r / a, sy = V[1] + (P[1] - V[1]) * r / a;
    if (i) s.lineTo(sx, sy); else s.moveTo(sx, sy);
    s.quadraticCurveTo(V[0], V[1], V[0] + (N[0] - V[0]) * r / b, V[1] + (N[1] - V[1]) * r / b);
  }
  s.closePath();
}
/* Géométrie d'un profil extrudé sur la largeur w (centrée en x = 0), arêtes arrondies de rayon r ; holes : contours évidés */
function profGeo(pts, w, r, rc, holes) {
  const k = JSON.stringify([pts, w, r, rc, holes]);
  let geo = PROF_GEO.get(k); if (geo) return geo;
  const sh = new THREE.Shape(); profTrace(sh, pts, rc);
  if (holes) for (const h of holes) { const hp = new THREE.Path(); profTrace(hp, h, rc); sh.holes.push(hp); }
  r = Math.min(r, w * 0.45);
  const depth = Math.max(w - 2 * r, 0.0006);
  geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: r > 0.0003, bevelThickness: r, bevelSize: r, bevelOffset: -r, bevelSegments: 2, curveSegments: 4, steps: 1 });
  geo.translate(0, 0, -depth / 2); geo.rotateY(-Math.PI / 2); // forme (x, y) du profil → (z, y) de l'arme, épaisseur selon x
  // coordonnées de texture : plaquage plan selon la face dominante, une répétition tous les ~11 cm (comme les boîtes arrondies)
  const P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv;
  for (let i = 0; i < P.count; i++) {
    const nx = Math.abs(N.getX(i)), ny = Math.abs(N.getY(i)), nz = Math.abs(N.getZ(i));
    if (nx >= ny && nx >= nz) U.setXY(i, P.getZ(i) * 9, P.getY(i) * 9); else if (ny >= nz) U.setXY(i, P.getX(i) * 9, P.getZ(i) * 9); else U.setXY(i, P.getX(i) * 9, P.getY(i) * 9);
  }
  geo.userData.low = { pts, w, rc, holes };
  PROF_GEO.set(k, geo); return geo;
}
/* Version allégée d'un profil (armes vues de loin, ombres) : même contour, sans arêtes adoucies, coins en biseau simple */
function profLow(geo) {
  const L = geo.userData.low, k = 'low' + JSON.stringify(L);
  let g = PROF_GEO.get(k); if (g) return g;
  const sh = new THREE.Shape(); profTrace(sh, L.pts, Math.min(L.rc, 0.004));
  if (L.holes) for (const h of L.holes) { const hp = new THREE.Path(); profTrace(hp, h, 0); sh.holes.push(hp); }
  g = new THREE.ExtrudeGeometry(sh, { depth: L.w, bevelEnabled: false, curveSegments: 1, steps: 1 });
  g.translate(0, 0, -L.w / 2); g.rotateY(-Math.PI / 2);
  PROF_GEO.set(k, g); return g;
}
/* Pièce en profil : pts [[z, y], ...], largeur w, centre x, arrondi des arêtes r, arrondi des coins du profil rc */
function prof(p, mat, pts, w, x = 0, r = 0.003, rc = 0.004, holes = null) { return part(p, profGeo(pts, w, r, rc, holes), mat, x, 0, 0, 1, 1, 1); }

/* Haut d'un contour de profil, au-dessus de y : le contour est tracé et arrondi comme le fait profTrace, puis coupé. Pour une pièce qui épouse
   le haut d'une autre (pont d'un capot entre ses deux flancs) */
function profAbove(pts, rc, y) {
  const sh = new THREE.Shape(); profTrace(sh, pts, rc);
  const P = sh.getPoints(6).filter((q, i, a) => !i || q.distanceTo(a[i - 1]) > 1e-6), out = [];
  if (P.length > 1 && P[0].distanceTo(P[P.length - 1]) < 1e-6) P.pop();
  for (let i = 0; i < P.length; i++) {
    const A = P[i], B = P[(i + 1) % P.length];
    if (A.y >= y) out.push([A.x, A.y, 0]);
    if (A.y >= y !== B.y >= y) out.push([A.x + (B.x - A.x) * (y - A.y) / (B.y - A.y), y, 0]);
  }
  return out;
}

/* Pontet : anneau en D sous le boîtier, de zF (avant) à zR (arrière), du dessus yTop (noyé dans le boîtier) au dessous yBot,
   épais de th ; la détente passe dans le vide. Le dessus du vide est yTop - hTop (le dessous du boîtier). */
function guard(p, mat, zF, zR, yTop, yBot, th, hTop = 0.006, w = 0.006) {
  const rr = Math.min(0.014, Math.abs(yTop - yBot) * 0.45), ri = Math.max(0.001, rr - th);
  const outer = [[zF, yTop, 0], [zF, yBot, rr], [zR, yBot, rr], [zR, yTop, 0]];
  const hole = [[zF + th, yTop - hTop, 0.001], [zF + th, yBot + th, ri], [zR - th, yBot + th, ri], [zR - th, yTop - hTop, 0.001]];
  return prof(p, mat, outer, w, 0, Math.min(0.0015, w * 0.3), 0.002, [hole]);
}

/* Cône ou tube orienté selon z : rFront (côté -z, vers la bouche) et rRear (côté +z, vers l'épaule), longueur len */
const CONE_GEO = new Map();
function cone(p, mat, x, y, z, rFront, rRear, len, seg = 20, open = false) {
  const k = rRear + '|' + rFront + '|' + seg + '|' + open;
  let geo = CONE_GEO.get(k); if (!geo) { geo = new THREE.CylinderGeometry(rRear, rFront, 1, seg, 1, open); CONE_GEO.set(k, geo); }
  return part(p, geo, mat, x, y, z, 1, len, 1, Math.PI / 2, 0, 0); // le haut du cylindre (rRear) regarde vers +z
}

/* Pièce de section constante le long du canon : contour pts [[x, y], ...] (vu de face, un troisième nombre arrondit ce coin), de z0 (avant)
   à z1, arêtes adoucies r ; o.holes : contours évidés (fenêtre d'une optique), o.rc : arrondi des coins par défaut, o.seg : points par coin
   arrondi, o.bev : segments des arêtes adoucies */
const SEC_GEO = new Map();
function zSection(p, mat, pts, z0, z1, r = 0.001, o = {}) {
  const holes = o.holes || null, rc = o.rc != null ? o.rc : 0.0015, seg = o.seg || 3, bev = o.bev || 1;
  const k = JSON.stringify([pts, z1 - z0, r, holes, rc, seg, bev]);
  let geo = SEC_GEO.get(k);
  if (!geo) {
    const sh = new THREE.Shape(); profTrace(sh, pts, rc);
    if (holes) for (const h of holes) { const hp = new THREE.Path(); profTrace(hp, h, rc); sh.holes.push(hp); }
    const depth = Math.max(z1 - z0 - 2 * r, 0.0005);
    geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelOffset: -r, bevelSegments: bev, curveSegments: seg, steps: 1 });
    geo.translate(0, 0, -depth / 2);
    const P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv; // plaquage plan, comme profGeo
    for (let i = 0; i < P.count; i++) {
      const nx = Math.abs(N.getX(i)), ny = Math.abs(N.getY(i)), nz = Math.abs(N.getZ(i));
      if (nx >= ny && nx >= nz) U.setXY(i, P.getZ(i) * 9, P.getY(i) * 9); else if (ny >= nz) U.setXY(i, P.getX(i) * 9, P.getZ(i) * 9); else U.setXY(i, P.getX(i) * 9, P.getY(i) * 9);
    }
    geo.userData.sec = { pts, holes, rc, depth: z1 - z0 };
    SEC_GEO.set(k, geo);
  }
  return part(p, geo, mat, 0, 0, (z0 + z1) / 2, 1, 1, 1);
}
function buildP9(c) {
  const { g, M, info } = c, B = M.blued, F = M.polyM, K = M.rubber, sx2 = [-1, 1], dotG = new THREE.SphereGeometry(1, 6, 4);
  const S = 0.000129, P = (x, y, r) => { const q = [0.012 + (x - 1406) * S, -0.008 - (y - 560) * S]; if (r !== undefined) q.push(r); return q; };
  const Pz = (x) => P(x, 0)[0], Py = (y) => P(0, y)[1];
  // grain fin (carcasse, plaquettes) : coordonnées de texture resserrées (la géométrie, partagée, est copiée)
  const fine = (m, k) => { m.geometry = m.geometry.clone(); const uv = m.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * k, uv.getY(i) * k); return m; };
  const by = Py(232), yT = Py(147), yB = Py(335), yS = Py(200), w = 0.031;

  // ----- glissière (recule au tir) -----
  const sl = new THREE.Group(); g.add(sl); info.slide = sl; info.slideTravel = 0.034;
  // flancs (de la base des pans coupés au bas), nez biseauté en bas, arrière fuyant ; méplat avant plus étroit en bas
  prof(sl, B, [P(188, 200, 0.001), P(1588, 200, 0.001), P(1615, 335, 0.0015), P(985, 335, 0.001), P(985, 300, 0.001), P(203, 300, 0.002), P(188, 285, 0.001)], w, 0, 0.0012, 0.001);
  prof(sl, B, [P(203, 300, 0.001), P(985, 300, 0.001), P(985, 335, 0.001), P(212, 335, 0.002), P(203, 326, 0.001)], w - 0.003, 0, 0.001, 0.001);
  prof(sl, B, [P(975, 205, 0.001), P(985, 225, 0.001), P(985, 278, 0.001), P(975, 296, 0.001)], w + 0.0004, 0, 0.0003, 0.001); // bout biseauté du méplat
  // dessus à pans coupés (section en trapèze), de l'avant à l'arrière
  zSection(sl, B, [[-w / 2, yS], [w / 2, yS], [w / 2 - 0.0068, yT], [-w / 2 + 0.0068, yT]], Pz(196), Pz(1578), 0.0008);
  // fenêtre d'éjection sur le dessus, à droite : creux sombre et canon (son dessus) dans l'ouverture
  bx(sl, K, 0.0045, yT - 0.0021, Pz(868), 0.015, 0.0045, Pz(965) - Pz(770));
  cz(sl, M.metal, 0, by, Pz(868), 0.0102, Pz(960) - Pz(776));
  // cannelures arrière inclinées (le haut vers l'avant), sur les deux flancs
  for (let k = 0; k < 8; k++) { const q = P(1290 + k * 40, 272); for (const sx of sx2) bx(sl, K, sx * (w / 2 + 0.0002), q[1], q[0], 0.0012, 0.0158, 0.0018, -0.38); }
  // hausse à cran (deux points blancs) et guidon (point blanc), rien si une optique les remplace
  if (!c.optic) {
    rb(sl, K, 0, yT+.00015, Pz(1456), .019,.0012,.011,.00045);
    for (const sx of sx2) {
      prof(sl, B, [P(1424,149),P(1434,120),P(1486,120),P(1486,149)],.0077,sx*.0061,.00038,.0005);
      cz(sl,K,sx*.0059,Py(133),Pz(1487),.00144,.00058);
      cz(sl,M.dotW,sx*.0059,Py(133),Pz(1490),.00105,.00035);
    }
    prof(sl, B, [P(262, 149), P(266, 118, 0.0008), P(299, 118, 0.0008), P(320, 149)], 0.0036, 0, 0.0005, 0.001);
    part(sl, dotG, M.dotW, 0, Py(131), Pz(312), 0.0011, 0.0011, 0.0004);
  }

  // Break up the flat top with a recessed plate, hairline grooves and two sockets.
  rb(sl,K,0,yT+.00015,Pz(1170),.0157,.0006,.043,.00028);
  rb(sl,B,0,yT+.00048,Pz(1170),.0149,.00064,.042,.00028);
  for (const side of sx2) {
    const x=side*.0044;
    cy(sl,M.metal,x,yT+.00085,Pz(1260),.00175,.0003,0);
    cy(sl,K,x,yT+.00104,Pz(1260),.00108,.00025,0);
    for(let i=0;i<5;i++) {
      rb(sl,K,side*.0155,Py(254),Pz(320+i*40),.00078,.011,.00135,.00032,-.34);
    }
  }
  for (let i=-3;i<=3;i++) bx(sl,K,i*.00162,yT+.00008,Pz(529),.00046,.00022,.047);
  // Shallow relief on the camera-facing end of the slide.
  rb(sl,K,0,Py(269),Pz(1608),.019,.012,.0028,.001,-.19);
  for (let j=0;j<3;j++) rb(sl,B,0,Py(247+j*22),Pz(1621+j*4),.015,.001,.001,.00035);
  for(const side of sx2) {
    cz(sl,B,side*.012,Py(271),Pz(1607),.00187,.0016);
    cz(sl,K,side*.012,Py(271),Pz(1614),.00105,.00058);
  }
  // ----- canon fixe : couronne et âme au ras du nez -----
  cz(g, M.metal, 0, by, Pz(188) + 0.006, 0.0068, 0.012);
  cz(g, K, 0, by, Pz(188) - 0.0001, 0.0046, 0.0006);

  // ----- carcasse polymère -----
  // cache-poussière, corps, queue de castor, poignée inclinée (dos et devant), bas de la poignée ; le haut du pontet est un creux
  fine(prof(g, F, [P(205, 336, 0.002), P(1612, 345, 0.001), P(1645, 372, 0.004), P(1658, 430, 0.006), P(1652, 478, 0.004), P(1600, 500, 0.006), P(1530, 535, 0.008), P(1512, 585, 0.008),
    P(1532, 660, 0.006), P(1573, 750, 0.01), P(1617, 870, 0.01), P(1650, 990, 0.008), P(1666, 1100, 0.004), P(1662, 1146, 0.002), P(1595, 1150, 0.002), P(1590, 1102, 0.001),
    P(1242, 1102, 0.002), P(1219, 990, 0.006), P(1188, 870, 0.008), P(1153, 750, 0.008), P(1130, 690, 0.006), P(1100, 676, 0.004), P(1060, 667, 0.004), P(1000, 660, 0.002),
    P(1023, 650, 0.004), P(1046, 635, 0.006), P(1061, 620, 0.006), P(1070, 605, 0.006), P(1076, 580, 0.008), P(1076, 545, 0.008), P(1069, 515, 0.006), P(1057, 485, 0.006), P(1038, 470, 0.004),
    P(1018, 462, 0.002), P(702, 462, 0.002), P(600, 442, 0.002), P(212, 441, 0.004), P(204, 428, 0.002)], 0.03, 0, 0.0025, 0.002), 2.5);
  // rainures d'accessoires du cache-poussière, sur les deux flancs
  for (const sx of sx2) {
    bx(g, K, sx * 0.0151, Py(374), (Pz(250) + Pz(700)) / 2, 0.0012, 0.0006, Pz(700) - Pz(250));
    rb(g, K, sx * 0.0151, Py(394), (Pz(256) + Pz(700)) / 2, 0.0012, 0.0024, Pz(700) - Pz(256), 0.0005);
  }
  // pontet mince : devant incliné (strié), dessous, rejoint la carcasse derrière
  fine(prof(g, F, [P(598, 441, 0.001), P(611, 470, 0.003), P(631, 530, 0.004), P(642, 590, 0.004), P(662, 650, 0.006), P(676, 674, 0.006), P(705, 688, 0.004), P(840, 691, 0.004),
    P(980, 685, 0.004), P(1040, 676, 0.002), P(1040, 662, 0.001), P(980, 660, 0.003), P(732, 659, 0.004), P(714, 647, 0.004), P(698, 605, 0.004), P(684, 560, 0.004), P(674, 505, 0.004),
    P(682, 480, 0.004), P(702, 462, 0.002), P(705, 441, 0.001)], 0.0095, 0, 0.0018, 0.002), 2.5);
  for (let k = 0; k < 8; k++) { const q = P(634 + k * 2.2, 552 + k * 12.5); bx(g, K, 0, q[1], q[0] - 0.0004, 0.009, 0.0007, 0.0012, -0.2); }
  // détente incurvée, palette de déverrouillage du chargeur derrière le pontet
  prof(g, B, [P(916, 456), P(918, 470, 0.002), P(944, 500, 0.006), P(967, 530, 0.006), P(977, 560, 0.006), P(977, 590, 0.006), P(966, 620, 0.006), P(944, 650, 0.004), P(938, 659, 0.001),
    P(952, 659, 0.002), P(971, 650, 0.004), P(1000, 620, 0.006), P(1013, 590, 0.006), P(1016, 560, 0.006), P(1009, 530, 0.006), P(993, 500, 0.006), P(978, 470, 0.002), P(977, 456)], 0.0062, 0, 0.0012, 0.0015);
  prof(g, F, [P(1040, 640, 0.002), P(1088, 646, 0.003), P(1094, 676, 0.003), P(1046, 678, 0.002)], 0.016, 0, 0.002, 0.002);
  // arrêtoir de glissière (gauche) : axe et long levier jusqu'à sa palette
  prof(g, B, [P(822, 372, 0.008), P(860, 356, 0.006), P(985, 362, 0.004), P(1000, 356, 0.003), P(1090, 352, 0.006), P(1146, 362, 0.008), P(1150, 405, 0.008), P(1100, 418, 0.006),
    P(1000, 410, 0.004), P(880, 412, 0.006), P(828, 402, 0.008)], 0.0024, -0.0161, 0.0007, 0.002);
  cy(g, M.metal, -0.0175, Py(385), Pz(850), 0.0027, 0.0012, 0, 0, Math.PI / 2);
  // levier de sûreté-désarmeur (gauche), repère rouge derrière
  prof(g, B, [P(1300, 368, 0.008), P(1380, 357, 0.008), P(1462, 362, 0.006), P(1504, 374, 0.004), P(1508, 390, 0.004), P(1490, 404, 0.006), P(1420, 416, 0.008), P(1330, 424, 0.008), P(1302, 410, 0.008)],
    0.0034, -0.0167, 0.0012, 0.003);
  { const q = P(1497, 405); part(g, dotG, M.dot, -0.0152, q[1], q[0], 0.0003, 0.0011, 0.0011); }
  for (let j=0;j<6;j++) rb(g,K,-.01843,Py(388),Pz(1345+j*20),.00072,.0046,.0009,.0003,-.16);
  for(const z of [1190,1540]) {
    cy(g,B,-.0151,Py(436),Pz(z),.00225,.00085,0,0,Math.PI/2);
    cy(g,K,-.01558,Py(436),Pz(z),.00126,.0003,0,0,Math.PI/2);
  }
  // chien à ergot, derrière la glissière
  prof(g, B, [P(1614, 346), P(1622, 328, 0.002), P(1640, 300, 0.004), P(1664, 290, 0.004), P(1692, 296, 0.004), P(1726, 318, 0.003), P(1746, 340, 0.002), P(1748, 352, 0.001),
    P(1734, 356, 0.002), P(1700, 346, 0.004), P(1664, 360, 0.004), P(1642, 378, 0.002), P(1618, 372)], 0.0085, 0, 0.0012, 0.002);
  // poignée : plaquette grenue sur chaque flanc (grain fin), cartouche lisse, crans du devant et du dos, trou de dragonne
  fine(prof(g, M.grip, [P(1138, 520, 0.006), P(1162, 492, 0.006), P(1390, 494, 0.008), P(1446, 522, 0.008), P(1498, 700, 0.01), P(1542, 900, 0.01), P(1575, 1030, 0.006),
    P(1540, 1052, 0.006), P(1300, 1046, 0.01), P(1256, 1012, 0.006), P(1238, 900, 0.008), P(1190, 700, 0.008)], 0.0316, 0, 0.0012, 0.003), 3);
  fine(prof(g, F, [P(1290, 905, 0.005), P(1520, 905, 0.005), P(1522, 990, 0.005), P(1292, 990, 0.005)], 0.0322, 0, 0.0008, 0.005), 2.5);
  for (let k = 0; k < 22; k++) {
    const t = k / 21, yf = 722 + t * 288, xf = 1142 + (yf - 720) * 0.27, q = P(xf - 2, yf);
    bx(g, K, 0, q[1], q[0], 0.0262, 0.0018, 0.0018, -0.3 + Math.PI / 4);
  }
  for (let k = 0; k < 26; k++) {
    const t = k / 25, yb = 688 + t * 362, xb = 1546 + (yb - 690) * 0.322, q = P(xb + 2, yb);
    bx(g, K, 0, q[1], q[0], 0.0262, 0.0018, 0.0018, -0.3 + Math.PI / 4);
  }
  { const q = P(1601, 1076); cy(g, K, 0, q[1], q[0], 0.0022, 0.0305, 0, 0, Math.PI / 2); }

  // ----- chargeur : corps dans la poignée (incliné comme elle), talon plat à lèvre avant ; étendu : plus long -----
  const ma = 0.291, mc = P(1392, 800);
  info.magHome.set(0, 0, 0);
  info.buildMag = (parent, ext) => {
    const ex = (ext - 1) * 0.1, t = new THREE.Group(); t.position.set(0, mc[1], mc[0]); t.rotation.x = -ma; parent.add(t);
    rb(t, M.metal, 0, -ex / 2, 0, 0.0245, 0.08 + ex, 0.039, 0.003);
    for (let k = 0; k < 4; k++) part(t, dotG, M.dotW, 0, -0.006 - k * 0.011 - ex / 2, 0.0198, 0.0012, 0.0012, 0.0004);
    const b = P(1407, 1126), lp = P(1232, 1112);
    rb(parent, F, 0, b[1] - ex * Math.cos(ma), b[0] + ex * Math.sin(ma), 0.0292, 0.0062, Pz(1590) - Pz(1226), 0.002);
    rb(parent, F, 0, lp[1] - ex * Math.cos(ma), lp[0] + ex * Math.sin(ma), 0.027, 0.004, 0.0035, 0.0012);
  };
  info.magAxis = new V3(0, -Math.cos(ma), Math.sin(ma)); info.magGrip = new V3(0, Py(1126), Pz(1407));
  info.gripR.set(0, -0.05, 0.015); info.gripL.set(-0.02, -0.06, 0.005);

  // ----- visée, montages, bouche, éjection -----
  info.sightY = Py(120); info.adsZ = 0.41 + Pz(1478); // ligne de mire au sommet du guidon et des oreilles de la hausse, l'œil à 41 cm d'elle
  info.mount.optic = { y: yT, z: Pz(1250), len: 0.07, D: 0.4, slide: sl }; // sur le dessus, derrière la fenêtre d'éjection
  info.mount.muzzle = { x: 0, y: by, z: Pz(188), r: 0.0068 };
  info.mount.side = { x: 0, y: Py(441) + 0.0018, z: Pz(460), under: true }; // pointeur laser sous le cache-poussière (son dessus 2 mm sous y)
  info.muzzle.position.set(0, by, Pz(188) - 0.001); info.eject.position.set(0.012, yT, Pz(868));
  // formes de prise des mains : poignée (son angle), carcasse, glissière, pontet ; détente pour l'index (replié, comme sur la vraie arme)
  const gc = P(1406, 900);
  info.gripDef = {
    R: [{ c: [0, gc[1], gc[0]], h: [0.0158, 0.052, 0.0265], r: 0.008, rx: -ma }, { c: [0, Py(400), (Pz(205) + Pz(600)) / 2], h: [0.015, 0.0055, (Pz(600) - Pz(205)) / 2], r: 0.003 },
      { c: [0, Py(400), Pz(1300)], h: [0.015, 0.0075, 0.03], r: 0.004 }, { c: [0, (yT + yB) / 2, (Pz(188) + Pz(1615)) / 2], h: [w / 2, (yT - yB) / 2, (Pz(1615) - Pz(188)) / 2], r: 0.003 },
      { c: [0, Py(686), Pz(850)], h: [0.0048, 0.0028, 0.017], r: 0.002 }, { c: [0, Py(560), Pz(650)], h: [0.0048, 0.0125, 0.0025], r: 0.002, rx: -0.24 }],
  };
  info.gripDef.L = info.gripDef.R;
  // face avant de la détente à x 977 : l'axe du doigt (rayon du gant 8 mm) juste devant. La lame elle-même n'est pas une forme de
  // prise : la phalange du milieu, qui la contourne par le flanc, s'y heurtait et le doigt restait 4 mm devant
  info.trigDef = { at: [0.004, -0.008, Pz(977) - 0.0085], xTip: -0.003, guard: [] };
}
export function createP9(tactical=false){
 const g=new THREE.Group(), frame=new THREE.MeshStandardMaterial({color:tactical?0x8a7a58:0x2a2d2b,roughness:.8});
 const M={blued:new THREE.MeshStandardMaterial({color:0x272e32,metalness:.75,roughness:.34}),polyM:frame,rubber:new THREE.MeshStandardMaterial({color:0x131818,roughness:.9}),metal:new THREE.MeshStandardMaterial({color:0x7e8587,metalness:.85,roughness:.28}),grip:frame,dot:new THREE.MeshBasicMaterial({color:0xdd3830}),dotW:new THREE.MeshBasicMaterial({color:0xe5ebd2})};
 M.blued.roughnessMap = M.metal.roughnessMap = satinFinish();
 M.blued.roughness = .52;
 M.blued.color.set(0x353c42);
 frame.bumpMap = satinFinish();
 frame.bumpScale = .00012;
 const info={magHome:new THREE.Vector3(),gripR:new THREE.Vector3(),gripL:new THREE.Vector3(),mount:{},muzzle:new THREE.Object3D(),eject:new THREE.Object3D()};
 buildP9({g,M,info,optic:tactical});
 g.name='body';info.slide.name='slide';
 const source=new THREE.Group();source.add(g);
 const magazine=new THREE.Group();magazine.name='magazine';info.buildMag(magazine,1);source.add(magazine);
 const optic=new THREE.Group();optic.name='p9-tactical';
 rb(optic,M.blued,0,.063,.001,.03,.008,.033,.002);
 zSection(optic,M.blued,[[-.015,.064],[.015,.064],[.015,.088],[-.015,.088]],-.012,.007,.001,{holes:[[[-.011,.068],[.011,.068],[.011,.084],[-.011,.084]]]});
 const glass=new THREE.Mesh(new THREE.PlaneGeometry(.022,.016),new THREE.MeshBasicMaterial({color:0x79bab0,transparent:true,opacity:.22,side:THREE.DoubleSide,forceSinglePass:true}));glass.position.set(0,.076,.002);optic.add(glass);
 optic.visible=tactical;info.slide.add(optic);
 source.userData={gripR:info.gripR.toArray(),gripL:info.gripL.toArray(),sight:[0,tactical?.078:info.sightY,.005],muzzle:info.muzzle.position.toArray(),mag:info.magGrip.toArray(),gripDef:info.gripDef,parts:['slide','magazine'],p9:true};
 // Batch rigid finishes separately; keep slide, magazine and optic articulated.
 for(const group of [g,info.slide,magazine]){
   const batches=new Map();
   for(const mesh of group.children.slice()){
     if(!mesh.isMesh)continue;mesh.updateMatrix();
     const geometry=(mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry.clone()).applyMatrix4(mesh.matrix);
     const list=batches.get(mesh.material)??[];list.push(geometry);batches.set(mesh.material,list);group.remove(mesh);
   }
   for(const [material,geometries] of batches){group.add(new THREE.Mesh(mergeGeometries(geometries),material));geometries.forEach(g=>g.dispose());}
 }
 source.userData.gripDef.L=[...info.gripDef.R,{a:[.022,-.025,.012],b:[.024,-.085,.020],r:.018}];
 return source;
}
