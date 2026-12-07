// Sound occlusion for the container yard.
//
// The level already keeps an axis-aligned box for every solid prop, so the cheapest
// believable occlusion is a segment test against those boxes: the more solid boxes a
// sound has to pass through, the darker and quieter it arrives. Distance adds a gentle
// top-end roll-off of its own, which is what makes far gunfire read as "far" instead of
// just "quiet".
//
// One ray per sound event, no per-frame cost, and no allocations in the hot path.

const TALL = 1.1;          // pallets and kerbs are low enough to shoot over
const LOW_HEAD = 1.55;     // boxes that start above head height do not block a chest-level source

export function createAcoustics(boxes) {
  // The caller's obstacle list grows when a match adds cover, so keep the reference.
  function segmentBlocked(ax, ay, az, bx, by, bz, min, max) {
    // Inside an obstacle: do not count it, or standing next to a container would
    // muffle the player's own footsteps.
    if ((ax > min.x && ax < max.x && ay > min.y && ay < max.y && az > min.z && az < max.z)
      || (bx > min.x && bx < max.x && by > min.y && by < max.y && bz > min.z && bz < max.z)) return false;
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    let t0 = 0, t1 = 1, near, far, swap;
    if (Math.abs(dx) < 1e-7) {
      if (ax < min.x || ax > max.x) return false;
    } else {
      near = (min.x - ax) / dx; far = (max.x - ax) / dx;
      if (near > far) { swap = near; near = far; far = swap; }
      if (near > t0) t0 = near;
      if (far < t1) t1 = far;
      if (t0 > t1) return false;
    }
    if (Math.abs(dy) < 1e-7) {
      if (ay < min.y || ay > max.y) return false;
    } else {
      near = (min.y - ay) / dy; far = (max.y - ay) / dy;
      if (near > far) { swap = near; near = far; far = swap; }
      if (near > t0) t0 = near;
      if (far < t1) t1 = far;
      if (t0 > t1) return false;
    }
    if (Math.abs(dz) < 1e-7) {
      if (az < min.z || az > max.z) return false;
    } else {
      near = (min.z - az) / dz; far = (max.z - az) / dz;
      if (near > far) { swap = near; near = far; far = swap; }
      if (near > t0) t0 = near;
      if (far < t1) t1 = far;
      if (t0 > t1) return false;
    }
    return true;
  }

  return function acousticsBetween(from, to) {
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    const distance = Math.hypot(dx, dy, dz);
    let walls = 0;
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i];
      if (!box?.min || !box?.max) continue;
      const height = box.max.y - box.min.y;
      if (height < TALL || box.min.y > LOW_HEAD) continue;
      if (segmentBlocked(from.x, from.y, from.z, to.x, to.y, to.z, box.min, box.max)) walls++;
    }
    // Air absorption alone only removes the top end gradually; each solid wall is a
    // much harder low-pass. Both end up as a cutoff the voice filter can use directly.
    const air = 1 / (1 + distance * .022);
    const cutoff = Math.max(700, Math.min(19000,
      19000 * Math.pow(.38, walls) * (.58 + .42 * air)));
    return {
      walls,
      distance,
      occlusion: Math.min(1, walls * .34),
      cutoff,
      gain: Math.pow(.76, walls),
      send: Math.max(.15, 1 - walls * .38),
    };
  };
}
