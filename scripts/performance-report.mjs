import {readFile,writeFile} from 'node:fs/promises';
const read=async name=>JSON.parse(await readFile(`docs/performance/${name}.json`,'utf8'));
const before=await read('before'),after=await read('after');
const n=x=>x==null?'—':x.toFixed(2);
const summary=values=>{
  const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b);
  return [sorted[Math.floor((sorted.length-1)*.5)],sorted[Math.floor((sorted.length-1)*.95)],sorted.at(-1)].map(n).join(' / ');
};
let text=`# 战斗卡顿修复实测

机器：RTX 3080、i5-12400F、约 16 GB 内存，显示器 3840×2160。硬件明细见 [hardware.json](hardware.json)。

方法：Playwright Chromium headless，ANGLE D3D11 硬件渲染，devicePixelRatio=1；分别创建 1920×1080 和 3840×2160 浏览器视口。固定 seed=42、6v6；debug API 驱动固定步长模拟，经正常玩家开火、碰撞和伤害路径射击 30 发，随后验证死亡和真实回放画面。玩家受保护，靶敌在有效无遮挡射线上复位；这属于确定性回归，不代表长时间自由移动的人工试玩。

每个组合：进入比赛观察 4 秒、连续射击 30 发、死亡观察 1.2 秒、回放观察 2 秒。逐帧记录动画间隔、CPU 提交时间、异步 GPU timer、draw calls、三角形、shader 数、实际 canvas 尺寸/比例、特效状态和 WebGL error；Long Task 通过 PerformanceObserver 记录。GPU timer 返回最近一个完成的异步查询，不是 CPU/GPU 同步等待。

修复前使用独立源码快照与端口，修复后使用当前源码，两个测试顺序执行。首个组合包含冷 shader 缓存，后续组合可能复用驱动缓存，因此不把单次冷启动时间作为严格可重复的加速比。shader 增长、WebGL 错误和帧尖峰分别报告。首个动画间隔还可能包含比赛切换/浏览器调度时间，CPU 时间和 Long Task 可用于区分。

原始数据：[before.json](before.json)、[after.json](after.json)。\n\n`;
text+=`修复内容：

- 加载阶段通过显式 registry 绘制真实 HDR pipeline、Bloom mask、AO、反射裁剪变体、阴影深度、所有武器和回放相机；绘制后异步等待 GPU fence。取消开始比赛后才补预热和首次播放时建模的路径。
- 每个对象分别保存和恢复 visible、frustumCulled；预热隐藏网格时保持实际灯光拓扑，避免额外灯光产生无用 shader 组合。
- AO 从 10 个双深度采样点改为 4 个单深度采样点，保留逆投影深度重建。Bloom mask/mips 继续使用独立半分辨率目标，修正 beauty 深度来源、去掉遮罩背景，并在无可见发光物体时跳过整条 Bloom 链。
- 反射使用稳定瞄准角度，排除后坐力和镜头震动；位移阈值 0.12m、角度阈值 0.045rad，最小间隔 120ms。场景状态变化每 250ms 合并为 dirty 通知。
- 掉落武器按类型使用固定对象池，保持 40 把活跃掉落上限；回收仅分离对象，保留与源武器共享的 geometry/material/texture。投掷物、烟雾、粒子、灯光、环和焦痕使用有界对象池，灯光以零强度常驻，避免改变灯光 shader defines。

限制：此测试证实已覆盖路径中没有运行时 shader 增长、context lost 或超过 500ms 的 Long Task；不是所有驱动、地图位置、长时间战局都已验证。60Hz 的帧间隔量化会隐藏 16.7ms 内的成本差异，因此同时提供 CPU/GPU 数据，不能只用平均 FPS 判断改进。冷缓存预热仍可能需要较长加载时间，成本明确发生在进入比赛前。

`;
text+='|尺寸|组合|阶段|版本|帧 p50 / p95 / max ms|>100ms 帧|CPU p50 / p95 / max ms|GPU p50 / p95 / max ms|shader 初→末|Long Task 最大 ms|context lost|\n';
text+='|---|---|---|---|---|---|---|---|---|---|---|\n';
for(const c of after) {
  const b=before.find(x=>x.name===c.name&&x.width===c.width&&x.height===c.height);
  if(!b)continue;
  for(const phase of ['idle','combat','death','killcam'])for(const [version,item] of [['前',b],['后',c]]) {
    const r=item[phase],f=r.frame;
    text+=`|${c.width}×${c.height}|${c.name}|${phase}|${version}|${n(f.p50)} / ${n(f.p95)} / ${n(f.max)}|${f.over100}|${summary(r.frames.map(f=>f.cpuMs))}|${summary(r.frames.map(f=>f.gpuMs))}|${r.initialPrograms}→${r.finalPrograms}|${n(Math.max(0,...r.longTasks.map(t=>t.duration)))}|${r.contextLost}|\n`;
  }
}
text+='\n首次事件：首次出现使用比赛进入阶段，其余事件取标记后的前 500ms。短窗口的 p95 仅供定位尖峰，不代表长期帧率。\n\n';
text+='|尺寸|组合|事件|版本|帧 p50 / p95 / max ms|>100ms 帧|shader 增长|\n|---|---|---|---|---|---|---|\n';
for(const c of after) {
  const b=before.find(x=>x.name===c.name&&x.width===c.width);
  for(const [event,phase] of [['first-enemy','idle'],['first-hit','combat'],['first-death','death'],['killcam-enter','killcam']])
    for(const [version,item] of [['前',b],['后',c]]) {
      if(!item)continue;
      const r=item[phase],mark=r.events.find(e=>e.type===event);
      const frames=mark?r.frames.filter(f=>f.time>=mark.time&&f.time<=mark.time+500):r.frames;
      const programs=mark?.programs ?? r.initialPrograms;
      text+=`|${c.width}×${c.height}|${c.name}|${event}|${version}|${summary(frames.map(f=>f.frameMs))}|${frames.filter(f=>f.frameMs>100).length}|${(frames.at(-1)?.programs ?? programs)-programs}|\n`;
    }
}
text+='\n各阶段渲染成本（逐帧详细值在 JSON）：\n\n';
text+='|尺寸|组合|阶段|版本|calls p50 / p95 / max|triangles p50 / p95 / max|比例 min→max|MSAA|末帧特效|WebGL error 数|\n|---|---|---|---|---|---|---|---|---|---|\n';
for(const c of after) {
  const b=before.find(x=>x.name===c.name&&x.width===c.width);
  for(const phase of ['idle','combat','death','killcam'])for(const [version,item] of [['前',b],['后',c]]) {
    if(!item)continue;
    const r=item[phase],frames=r.frames,last=frames.at(-1);
    text+=`|${c.width}×${c.height}|${c.name}|${phase}|${version}|${summary(frames.map(f=>f.calls))}|${summary(frames.map(f=>f.triangles))}|${n(Math.min(...frames.map(f=>f.scale)))}→${n(Math.max(...frames.map(f=>f.scale)))}|${last?.msaa}|${Object.entries(last?.effects??{}).filter(([,v])=>v).map(([k])=>k).join(', ')}|${frames.reduce((sum,f)=>sum+f.errors.length,0)}|\n`;
  }
}
text+=`
复现命令（先运行 npm run dev）：

\`\`\`powershell
npm test
npm run build
npm run smoke:combat
node scripts/performance-report.mjs
\`\`\`

诊断默认关闭；URL 加 diagnostics=1 从预热完成后开始记录。控制台可运行 rangeDiagnostics.start('场景名')、rangeDiagnostics.mark('事件名')、rangeDiagnostics.report()，通过 rangeDiagnostics.setEnabled(false) 关闭。缓冲最多 36000 帧，防止诊断本身无限增长。

HIGH 默认从 4× 改为 2× MSAA，渲染比例未永久降低；ULTRA 依据实际绘图缓冲像素数在窗口变化时重新选择 4× / 2× / 0×，超过 8.2M 内部像素才关闭 MSAA，msaa=4 仅用于明确强制的 A/B 测试。自动降级按 Bloom、Reflection、AO 顺序提前减负，恢复至少等待 20 秒和连续 12 个快速窗口。
`;
await writeFile('docs/performance/REPORT.md',text);
console.log('docs/performance/REPORT.md');
