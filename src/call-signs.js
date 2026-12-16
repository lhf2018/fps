const callsigns = [
  '灰隼', '渡鸦', '北辰', '潮汐', '岩雀', '霜刃', '海雾', '石英',
  '锈锚', '夜航', '火种', '砺锋', '远礁', '伏流', '白桦', '松针',
  '长风', '云幕', '逆浪', '暮沙', '梭鱼', '潜砂', '信标', '舷灯',
  '海图', '铜铃', '破晓', '灰鲸', '雷达', '灯塔', '海燕', '银帆',
];

export function callSign(id) {
  return id === 0 ? '玩家' : (callsigns[id - 1] ?? callsigns[(id - 1) % callsigns.length]);
}
const teams=[
  ['侦察员','主动巡查','我去确认。'],['支援手','跟队补位','收到，跟上。'],['守卫','守住区域','阵位收到。'],['先锋','优先争点','明白，我先走。']
];
export function identity(id){
  const [role,style,ack]=teams[(id-1)%teams.length]||teams[0];
  const behavior=['flank','support','anchor','entry'][(id-1)%4]||'entry';
  return {role,style,ack,behavior};
}
