// Return false without advancing simulation time; the caller keeps lastFrame.
export function createFramePacer() {
  let deadline = 0, previousLimit;
  return (now, limit, force = false) => {
    if (limit !== previousLimit) { deadline = 0; previousLimit = limit; }
    if (limit <= 0) { deadline = 0; return true; }
    if (!force && now + .5 < deadline) return false;
    const interval = 1000 / limit;
    const late = deadline > 0 ? Math.max(0, now - deadline) % interval : 0;
    deadline = now + interval - late;
    return true;
  };
}
