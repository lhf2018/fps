# Range 60 · 码头靶场

一款在浏览器运行的单人第一人称射击游戏，使用 Three.js r180、WebGL 2 和 Vite。你可以在雨夜码头练枪，也可以在白天进入港区完成任务并守点撤离。

![码头撤离实机画面，左侧标注数据终端，右上角显示港区路线](docs/dock-extraction.jpg)

## 开始游戏

需要 Node.js 20.19+ 或 22.12+，以及支持 WebGL 2 和鼠标锁定的桌面浏览器。

```sh
git clone https://github.com/lhf2018/fps.git
cd fps
npm ci
npm run dev
```

打开终端显示的本地地址，选择模式、难度、昼夜和画质。进入游戏页后，进度条会依次显示素材加载、场景搭建和着色器预热。加载完成后点击「进入游戏」锁定鼠标。

## 游戏模式

| 模式 | 玩法 |
| --- | --- |
| **60 秒训练** | 在倒计时内击碎悬浮靶，每个靶计 1 分。结算显示命中率和个人最佳。 |
| **码头撤离** | 在 8 分钟内读取西侧终端、关闭东侧警报、收集后场电池，再回出发点守住绿色撤离圈 32 秒。港区有三波无人机和持续增援的步兵。 |

撤离模式中，菱形标出当前设施，屏幕边缘提示视野外的目标。按 **M** 查看绕过货柜和掩体的路线，靠近已解锁的设备后按 **E** 操作。离开撤离圈时守点进度会缓慢回退。码头设有弹药、医疗和护甲补给。不同难度的最佳得分、累计 XP 和撤离次数保存在当前浏览器。

卡宾枪配有 30 发弹匣，支持持续开火。霰弹枪每次发射 8 颗弹丸，配有 6 发弹匣，射击间隔更长。普通命中、弱点命中和击杀各有反馈。

## 操作

| 按键 | 操作 |
| --- | --- |
| 鼠标移动 · 左键 · 右键 | 转动视角 · 射击 · 按住瞄准 |
| WASD 或方向键 | 移动 |
| Shift + W · 空格 · C / Ctrl | 冲刺 · 跳跃 · 蹲下 |
| R · 1 / 2 | 换弹 · 行动中切换卡宾枪／霰弹枪 |
| E · M | 操作任务设备或领取补给 · 展开／收起港区路线 |
| Esc · F3 | 暂停并释放鼠标 · 查看帧时间、绘制调用和渲染比例 |

## 画面与性能

启动页可单独调整抗锯齿、局部光、泛光、环境光遮蔽、湿地反射和远景雾。高画质从原生渲染比例开始，性能档从 0.68 开始。系统会在持续帧耗过高时降低内部渲染分辨率。

场景使用 PBR 材质、ACES 色调映射和 sRGB 输出。水洼按需更新反射。武器使用独立的第一人称模型、手腕 IK 和分阶段换弹动画。游戏逻辑以 60 Hz 固定步长推进，玩家可以踏上低托盘，弹壳和残片会沿运动路径检测墙面、掩体和地面碰撞。

## 构建与验证

```sh
npm run build
npx vite preview
```

构建结果位于 `dist/`。使用静态服务器托管时，请从站点根路径提供游戏和资源。

```sh
node --test scripts/debris-physics.test.mjs
npx playwright-core install chromium
# 保持开发服务器运行，再执行
npm run smoke
npm run benchmark
```

浏览器脚本默认访问 `http://127.0.0.1:5173/`，并将截图写入系统临时目录的 `range60-upgrade`。可用 `RANGE_URL` 和 `RANGE_SCREENSHOTS` 覆盖。设置 `RANGE_HEADLESS=1` 会在冒烟测试中跳过真实鼠标锁定检查。测试记录见 [VERIFICATION.md](VERIFICATION.md)。

开发模式打开 `/play.html?debug=1` 可使用 `window.rangeDebug` 复现玩法，支持 `reset`、`step`、`fire`、`reload`、`spawn` 和 `stats`。按 F4 切换武器锚点和手臂辅助线。

## 素材署名

- [码头材质和 HDR 天空](public/materials/SOURCES.txt)
- [士兵模型及衍生材质](public/characters/LICENSE.md)
- [枪声音频](public/audio/SOURCES.txt)
- [手部模型授权](public/hands/LICENSE.md)

玩法和性能设计参考了 [wquguru/fable52-fps-repro](https://github.com/wquguru/fable52-fps-repro/blob/main/demos/04-fps/index.html)。
