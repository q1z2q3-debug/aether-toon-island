---
name: toon-3d-scene
description: 制作三渲二（卡通渲染 / cel shading）风格的 3D 场景与 WebGL 小场景，例如浮空岛、星体、房车、机甲摆件等。用户提到“三渲二”“卡通渲染”“cel shading”“toon shader”“低多边形+描边”“动漫风 3D”“Three.js 场景”“浮空岛/悬浮岛 3D”时使用。产出可直接运行的静态站点（Three.js + 手写着色器），含分层光照、描边、调色板昼夜切换，并用无头浏览器截图自查画面。
allowed-tools: Bash(node:*), Bash(python3:*), Bash(npm:*)
---

# 三渲二 3D 场景（cel-shaded WebGL scene）

面向“打开就是成品”的 3D 小场景：手写着色器做卡通分层光照与描边，几何全部由代码生成（无贴图、无第三方资产），除内置 three.js 外零运行时依赖。

## 何时用

- 用户要“三渲二 / 卡通渲染 / 动漫画风”的 3D 场景、浮空岛、大场景摆件、可旋转展示页。
- 用户要 Three.js 单页但强调“动漫感 / 描边 / 色块分明”，而不是 PBR 写实。
- 需要昼夜/时段两套色调一键切换、可分享 URL 参数的同一个小场景。

## 不适用

- 需要真实感材质、PBR、HDRI、后期 Bloom/DOF 的写实渲染 → 用常规 three.js 管线。
- 需要 glTF/GLB 模型资产、绑定动画 → 走模型加载与动画管线。
- 纯 2D 海报/插画 → 走图像生成。

## 交付形态

静态站点（`index.html` + `src/` + `vendor/three.module.js` + `styles.css`），任意静态服务器可跑；同时给 GitHub Pages / 本地 `python3 -m http.server` 两种入口。工具脚本放 `tools/`：`serve.mjs`（零依赖静态服务）、`check.mjs`（离线自检）、`screenshot.mjs`（无头截图）。

## 工作流

1. **先定调色板，再写渲染。** 每个材质角色（grass / rock / wood / water / cloud / crystal …）给三色 `[shadow, mid, lit]`，明度差要够（shadow 比 lit 低 35–50%），否则分层看不见。两套 mood（day / dusk）同角色同结构，切换时整体插值。
2. **关掉色彩管理。** `ColorManagement.enabled = false`、`renderer.outputColorSpace = LinearSRGBColorSpace`，让十六进制色值原样上屏，保住“色块插画”的平涂感。
3. **几何低面数 + 平面着色。** 用非索引化几何 + `computeVertexNormals()` 得到逐面法线；岩石/岛屿用旋转剖面（profile 数组）加角向 lobe 与逐环 jitter，而不是位移球，轮廓才有“雕刻感”。
4. **两段式光照。** `smoothstep(N·L)` 两条阈值只产生一条硬分界 + 一段高光；阈值按材质可调（草地大多停在中间调，树冠顶部才进亮部）。补一项 `N.y` 半球反射避免暗面发死。
5. **描边用反向外扩壳体。** 关键前提：先按位置哈希焊接法线（`smoothNormalGeometry`），否则低模的分裂顶点会让描边断线；在裁剪空间外扩，厚度才是“像素恒定”。
6. **每帧把世界光方向转到视图空间**（`transformDirection(camera.matrixWorldInverse)`），着色器统一在视图空间算 `N·L`，相机转动时光照才稳定。
7. **雾色 = 地平线色。** 远景云、浮石才会溶进天空，而不是像贴纸浮在上面。
8. **截图自查。** 用 `tools/screenshot.mjs`（无头 Chromium + SwiftShader）实拍白昼/黄昏，控制台报错、`ready` 标志、画布尺寸三项一起断言；每轮改完只重拍受影响的视图。

## 易踩的坑（都真实踩过）

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `Cannot read properties of undefined (reading 'copy')` | 着色器 uniform 写成 `new Color()` 而没包 `{ value: ... }` | 所有 uniform 一律 `{ value }` |
| 岛体边缘露出黑三角 / 内部空洞 | 岩体顶端是开口壳体，草地板盖不住 | 给顶部加中心扇形封盖，并把岩体顶环压到草皮之下 |
| 瀑布像一块贴在岩石上的玻璃板 | 平面顶部高于地面、边缘是直边 | 顶部贴地平线、向下弯出外弧；alpha 用噪声扰动边缘、底部渐隐 |
| 描边在低模上断线 | 面法线在硬边处分裂 | 反向外扩前先焊接平滑法线 |
| 天空一片惨白/发灰 | 相机俯视时看到的是“地平线以下”区域，且叠了暖色 soft-light | 用 4 段气动渐变（低空雾白 → 高空蓝），弱化 CSS 调色叠加 |
| 草地像一块平涂绿 | 平顶法线一致，两段光照没有分界 | 降低太阳仰角（约 30°），让斜坡出现真实明暗分界 |
| 画面元素飘在空中 | 道具用“近似地形高度”摆放 | 地形高度做成共享函数 `surfaceY(x,z)`，几何与摆放都调它 |
| 云像塑料球 | 球体面数过高、没有分层 | 低分段球 + 三色带 + 削弱 sky bounce |

## 验收清单

- [ ] 打开页面无控制台报错，`window.AETHER.ready === true`，画布尺寸非零。
- [ ] 眯眼能看出三层：天空、岛体亮面、岛体暗面；描边在低模轮廓上连续。
- [ ] 360° 旋转任一角度无穿模、无开洞、道具不悬空（用多个 theta 截图抽查）。
- [ ] 昼夜切换过渡平滑，所有材质（含描边、雾、天空）同步变色，无“漏改”的硬切。
- [ ] 断网可用：`tools/check.mjs` 通过，页面不依赖远端 URL。

## 参考

- `references/shader-recipes.md`：卡通着色、描边、水面、瀑布、天空渐变的 GLSL 片段与参数建议。
- 完整实现示例：本仓库 `src/toon.js`（材质与调色板）、`src/world.js`（几何与动效）、`src/main.js`（相机与循环）。