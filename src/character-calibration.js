import { Sphere, Vector3 } from 'three';
import { world } from './world-scale.js';

const zones = [
  ['head',0,world.head,.17], ['body',0,world.chest,.24], ['body',0,.94,.23],
  ...[-1,1].flatMap(side => [
    ['shoulder',side*.21,1.40,.12], ['arm',side*.265,1.20,.108],
    ['leg',side*.125,.68,.155], ['leg',side*.135,.43,.14], ['leg',side*.14,.18,.13],
  ]),
];
const sphere = new Sphere(), point = new Vector3();

export function intersectSoldier(ray, limit, x, feet, z, yaw, lower, result) {
  // Reject actors outside the ray corridor before testing individual limbs.
  point.set(x,feet+world.height*.5-lower*.45,z);
  if(ray.distanceSqToPoint(point)>1.05**2) return false;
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
