// Area-weighted normals for our indexed, non-interleaved Float32 sleeve surface.
// Reuse the existing buffers and avoid BufferAttribute/Vector3 calls per triangle.
export function updateSurfaceNormals(surface) {
  const p = surface.positions.array, n = surface.normals.array;
  const index = surface.geometry.index.array;
  n.fill(0);
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
    const cx = p[c] - p[b], cy = p[c + 1] - p[b + 1], cz = p[c + 2] - p[b + 2];
    const ax = p[a] - p[b], ay = p[a + 1] - p[b + 1], az = p[a + 2] - p[b + 2];
    const x = cy * az - cz * ay, y = cz * ax - cx * az, z = cx * ay - cy * ax;
    n[a] += x; n[a + 1] += y; n[a + 2] += z;
    n[b] += x; n[b + 1] += y; n[b + 2] += z;
    n[c] += x; n[c + 1] += y; n[c + 2] += z;
  }
  for (let i = 0; i < n.length; i += 3) {
    const length = Math.sqrt(n[i] ** 2 + n[i + 1] ** 2 + n[i + 2] ** 2) || 1;
    n[i] /= length; n[i + 1] /= length; n[i + 2] /= length;
  }
  surface.normals.needsUpdate = true;
}
