# TapMate v3.3 双核宠物工坊规格（模式 A 锁底逐帧 + 模式 B 60fps 丝滑跟鼠）

- **状态**: 已批准，实施中（Active）
- **前置版本**: v3.2（`spec/09-frame-animation-and-hit-test-fix.md`）

---

## 1. 背景与设计目标

为同时兼顾 **100% 原画风保真（3D 潮玩/厚涂/动漫/动物/像素）** 与 **60fps 物理鼠标实时跟随 + 分键区打字手感**，v3.3 将宠物工坊精简为两大核心主力模式（并将旧版骨骼 / 分部件 / 手动多图收入兼容下拉菜单）：

1. **模式 A · 🎬 原画风帧动画（锁底逐帧锚定版）**：
   - 解决 `2×2` 四宫格一次生成导致的桌面轻微漂移与手指不挪动问题；
   - 改为先生成并锁定 **1 张 1024 高清待机底图（人物 + 桌 + 左鼠 + 右键，手贴鼠键）**，再以该待机底图为唯一图生图参考，逐帧生成「右手点鼠标」「左手敲键盘」「键鼠同按」（以及可选扩展动作）；
   - 自带桌面图集在切帧时彻底关闭整桌呼吸/弹跳/倾斜及压扁变形，且键盘帧保持至少 ~150ms 完整可视窗口，只让手干脆切换。
2. **模式 B · ⚡ 60fps 丝滑跟鼠（`renderMode: 'smooth'`）**：
   - 上传 1 张人物图后，会话 AI 自动识别服装袖型（`tshirt` 短袖 T 恤 / `hoodie` 宽松卫衣 / `puff` 泡芙女仆袖 / `shirt` 衬衫校服 / `paw` 毛绒萌爪）与袖色/肤色/点缀色，生图 AI 仅重绘 **1 张无垂臂标准半身正面图**（亦支持「直接用原图免生图」）；
   - 运行时由共享渲染引擎 [sleeve-arm-renderer.js](file:///g:/code%20file/pet_cat/src/shared/sleeve-arm-renderer.js) 按角色配色实时绘制双臂，与内置 `180°` 翻转鼠标及机械小键盘 60fps 联动，鼠标丝滑跟手、成功率极高。

---

## 2. 功能与接口规格

### 2.1 模式 A 核心升级
- **`src/shared/frame-animator.js`**：
  - `renderFramePet()` 当 `fd.showDesk === false`（一体带桌图集）时，锁定 `tapSquashX = 1, tapSquashY = 1`。
  - 导出 `alignFramesToReferenceAnchor(cleanedFrames, targetSize = 384)`，对逐帧序列做统一缩放包络与底边对齐（预乘 Alpha 双线性重采样）。
- **`src/renderer/engine/pet-canvas.js`**：
  - `frames` 且 `showDesk === false` 时关闭呼吸 `breathY`、敲键弹跳缩放与 `idleTilt`/`lookTilt`，保留 `PAT`/`POKE`/`DIZZY` 等互动特效；
  - `isKeyDown` 判定扩展为 `pressedKeys.size > 0 || leftExtSpring.value > 0.18 || keyStrikePulse > 0.08`，确保快敲也有清晰敲键帧保持。
- **`src/main/ai-pet-generator.js` & `src/main/ai-quality-reviewer.js`**：
  - 导出 `ANCHORED_FRAME_PROMPTS` 与 `generateAnchoredFrameSetWithReview()`；
  - 导出 `ANCHORED_FRAME_REVIEW_PROMPTS` 与 `reviewAnchoredFrameWithVision()`：待机帧对比原图核验手与鼠键贴合度，动作帧对比已定稿的 `frameIdle` 核验底图锁定与动作变更清晰度。

### 2.2 模式 B 核心引擎 (`renderMode: 'smooth'`)
- **数据结构 `smoothData`**（持久化于 `CharacterStore`）：
  - `sleeveStyle`: `'tshirt' | 'hoodie' | 'puff' | 'shirt' | 'paw'`
  - `bodyOffsetY`: `-80 .. 80`
  - `bodyScale`: `0.65 .. 1.5`
  - `armScale`: `0.7 .. 1.35`
  - `shoulderSpread`: `-30 .. 30`
  - `palette`: `{ sleeveMain, sleeveLight, sleeveDark, sleeveTrim, skin, skinShade, outline, bowColor }`
- **视觉识袖取色**：`analyzeCharacterStyleWithVision()` / `parseStyleAnalysisResponse()` 自动识别袖型、提取配色与中文说明。
- **渲染器**：`SleeveArmRenderer.renderSmoothBody` + `renderDeskAndPeripherals({ hideMouse: false })` + `SleeveArmRenderer.renderSmoothArms`（含 5 种袖型细节及换班 `wavePhase` 挥手）。

### 2.3 工坊 UI 精简
- 顶栏仅保留 **2 个核心单选胶囊**（`frames` 默认 / `smooth`）+ **「兼容旧模式 ▾」** 下拉（`rig` / `auto` / `classic`）；
- 模式 A 支持锁定待机后逐帧生成、单帧流式回显与自定义提示词编辑（`tapmate_frame_prompts_v3`）；
- 模式 B 支持 60fps 鼠键联动试玩台、5 款袖型即时切换与三色/身材微调。

---

## 3. 验收标准
1. 模式 A 锁底逐帧生成时 `frameIdle` 定稿后作为唯一底图传入 `frameTapLeft` / `frameTapRight` / `frameTapBoth`，且桌面主渲染无整桌弹跳、按键可清晰看到敲键帧；
2. 模式 B 完整支持 5 种袖型实时跟鼠与键盘分键区敲击，换班/拎起/挂壁流畅不报错；
3. 新增与既有 `node --test tests/*.test.mjs` 100% 通过，Electron `--smoke-test` 正常启动退出。
