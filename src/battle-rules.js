export const battleRules = {
  classic: {label:'经典 · 50 击杀或 8 分钟', goal:50, limit:480},
  hardpoint: {label:'码头热点 · 轮换据点', rule:'hardpoint', goal:90, limit:360},
  kills50: {label:'击杀赛 · 50 击杀', goal:50, limit:null},
  kills100: {label:'击杀赛 · 100 击杀', goal:100, limit:null},
  kills250: {label:'击杀赛 · 250 击杀', goal:250, limit:null},
  time5: {label:'限时赛 · 5 分钟', goal:null, limit:300},
  time8: {label:'限时赛 · 8 分钟', goal:null, limit:480},
  time12: {label:'限时赛 · 12 分钟', goal:null, limit:720},
};

export function describeRule({goal,limit,rule}) {
  if(rule==='hardpoint') return '热点每 40 秒转移，单方控制每秒得 1 分。先得 90 分获胜，6 分钟到时比较比分';
  if(goal && limit) return `先得 ${goal} 次击杀获胜，${limit/60} 分钟到时比较比分`;
  if(goal) return `先得 ${goal} 次击杀获胜，时间不限`;
  return `${limit/60} 分钟内击杀更多的一队获胜，击杀数不限`;
}

export const battleTeamSizes = [6, 1, 3, 8, 12];

export function battleTeamSize(value) {
  const size = Number(value);
  return battleTeamSizes.includes(size) ? size : 6;
}
