export const battleTeamSizes = [6, 1, 3, 5, 8, 12];

export function battleTeamSize(value) {
  const size = Number(value);
  return battleTeamSizes.includes(size) ? size : 6;
}

export const battleTypes = {
  demolition: { label: '休闲爆破', goalLabel: '回合', hint: '七局四胜' },
  tdm: { label: '团队竞技', goalLabel: '击杀目标', hint: '击杀得分' },
  hardpoint: { label: '码头热点', goalLabel: '得分目标', hint: '占领热点得分' },
};

export const battleGoals = {
  hardpoint: [
    { value: '50', label: '得 50 分', goal: 50 },
    { value: '90', label: '得 90 分', goal: 90 },
    { value: '150', label: '得 150 分', goal: 150 },
    { value: 'none', label: '不限得分', goal: null },
  ],
  tdm: [
    { value: '50', label: '50 击杀', goal: 50 },
    { value: '100', label: '100 击杀', goal: 100 },
    { value: '250', label: '250 击杀', goal: 250 },
    { value: 'none', label: '不限击杀', goal: null },
  ],
};

export const battleTimes = [
  { value: '5', label: '5 分钟', limit: 300 },
  { value: '6', label: '6 分钟', limit: 360 },
  { value: '8', label: '8 分钟', limit: 480 },
  { value: '12', label: '12 分钟', limit: 720 },
  { value: 'none', label: '不限时', limit: null },
];

export function battleGoal(type, value) {
  const list = battleGoals[type] ?? battleGoals.tdm;
  return list.find((option) => option.value === value) ?? list[0];
}

export function battleTime(value) {
  return battleTimes.find((option) => option.value === value) ?? battleTimes[0];
}

export function resolveBattle(type, goalValue, timeValue) {
  if (type === 'demolition') return { type, rule:type, goal:goalValue==='classic'?7:4, limit:null };
  const key = Object.hasOwn(battleTypes, type) ? type : 'tdm';
  return { type: key, rule: key, goal: battleGoal(key, goalValue).goal, limit: battleTime(timeValue).limit };
}

export function describeRule({ type, goal, limit }) {
  if (type === 'demolition') return goal===7?'十三局七胜，六局后换边，准备期购买装备':'七局四胜，三局后换边，每局两分钟，一次生命';
  if (type === 'hardpoint') {
    return (goal != null ? '先得 ' + goal + ' 分获胜' : '不限得分')
      + (limit != null ? '，' + limit / 60 + ' 分钟到时比较比分' : '，时间不限');
  }
  if (goal != null && limit != null) return '先得 ' + goal + ' 次击杀获胜，' + limit / 60 + ' 分钟到时比较比分';
  if (goal != null) return '先得 ' + goal + ' 次击杀获胜，时间不限';
  if (limit != null) return limit / 60 + ' 分钟内击杀更多的一队获胜，击杀数不限';
  return '不限时，击杀更多的一队获胜';
}
