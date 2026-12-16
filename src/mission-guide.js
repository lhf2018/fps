import { Vector3 } from 'three';
import { dockBounds } from './dock-scene.js';

export function createMissionGuide(mission, obstacles) {
  const marker = document.querySelector('#mission-marker');
  const markerText = marker.querySelector('span');
  const map = document.querySelector('#mission-map');
  const canvas = map.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const mapLabel = document.querySelector('#map-toggle-label');
  const projected = new Vector3(), view = new Vector3();
  const heights = [1.22,1.38,.72,.46];
  let data = null, route = [], routeFor = -1, routeX = Infinity, routeZ = Infinity;
  let lastTransform = '';

  function toggleMap(show = map.hidden) {
    map.hidden = !show;
    mapLabel.textContent = show ? '收起路线' : '查看路线';
    routeFor = -1;
  }
  function drawMap(player, yaw) {
    const goal = data.nextPoint;
    if (routeFor !== data.objective || Math.hypot(routeX-player.x,routeZ-player.z) >= .55) {
      route = mission.walkingRoute(player,goal);
      routeFor = data.objective;
      routeX = player.x;
      routeZ = player.z;
    }
    const width = dockBounds.right-dockBounds.left, depth = dockBounds.front-dockBounds.back;
    const scale = Math.min(canvas.width/width,canvas.height/depth);
    ctx.resetTransform();
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.setTransform(scale,0,0,scale,(canvas.width-width*scale)/2-dockBounds.left*scale,
      (canvas.height-depth*scale)/2-dockBounds.back*scale);
    for (const {min,max} of obstacles) {
      if (min.y > 1.7 || max.y < .24) continue;
      ctx.fillStyle = max.y > 2 ? '#516264' : '#34484a';
      ctx.fillRect(min.x,min.z,max.x-min.x,max.z-min.z);
    }
    ctx.fillStyle='#ffd784';ctx.font='1.35px sans-serif';
    if(data.objective===2){
      ctx.fillStyle='#93f7ca';ctx.fillText('提前撤离',data.exit.x,data.exit.z);ctx.fillStyle='#ffd784';
    }
    for(const p of data.side||[]){ctx.fillRect(p.x-.3,p.z-.3,.6,.6);ctx.fillText(p.name,p.x+.5,p.z)}
    ctx.lineWidth = .28;
    ctx.strokeStyle = data.color;
    if (route.length) {
      ctx.beginPath();
      ctx.moveTo(player.x,player.z);
      for (const [x,z] of route) ctx.lineTo(x,z);
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(goal.x,goal.z);
    ctx.rotate(Math.PI/4);
    ctx.fillStyle = '#142326';
    ctx.fillRect(-.55,-.55,1.1,1.1);
    ctx.strokeRect(-.55,-.55,1.1,1.1);
    ctx.restore();
    ctx.save();
    ctx.translate(player.x,player.z);
    ctx.rotate(-yaw);
    ctx.beginPath();
    ctx.moveTo(0,-1); ctx.lineTo(.67,.72); ctx.lineTo(0,.43); ctx.lineTo(-.67,.72);
    ctx.closePath();
    ctx.fillStyle = '#fff'; ctx.fill();
    ctx.restore();
  }

  function track(camera, playing) {
    if (!playing || !data || (data.objective === 3 && data.atObjective)) {
      marker.hidden = true;
      return;
    }
    camera.updateWorldMatrix(true,false);
    projected.copy(data.nextPoint);
    projected.y += heights[data.objective];
    view.copy(projected).applyMatrix4(camera.matrixWorldInverse);
    projected.project(camera);
    const width = innerWidth, height = innerHeight;
    const x = (projected.x*.5+.5)*width, y = (.5-projected.y*.5)*height;
    const visible = view.z < -.02 && x >= 83 && x <= width-83 && y >= 60 && y < height-58;
    let px = x, py = y, label = data.label;
    if (!visible) {
      // Camera-space x remains meaningful for points behind the camera.
      const behind = view.z >= 0;
      if (behind || x < 83 || x > width-83) {
        const right = view.x >= 0;
        px = right ? width-83 : 83;
        py = height*.53;
        label = (behind ? '身后' : right ? '向右' : '向左') + ' · ' + label;
      } else {
        py = y < 60 ? 68 : height-68;
        label = (y < 60 ? '上方' : '下方') + ' · ' + label;
      }
    }
    const transform = 'translate(' + Math.round(px) + 'px,' + Math.round(py) + 'px)';
    if (transform !== lastTransform) { marker.style.transform = transform; lastTransform = transform; }
    if (markerText.textContent !== label) markerText.textContent = label;
    marker.hidden = false;
  }
  return { track, toggleMap,
    reset() { data = null; marker.hidden = true; toggleMap(false); },
    update(snapshot, player, yaw) {
      if (data?.objective !== snapshot.objective) marker.style.setProperty('--signal',snapshot.color);
      data = snapshot;
      if (!map.hidden) drawMap(player,yaw);
    },
  };
}
