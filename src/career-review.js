import {areas} from './areas.js';
import {period} from './local-records.js';

export function rankName(points=0){
  const index=Math.min(5,Math.floor(Math.max(0,points)/100));
  return ['青铜','白银','黄金','铂金','钻石','大师'][index];
}
export function ratingChange(result,difficulty){
  if(result==='draw')return 0;
  return result==='blue'?({easy:10,normal:18,hard:23,expert:28}[difficulty]??18):-10;
}
export function weekly(date=new Date()){
  const monday=period(date,true);
  const index=Math.floor(Date.parse(monday)/604800000)%3;
  return {stamp:monday,id:['pistol','blind','limited'][index],
    label:['仅限手枪','关闭雷达','单弹匣备弹'][index]};
}
export function summarizeLosses(samples){
  const bins=new Array(36).fill(0),distances=[0,0,0];
  for(const point of samples){
    if(!Array.isArray(point)||point.length!==3||!point.every(Number.isFinite))continue;
    const [x,z,d]=point;
    if(x< -27||x>42||z< -49||z>13||d<0)continue;
    const col=Math.min(5,Math.floor((x+27)*6/69)),row=Math.min(5,Math.floor((z+49)*6/62));
    bins[row*6+col]++;
    distances[d<10?0:d<25?1:2]++;
  }
  const max=Math.max(...bins),hot=bins.indexOf(max);
  const range=distances.indexOf(Math.max(...distances));
  return {bins,max,count:distances.reduce((a,b)=>a+b,0),distances,
    location:max?'ABCDEF'[hot%6]+(1+Math.floor(hot/6)):'—',
    tip:['近距阵亡较多，练习转角急停和腰射跟枪。','中距阵亡较多，练习掩体探身和三发点射。','远距阵亡较多，练习开镜首发和射击后换位。'][range]};
}

export function reviewPanel(records,selected){
  const host=document.createElement('section');
  host.className='loss-review';
  const select=document.createElement('select');
  select.setAttribute('aria-label','复盘地图');
  for(const [id,label] of Object.entries({...areas,port:'港区双点'}))select.add(new Option(label,id));
  select.value=selected in areas||selected==='port'?selected:'yard';
  const grid=document.createElement('div'),text=document.createElement('div');
  grid.className='loss-grid';
  function update(){
    const rows=records.filter(r=>r.area===select.value);
    const data=summarizeLosses(rows.flatMap(r=>r.losses??[]));
    grid.replaceChildren();
    for(const [index,n] of data.bins.entries()){
      const cell=document.createElement('span');
      const code='ABCDEF'[index%6]+(1+Math.floor(index/6));
      cell.style.backgroundColor='rgba(234,103,50,'+(n?.22+.75*n/data.max:.025)+')';
      cell.textContent=n||code;
      cell.title=code+' · '+n+' 次阵亡';
      grid.append(cell);
    }
    const [near,mid,far]=data.distances;
    text.textContent=data.count?'共 '+data.count+' 次阵亡 · 高频区域 '+data.location+'（'+data.max+' 次）\n'+
      '10 米内 '+near+' · 10–25 米 '+mid+' · 25 米以上 '+far+'\n'+(data.count<3?'样本较少，再打几局后给出训练建议。':data.tip)
      :'这张地图暂无阵亡位置记录。';
  }
  select.onchange=update;update();
  const title=document.createElement('h3');
  title.textContent='阵亡热力图 · 最近 32 局';
  host.append(title,select,grid,text);
  return host;
}
