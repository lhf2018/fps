# 码头升级内容和文件清单

主场景仍由 Three.js r180、WebGL2 和 Vite 驱动。启动后选光线和天气，进入游戏。右 Shift 慢走、左 Shift 冲刺，暂停后可调「天气过渡」、镜头晃动和战术界面。退出确认弹出时，取消即可回到暂停菜单。高画质默认保留 2× MSAA、ACES、原有抗锯齿和像素预算。入口设置可独立关闭局部光束。

本清单只列本轮涉及的内容。工作区在测试期间还有同步进行的启动页、作战模式和进度系统改动，部分文件由两组改动共同使用。画面中看到的任务条和其他界面变化也受这些改动影响。

## P0

| 文件 | 游戏内变化 |
|---|---|
| `src/dock-materials.js`、`src/dock-scene.js` | 保留高档 2K 混凝土及锈金属。新增木材、砖、橡胶和沥青。木纹按局部尺寸和位置取样，基色采用 sRGB，法线和粗糙度用线性数据。木箱倒角，集装箱压筋局部细分、凹陷、焊缝、掉漆、冲刷和底部积垢。场景静物沿用实例合批。 |
| `src/dock-reflection.js`、`src/impacts.js` | 修补路面混合底色、切线法线、粗糙度，使用 AO 和高低信息处理边缘，叠加轮胎印和油污。水深决定高光、反射模糊、涟漪和水花。干燥时跳过镜面更新，预热时保留变体。 |
| `src/dock-light.js`、`src/dock-scene.js`、`src/render-quality.js` | 启动时按静态碰撞体烘焙八方向遮蔽、集装箱反色及分层灯光。320 × 680 纹理打包两层场数据与四个 80 × 40 室内方向探针。仓库、办公室两层及小棚的部分常用材质按视线及粗糙度混合局部反射。压紧太阳阴影视锥，云量影响光色、阴影半径、雾与环境光。夜间灯锥按遮挡高度衰减。白天不送入夜间聚光灯。 |
| `src/weather-state.js`、`src/dock-coast.js`、`src/dock-motion.js` | 晴、阴、暴雨、雨后共用连续的云量、降雨、风、向阳和背阴湿度。640 × 640 格网以 12.5 cm 为单位，记录静态遮挡、阴影、蓄水及室内标记。雨丝使用 4600 条线段，另为每个檐口采样点分配 14 条滴水线，重用缓冲。屋面以下不淋雨，排水口扣除积水。保留远景海面和货轮动画，风影响云、旗帜等动态元素。 |
| `src/game.js`、`src/gait.js`、`src/presence.js`、`src/keybinds.js`、`src/hand-rig.js` | 实际接地位移推进左右交替相位，每半周期一次接触。前后、侧向、蹲行、慢走和冲刺使用不同步长。触地统一发声、留印和溅水，腾空停止计步，保留原移动响应。加入停步重心、转身滞后和落地缓冲。腿部收放、裤管褶皱、膝盖、鞋头及鞋带细化，脚印循环池 18 枚。第一人称补光和曝光随室内状态平滑变化。 |
| `index.html`、`src/game-settings.js`、`src/launch-settings.js`、`src/launcher.js`、`src/play-entry.js` | 启动参数、设置持久化和局内切换共用天气值。镜头晃动可调至 0%。 |

## P1 和 P2

| 文件 | 游戏内变化 |
|---|---|
| `src/dock-soldiers.js`、`src/battle-ai.js`、`src/battle-movement.js` | 地面支撑高度查询、脚底倾斜、支撑脚锁定和转身补步。增加头部观察、随机呼吸相位、背包滞后，调整布料、皮肤与倒地时离地高度。运动骨架按距离使用 60、30、18、12 Hz 目标频率，隐藏的预热骨架跳过矩阵遍历。移动优先级使用已分派的角色。 |
| `src/dock-detail-atlas.js`、`src/dock-interiors.js`、`src/dock-dressing.js`、`src/dock-scene.js` | 沿用原有海岸、货轮、起重机、叉车和工业建筑。增加检修单、电箱、线管、雨水管、损坏托盘、办公室座椅纸张、窗框和玻璃污迹。 |
| `src/synth-audio.js`、`src/game.js` | 本地海浪录音分段随机播放，集装箱通道、开放区域、仓库和办公室混合不同空间参数。复用声源池，合成屋面雨滴、近檐滴水、船鸣、布料和湿鞋底。脚步、布料、滴水等使用离线变体，触地时按速度、水深和残余湿度调整。一个闪电事件驱动场景照明和延迟雷声，移除独立随机雷声。 |
| `src/mission.js`、`src/hud-redesign.css` | 撤离警报灯常驻灯光列表，随模式调整功率，避免切换时改变整场灯光数量。复用工作区现有的竞技、沉浸、极简选择，调整常驻信息层。窄屏计分板分队并排，单条玩家信息在三行内排布。 |
| `README.md`、`package.json`、`scripts/quay.test.mjs`、`scripts/quay-review.mjs`、`scripts/quay-transitions.mjs`、`scripts/quay-soak.mjs`、`scripts/quay-modes.mjs` | 操作说明、单元回归、定点取景、浏览器切换和长测。 |
| `scripts/browser-battle.mjs`、`scripts/realism-check.mjs`、`scripts/smoke-demolition.mjs` | 对接当前启动入口，将独立音频检查移到比赛之前，爆破购买期按对局实际计时等待。 |

## 本地资源和许可

- [材质清单](../../public/materials/SOURCES.txt)记录原始资源和处理方式。新增 [木材](https://polyhaven.com/a/rough_wood)、[砖](https://polyhaven.com/a/factory_brick)、[橡胶](https://polyhaven.com/a/rubber_tiles)、[沥青](https://polyhaven.com/a/asphalt_02) 遵循 [Poly Haven CC0](https://polyhaven.com/license)。本地为 `public/materials/{timber,masonry,rubber,asphalt}-{diff,nor_gl,rough}.webp`，共 12 张。橡胶裁切至 256，其他来自 1K 源图。沥青 rough 通道按 R、G、B 分别存 AO、粗糙度、高度。
- [音频清单](../../public/audio/SOURCES.txt)记录 [Beach Ocean Waves](https://opengameart.org/content/beach-ocean-waves) 的原始作者 jasinski 和分段整理者 qubodup，CC0。游戏从本地加载 `public/audio/wave1.flac` 到 `wave4.flac`。不需要外部 CDN。

## 仍有限制

- 玻璃使用透光材质和污渍图集，未加入实扫玻璃、折射追踪或视差遮挡。没有新增 KTX2 解码链。集装箱纹理、标记和磨损仍会重复。
- 局部探针依据静态盒体和灯具近似，不能还原动态反射或完全隔绝所有楼板漏光。太阳使用单个拟合阴影区，灯锥是带高度遮挡的几何体。没有级联阴影、完整三维体积散射或路径追踪。
- 湿度按日照和遮挡混合，排水与低洼处预先定义。没有模拟流体流向。额外动态物体和模式专属临时遮棚没有持续重烘焙。室内地面按干燥处理，鞋底可以从室外带水进来。
- 角色保留现有骨架和动画框架。未完成全身关节约束布娃娃、完整墙体碰撞、所有跳跃落地过渡及远处骨骼插值。手部握姿、脚底及台阶在极端姿态仍可能穿插。未逐件重制腕表、手指和全套服装。
- 没有新增港口车辆交通模拟或全场缆绳、篷布物理。新增实录主要是海浪，船鸣等使用合成音和原有声库。没有做多设备主观听音评测。
- 维持现有 ACES、MSAA 和低画质 FXAA，未完成 TAA、SMAA 逐帧对照。不使用全屏运动模糊、景深或色差来掩盖细节。
