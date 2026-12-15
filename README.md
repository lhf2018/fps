# Range 60 · 码头靶场

一款在桌面浏览器里运行的单人第一人称射击游戏。你可以在雨夜的码头练习打靶，独自完成撤离任务，也可以带领 AI 队友争夺热点、参加团队竞技，或在港区展开爆破攻防。

[快速开始](#快速开始) · [五种模式](#五种模式) · [港区爆破](#港区爆破) · [默认按键](#默认按键) · [开发与验证](#开发与验证) · [素材与许可](#素材与许可)

![黄昏的休闲爆破实机画面，蓝队已在 A 点安装，屏幕上方显示双方存活人数和 40 秒倒计时](docs/battle/demolition-a.jpg)

*游戏内截图使用 ULTRA 画质，开启 4× MSAA、环境光遮蔽、泛光、调色和水面反射。点击图片可查看 1920 × 1080 原图。*

## 快速开始

需要 Node.js 20.19+ 或 22.12+，以及支持 WebGL 2 和鼠标锁定的桌面浏览器。

~~~sh
git clone https://github.com/lhf2018/fps.git
cd fps
npm ci
npm run dev
~~~

打开终端显示的本地地址，通常是 [localhost:5173](http://localhost:5173/)。

1. 在 **作战** 页左侧选择模式。点击左下角的难度、光线或队伍人数，打开行动配置。
2. 在 **军械库** 选好装备，返回 **作战**，点击右下角的 **准备部署**。
3. 场景加载完成后，点击 **进入游戏** 锁定鼠标。按 **Esc** 暂停或调整设置。

| 作战 · 选择模式和对局规则 | 军械库 · 查看模型和更换装备 |
| :---: | :---: |
| ![作战大厅，已选中港区爆破](docs/operation-lobby.jpg) | ![军械库的主武器列表和外观选项](docs/armory.jpg) |

## 五种模式

| 模式 | 默认对局 | 怎么赢 |
| --- | --- | --- |
| **60 秒训练** | 个人计时 | 尽量多击碎悬浮靶，每个靶计 1 分，结算时查看命中率和个人最佳。 |
| **码头撤离** | 8 分钟 | 读取终端、关闭警报、收集电池，回到出发点守住撤离区 32 秒。 |
| **港区爆破** | 5v5，休闲七局四胜 | 每回合只有一条命。休闲第四局换边，经典第七局换边。 |
| **热点争夺** | 6v6，先得 90 分 | 热点每 40 秒轮换。单方占领时每秒得 1 分，双方都在圈内时暂停计分。 |
| **团队竞技** | 6v6，先到 100 次击杀 | 每次击杀为队伍加 1 分。也可改为限时赛，时间结束时比分相同则平局。 |

三种团队模式均可选 **1v1、3v3、5v5、6v6、8v8 或 12v12**。你占蓝队一个名额，其余位置由 AI 填充。各模式会分别记住上次的配置。

## 港区爆破

在大厅选择 **港区爆破**，可切换休闲或经典赛制，也可选择专家难度。两种赛制都支持 **鼠标中键** 标记位置，队友会响应 8 秒。雷达上的问号表示队友最近报告的位置。语音播报需要系统提供本地中文语音，文字提示始终可用。

### 两种赛制共用的采购规则

休闲七局四胜，第四局换边。经典十三局七胜，第七局换边。每人开局 $800，获胜获得 $3250，落败从 $1400 起，每次连败多 $500，最高 $3400。余额上限 $16000，存活可保留主武器。准备期按 **B** 开关采购菜单，用 **1–9、0** 选择，**Enter** 购买，**G** 赠送给第一位没有主武器的队友。

![经典爆破第二回合，采购菜单显示余额和剩余准备时间](docs/battle/classic-shop.jpg)

### 回合规则

**蓝队先攻。** 每局开始前有 10 秒准备时间，可按 **B** 采购。开局后看雷达上的 A、B 标记和顶部任务提示。

| 阶段 | 进攻方 | 防守方 |
| --- | --- | --- |
| 安装前 · 120 秒 | 携包进入任一点位，按住 **E** 3 秒完成安装。包掉落后，队友靠近即可拾取。 | 阻止安装直到时间耗尽，或消灭全部进攻队员。 |
| 安装后 · 40 秒 | 守住目标直到倒计时结束。 | 靠近目标，按住 **E** 5 秒完成拆除。 |

防守方全灭时进攻方直接赢得回合。**安装完成后，即使进攻方全灭，防守方仍需拆除。** 松开互动键或离开范围会清空当前操作进度。

- **指挥队友**　按 **Z** 打开菜单，再按 **1–6** 选择前往 A、前往 B、跟随、原地防守、请求支援或自由行动。
- **阵亡观战**　按 **F** 跳过回放，鼠标左右键切换存活队友，按住 **空格** 以四倍速推进剩余回合。
- **回合结算**　查看胜负原因和本局 MVP。安装与拆除会增加个人得分，队伍比分只统计赢下的回合。

## 码头撤离

![白天的港区，左上角显示当前任务和目标距离，地面箭头指向集装箱通道](docs/dock-extraction.jpg)

从出发点前往西侧控制台，接着去东侧装卸道关闭警报，再到西侧后场取电池。按 **M** 查看路线，靠近已解锁的设备后按 **E** 互动。回到撤离圈后留意守点进度，离开范围会让进度逐渐回退。

## 默认按键

| 操作 | 按键 |
| --- | --- |
| 移动、冲刺、跳跃、蹲下 | **WASD** 或方向键 · **Shift + W** · **空格** · **C / Ctrl** |
| 转动视角、射击、瞄准 | 移动鼠标 · 左键 · 右键 |
| 切换主武器、副武器、近战 | **1 / 2 / 3** |
| 换弹、拾取或交换装备 | **R** · **G**（附近没有装备时丢下当前武器，近战除外） |
| 切换、使用投掷物 | **4** · **Q** |
| 互动、查看撤离路线 | **E** · **M** |
| 爆破准备期选装备、指挥队友 | **B** · **Z** |
| 查看记分板、显示操作提示 | 按住 **Tab** · **H** |
| 跳过阵亡回放、回看上次阵亡 | **F** · **V** |
| 跳过训练教学、暂停、性能统计 | **T** · **Esc** · **F3** |

<details>
<summary><strong>阵亡、回放与本地记录</strong></summary>

团队竞技和热点争夺中，阵亡后可以从击杀者视角回看最后几秒并选择下一次出场的装备。重新部署后有 1.5 秒保护时间，开火即解除。爆破模式要等下一回合才会重新出场。

团队模式结算页可以查看最近一分钟的俯视回放，支持暂停和倍速播放。当前浏览器保存最近 32 局战绩、一份最近回放、撤离记录、干员等级与 XP。切换浏览器或清除站点数据会影响这些记录。

</details>

## 画面与声音

| 雨夜靶场 · 路灯与水面反射 | 第一人称视角 · 离开水洼后的脚印 |
| :---: | :---: |
| ![雨夜训练场的集装箱通道](docs/night-ops.jpg) | ![湿脚印沿着干燥的混凝土地面逐渐变淡](docs/wet-footprints.jpg) |

- **昼夜和天气**　在作战页设置白天、黄昏或夜晚，搭配晴天或暴雨。走过水洼会留下逐渐淡去的湿脚印，低头可以看到角色的下半身。
- **环境音**　钢板、木托盘和湿地的脚步声各不相同。进入有顶棚的区域后，雨声会变闷。可在设置里单独调整「自己的脚步声」，默认 35%。
- **画质**　先用自动档。若加载时间较长或画面不流畅，可切到性能档，按 **F3** 查看帧时间、渲染比例和特效状态。首次载入会预热着色器。
- **控制**　在设置里调整视野、鼠标灵敏度、准星、界面缩放和键位。全屏及快捷键锁定取决于浏览器支持情况。

## 开发与验证

项目使用 Three.js r180、WebGL 2 和 Vite。游戏逻辑以 60 Hz 固定步长推进，画面按显示帧率渲染。

~~~sh
npm test
npm run build
npx vite preview
~~~

构建产物位于 `dist/`，部署时请从站点根路径提供静态资源。要做浏览器验证，先运行 `npx playwright-core install chromium`，保持 `npm run dev` 运行，在另一个终端执行下列命令。使用非默认端口时可设置 `RANGE_URL`，例如 `http://localhost:5189/`。

| 命令 | 覆盖范围 |
| --- | --- |
| `npm run smoke:demolition` | 从大厅进入爆破，检查安装、AI 接包与拆除、观战、换边和结算 |
| `node scripts/presence-check.mjs` | 第一人称身体、影子、湿脚印、室内雨声和曝光 |
| `npm run check:dock` | 港区碰撞与可通行区域 |
| `npm run check:throwables` | 投掷物切换、效果和重新部署 |
| `npm run benchmark` | 浏览器性能基准 |

<details>
<summary><strong>项目结构、调试与更多实机图片</strong></summary>

| 模块 | 入口 |
| --- | --- |
| 大厅和启动配置 | [launcher.js](src/launcher.js) · [launch-settings.js](src/launch-settings.js) |
| 主循环和第一人称表现 | [game.js](src/game.js) · [presence.js](src/presence.js) · [viewmodel.js](src/viewmodel.js) |
| 港区场景和撤离 | [dock-scene.js](src/dock-scene.js) · [mission.js](src/mission.js) |
| 团队模式 | [battle-mode.js](src/battle-mode.js) · [battle-ai.js](src/battle-ai.js) · [battle-hud.js](src/battle-hud.js) |
| 爆破规则和测试 | [demolition.js](src/demolition.js) · [规则测试](scripts/demolition.test.mjs) · [浏览器验证](scripts/smoke-demolition.mjs) |

开发服务器上打开 `/play.html?debug=1`，通过 `window.rangeDebug` 复现对局。`reset(mode, difficulty, seed)` 启用模拟输入，`step(seconds)` 和 `stepTicks(count)` 按秒或逻辑帧推进。`getMatchState()` 返回对局状态，`stats()` 返回渲染和玩家数据。

- **性能排查**　[验证记录](VERIFICATION.md) · [GPU 资源生命周期](docs/gpu-lifecycle-repair.md) · [港区细节验证](docs/dock-detail-validation.md)
- **实机图集**　[夜间港区](docs/night-ops.jpg) · [训练反馈](docs/kill-feedback-training.jpg) · [撤离反馈](docs/kill-feedback-mission.jpg) · [烟雾效果](docs/grenade-smoke.jpg)
- **模型与音效**　[装备检视器](weapon-viewer.html) · [角色检视器](soldier-viewer.html) · [音效试听台](audio-desk.html)

</details>

## 素材与许可

[码头材质和 HDR 天空](public/materials/SOURCES.txt) · [士兵模型及衍生材质](public/characters/LICENSE.md) · [手部模型授权](public/hands/LICENSE.md) · [音频来源与许可](public/audio/SOURCES.txt)

团队计分、动态准星和死亡回放参考了 [Riposte: Frontline](https://github.com/BenDBSS/Riposte-Frontline-Source/tree/31ca050d8ce59f4885c01a3237f68cdf186c9b60)，详见 [上游 MIT 声明](public/credits/riposte-frontline/LICENSE)。玩法和性能设计参考了 [wquguru/fable52-fps-repro](https://github.com/wquguru/fable52-fps-repro/blob/main/demos/04-fps/index.html)。
