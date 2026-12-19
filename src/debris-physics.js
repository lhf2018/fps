import { Box3, Ray, Vector3 } from 'three';

// The solver works in world space. Burst pools can keep their local coordinates.
export function createDebrisPhysics(obstacles, floorY,belowDeck) {
  const ray = new Ray(), expanded = new Box3(), sweep = new Box3();
  const start = new Vector3(), end = new Vector3(), point = new Vector3();
  const normal = new Vector3(), face = new Vector3(), origin = new Vector3();
  const skin = .0003;

  function nearestFace(box, p) {
    let distance = Infinity;
    for (const axis of ['x', 'y', 'z']) {
      const lower = Math.abs(p[axis] - box.min[axis]), upper = Math.abs(box.max[axis] - p[axis]);
      if (Math.min(lower, upper) < distance) {
        distance = Math.min(lower, upper);
        face.set(0, 0, 0);
        face[axis] = lower < upper ? -1 : 1;
      }
    }
    return distance;
  }

  return function advance(position, velocity, radius, dt, bounce, offset = origin) {
    start.copy(position).add(offset);
    velocity.y -= 9.81 * dt;
    let remaining = dt, supported = false;
    for (let contact = 0; contact < 4 && remaining > .000001; contact++) {
      const speed = velocity.length();
      if (speed < .00001) break;
      const travel = remaining * speed;
      ray.origin.copy(start);
      ray.direction.copy(velocity).multiplyScalar(1 / speed);
      end.copy(start).addScaledVector(velocity, remaining);
      sweep.makeEmpty().expandByPoint(start).expandByPoint(end).expandByScalar(radius);
      let nearest = Infinity, penetration = 0;
      if (end.y <= floorY + radius && velocity.y < 0 && !belowDeck?.(end.x,end.z)) {
        nearest = Math.max(0, (floorY + radius - start.y) / ray.direction.y);
        penetration = Math.max(0, floorY + radius - start.y);
        normal.set(0, 1, 0);
      }
      for (const obstacle of obstacles) {
        if (!sweep.intersectsBox(obstacle)) continue;
        expanded.copy(obstacle).expandByScalar(radius);
        const inside = expanded.containsPoint(start);
        if (inside) point.copy(start);
        else if (!ray.intersectBox(expanded, point)) continue;
        const distance = inside ? 0 : start.distanceTo(point);
        if (distance > travel || distance >= nearest) continue;
        const depth = nearestFace(expanded, point);
        nearest = distance;
        penetration = inside ? depth : 0;
        normal.copy(face);
      }
      if (nearest > travel) {
        start.copy(end);
        break;
      }
      start.addScaledVector(ray.direction, nearest).addScaledVector(normal, penetration + skin);
      remaining -= nearest / speed;
      const incoming = velocity.dot(normal);
      if (incoming >= 0) continue;
      velocity.addScaledVector(normal, -incoming);
      const rebound = -incoming * bounce;
      supported = normal.y > .5 && rebound < .24;
      velocity.multiplyScalar(supported ? Math.exp(-8 * dt) : .78);
      if (!supported) velocity.addScaledVector(normal, rebound);
      if (supported && velocity.lengthSq() < .018) velocity.set(0, 0, 0);
    }
    position.copy(start).sub(offset);
    return supported && velocity.lengthSq() === 0;
  };
}
