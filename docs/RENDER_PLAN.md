# 画质改进规划

依据代码审阅得出的判断，按“效果明显程度 ÷ 成本”排序。每项都带 URL 开关，可与旧效果做 A/B 对比。
截图与帧时间验证需要在真机上补（见每项“验收”）。

## 第一梯队（小改动、效果明显）

### 1. AgX 色调映射 `?tm=agx` — 已实现
- `launch-settings.js` 白名单加 `agx`；`render-quality.js` 输出 `tonemap: 'agx'`；`game.js` 映射到 `THREE.AgXToneMapping`。
- Three 的 ACES 内部会把曝光除以 0.6，AgX 不会，所以 `agx` 档曝光乘 1.3 补回中灰亮度。
- 默认仍为 ACES。`gradeShader` 里针对 ACES 的补丁（高光色度恢复等）保留不动。
- 验收：`?tm=aces` 与 `?tm=agx` 同机位截图，对比灯芯、天空、高光色相；中灰亮度接近。
- 2026-12-26 初测：与 ACES 平均差 20.5 级，82% 像素变化。AgX 整体偏灰、对比和饱和度偏低（`gradeShader` 的补偿是按 ACES 调的）。默认仍用 ACES，AgX 保持可选；若要转正，需为 AgX 单独调一组对比度/饱和度。

### 2. 高度雾 `?hfog=0` 关闭 — 已实现
- 原状：`dock-scene.js` 只有均匀 `FogExp2`，G5 标注的“高度雾”并未落地。
- 做法：`src/shader-upgrades.js` 在首次编译前改写 `fog_*` chunk。顶点着色器用
  `transpose(mat3(viewMatrix)) * mvPosition.xyz` 得到相机→片元的世界向量（不依赖 modelMatrix，实例化与自定义 ShaderMaterial 都成立）；
  片元里对 `exp(-k·(y - base))` 沿视线做解析积分，乘到原有的 `(density·d)²` 光学厚度上。
- 地面附近与原雾等效，高处（吊机、楼顶、远处山体）更通透；保留一个下限，远景不会完全脱离雾色。
- 雨天/昼夜仍只改 `scene.fog.density` / `color`，无需改动天气逻辑。
- 验收：昼/夜/雨三档截图有地面薄雾、高处通透；PERFORMANCE 帧时间不升超过 2%。
- 2026-12-26 初测（与 specular AA 合并对比）：昼景平均差 2.4 级、夜景 1.6 级，差异集中在远处吊机、厂房（高度雾）。画面无异常。雨天和帧时间尚未测。

### 3. Specular AA `?saa=0` 关闭 — 已实现
- Three 已对几何法线做了 `geometryRoughness`，但不处理法线贴图带来的高频高光。
- 做法：同一模块改写 `normal_fragment_maps` / `lights_physical_fragment`：
  - Toksvig：mip 后法线贴图采样长度 < 1 时，把 `(1-len)/len` 加进 α²。
  - Kaplanyan-Hoffman：扰动法线的屏幕导数方差加进 α²，上限 0.18。
  - 只在有法线贴图/凹凸贴图时生效，避免与 `geometryRoughness` 重复计算。
- 验收：移动中的瓦楞板、金属件、湿地高光闪烁减弱；静止近看不明显变糊。
- 2026-12-26 初测：差异集中在地面和枪身金属高光，静帧没有变糊。运动中的闪烁需要真机移动时观察。
- 真机检查脚本：`node scripts/shader-upgrade-check.mjs`（本地 Chrome，D3D11/ANGLE，HIGH 档），5 个变体全部编译通过，截图在 `artifacts/shader-upgrades/`。

## 第二梯队（中等工作量）
4. AO 去噪：`DockContactPass` 后加半分辨率深度加权双边模糊；或换 `GTAOPass`。AO 只压间接光，阳光下降低强度。
5. 近处级联阴影：跟随玩家的小范围高精度阴影 + 低频更新的整场大图，ULTRA 4096 可降回 2048。
6. 地面去重复：世界坐标低频 fbm 扰动颜色/粗糙度，积水与湿边并入该遮罩。

## 第三梯队（按需）
7. 调色移到 HDR / 3D LUT。
8. KTX2/Basis 贴图压缩，货柜 Canvas 贴图预生成。
9. 平面反射按粗糙度做 mip 模糊。
10. 长期：WebGPU + TSL（TRAA/GTAO/SSR），当前 `onBeforeCompile` 注入太多，暂不迁移。
