export const sectors = [
  {code:'A', name:'中央通道', x:0, z:-6},
  {code:'B', name:'西侧货道', x:-14, z:-12},
  {code:'C', name:'后场装卸区', x:13, z:-24},
];

export const radius = 3.6;
export const rotationSeconds = 40;

export function createHardpoint() {
  return {index:0, rotatesAt:rotationSeconds, control:'neutral', credit:{blue:0, red:0}};
}

export function updateHardpoint(match, dt) {
  const point = match.hardpoint;
  let start = Math.max(0, match.time - dt);
  // An untimed match has limit = null; Math.min() would coerce it to zero and
  // freeze capture at neutral, so only clamp when a limit actually exists.
  const end = match.limit == null || match.overtime ? match.time : Math.min(match.time, match.limit);
  while (start < end) {
    const sector = sectors[point.index];
    const occupants = match.actors.filter(actor => actor.alive &&
      Math.hypot(actor.x-sector.x, actor.z-sector.z) <= radius);
    const blue = occupants.some(actor => actor.team === 'blue');
    const red = occupants.some(actor => actor.team === 'red');
    point.control = blue && red ? 'contested' : blue ? 'blue' : red ? 'red' : 'neutral';
    const until = Math.min(end, point.rotatesAt);
    if(blue&&red)for(const a of occupants){
      a.stats.contested=(a.stats.contested||0)+until-start;
      if(point.last&&point.last!==a.team)a.stats.denied=(a.stats.denied||0)+until-start;
    }
    if (blue !== red) {
      if(point.last&&point.last!==point.control)for(const a of occupants)a.stats.retakes=(a.stats.retakes||0)+1;
      point.last=point.control;
      const team = point.control;
      const duration = until-start;
      point.credit[team] += duration;
      const points = Math.floor(point.credit[team]+1e-8);
      point.credit[team] = Math.max(0, point.credit[team]-points);
      match.scores[team] = Math.min(match.goal??Infinity, match.scores[team]+points);
      for (const actor of occupants) {
        actor.stats.holdSeconds += duration;
        actor.stats.score += points*10;
      }
    }
    start = until;
    if (until === point.rotatesAt) {
      point.index = (point.index+1)%sectors.length;
      point.rotatesAt += rotationSeconds;
      point.control = 'neutral';point.last=null;
    }
  }
}
