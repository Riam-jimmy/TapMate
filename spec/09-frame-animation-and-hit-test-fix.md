# TapMate v3.2 鼠标穿透根治与 2D 游戏一体帧动画引擎规格

- **状态**: 已评审通过，实施中（Active）
- **前置版本**: v3.1.0（提交 `15a1113`）
- **关联文档**:
  - `spec/08-agentic-dual-ai-studio.md`
  - `spec/07-single-image-rig-studio.md`

---

## 1. 背景与 P0 缺陷定位

v3.1.0 实机测试暴露出 4 个核心问题：
1. **未开鼠标穿透却频繁误穿透 / 生成的自定义宠物默认穿透且无法拎起**：
   - `tapmate-custom://` 自定义协议在 `main.js` 中缺少 CORS 响应头（`Access-Control-Allow-Origin: *`）且 `pet-canvas.js` 未设置 `crossOrigin = 'anonymous'`，导致只要画布绘制过一次自定义宠物就被 Chromium 标记为跨域污染（Tainted Canvas）；随后 `isOpaqueAt()` 调用 `getImageData()` 抛出 `SecurityError`，`pointermove` 与 `pointerdown` 中断，无法解除 `setIgnoreMouse(true)`，也无法拎起、摸头与右键；
   - `app.js` 的 `32ms` `pointermove` 节流在快速移入点击时会错过解除穿透。
2. **分部件审片缺少成品整体视角**：单张审查孤立零件无法发现身体与双臂衔接错位。
3. **2D 游戏式连贯帧动画体验诉求**：相比分肢硬拼，Bongo Cat 式一体动作帧（2×2 动作图集自动切帧 / 视频 GIF 本地抽帧去背）天然零错位、AI 整体终审更准且操作极简。

---

## 2. 核心设计规范

### 2.1 P0 鼠标穿透与命中检测彻底修复
1. **`tapmate-custom://` 协议 CORS 放行（`src/main/main.js`）**：响应头注入 `'access-control-allow-origin': '*'` 与 `'cross-origin-resource-policy': 'cross-origin'`。
2. **`loadImg` 与 `isOpaqueAt` 鲁棒性（`src/renderer/engine/pet-canvas.js`）**：对非 `file:`/`data:` 图片统一启用 `img.crossOrigin = 'anonymous'`；`isOpaqueAt` 使用 `3×3` 邻域最大 Alpha 采样（`alpha > 12`），并以 `try/catch` 安全兜底，绝不因异常锁死穿透。
3. **非对称防抖命中策略（`src/renderer/app.js`）**：鼠标命中实体区域时 **0ms 立即解除穿透（`setIgnoreMouse(false)`）**；移入透明区或 `pointerleave` 时延迟 **80ms** 再开启穿透（`dragging` 状态下绝不穿透）。

### 2.2 全新 `renderMode: 'frames'` 2D 游戏一体帧动画引擎
- 新增共享 UMD 模块 **`src/shared/frame-animator.js`**：
  - 支持两种子模式：
    1. **`sheet`（AI 2×2 动作图集切帧）**：核心 4 帧（`frameIdle` 待机、`frameTapLeft` 角色右手/画面左侧点鼠标、`frameTapRight` 角色左手/画面右侧敲键盘、`frameTapBoth` 左手敲键盘+右手点鼠标同时操作）+ 可选 4 扩展帧（`frameBlink`、`frameYawn`、`frameStretch`、`frameLifted`）；
    2. **`sequence`（视频 / GIF 抽帧循环）**：`seq0 .. seq11`（4–12 帧），支持 `fps`（4–16）调节（待机慢放 `0.65×`，键鼠活跃加速 `1.75×`）。
  - **自动切帧与底边统一对齐（`sliceSpriteSheet2x2` / `normalizeFrameSequence`）**：对 `2×2` 图集内缩 2.5% 裁切四象限；`smartRemoveBackground` 仅从顶部与左右上半边采样背景色并优先识别绿幕模式（严禁把紧贴底边的头发或白衣误判为背景色簇），再用预乘 Alpha 双线性插值按统一前景缩放与底边基线重绘，切帧时边缘顺滑、头身绝不晃动。
- **桌后坐姿与键鼠层级一致性**：
  - 帧动画人物先绘于桌后（开启 `clipToDesk` 桌面轮廓裁剪，带桌默认 `bottomY = 278`），前景再渲染完整桌面、鼠标垫、随光标活动的立体鼠标与机械小键盘（`hideMouse: false`），工坊试玩台 `drawDeskFront` 与桌面主渲染保持所见即所得。
- **AI 2×2 整体终审闭环（`ai-quality-reviewer.js` & `ai-pet-generator.js`）**：
  - 核心 `2×2` 图集默认直接生成**一体带桌 + 画面左侧鼠标 + 画面右侧迷你键盘**的完整 Bongo Cat 式帧画面，明确要求角色右手（画面左侧）真实放在/按下鼠标，角色左手（画面右侧）真实贴近/敲击键盘，避免人物与程序假桌面分层导致的“手够不到鼠键”悖论；默认取消勾选程序叠加桌面（仅在视频抽帧等无桌素材时勾选）。
  - 会话 AI 整体终审（`reviewSpriteSheetWithVision`）将“手与鼠标/键盘真实接触贴合、四格桌面位置稳定、无白边及漫画速度线”设为强制红线（悬空手直接 `score <= 60` 触发带 `fixPrompt` 重绘）。
  - 宠物工坊内开放**可自定义编辑的生图 & 质检提示词抽屉**（预置内置默认提示词、修改自动本地保存、支持「恢复默认提示词」）。

### 2.3 工坊与向后兼容
- Tab 2 宠物工坊顶部把 **「🎬 2D 游戏帧动画（推荐 · 零错位）」** 设为默认首选，包含「✨ AI 2×2 动作图集」与「🎬 视频/GIF 一键扣帧」双流程，以及可实时按键盘/鼠标试玩的 2D 游戏预览台。
- 100% 向后兼容内置角色（鲸鱼娘/星光娘）与既有 `sprites` / `rig2d` 自定义宠物。
