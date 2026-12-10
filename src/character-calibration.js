import { Sphere, Vector3 } from 'three';
import { world } from './world-scale.js';

// A denser silhouette than a handful of chest spheres: the neck, waist, hands
// and shins are all real surfaces on the soldier model, so a shot that visibly
// lands on the body should register instead of slipping through a gap between
// oversized invisible bubbles.
const zones = [
  ['head',0,world.head,.15], ['head',0,1.66,.11],
  ['body',0,world.chest,.27], ['body',0,1.20,.255], ['body',0,1.00,.23],
  ['body',0,.88,.22],
  ...[-1,1].flatMap(side => [
    ['shoulder',side*.26,world.shoulder,.14],
    ['arm',side*.335,1.38,.12], ['arm',side*.35,1.16,.105], ['arm',side*.35,.98,.09],
    ['leg',side*.17,.76,.16], ['leg',side*.18,.55,.145],
    ['leg',side*.18,.32,.135], ['leg',side*.18,.10,.13],
  ]),
];
const sphere = new Sphere(), point = new Vector3();

export function intersectSoldier(ray, limit, x, feet, z, yaw, lower, result) {
  // Reject actors outside the ray corridor before testing individual limbs.
  point.set(x,feet+world.height*.5-lower*.45,z);
  if(ray.distanceSqToPoint(point)>1.18**2) return false;
  let found = false;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  for (const [zone, lateral, height, radius] of zones) {
    sphere.center.set(x+lateral*cos, feet+height-lower*Math.min(1,height/world.chest), z-lateral*sin);
    sphere.radius = radius;
    if (!ray.intersectSphere(sphere, point)) continue;
    const distance = ray.origin.distanceTo(point);
    if (distance >= limit) continue;
    found = true;
    result.distance = limit = distance;
    result.zone = zone;
    result.point.copy(point);
    result.normal.subVectors(point,sphere.center).normalize();
  }
  return found;
}
