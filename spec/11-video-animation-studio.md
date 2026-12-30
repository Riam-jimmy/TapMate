# TapMate v4.0 视频动画宠物工坊规格（Video Animation Studio）

- **状态**: 已批准，实施中（Active）
- **前置版本**: v3.3（`spec/10-dual-mode-studio-v33.md`）

---

## 1. 背景与核心思路

此前尝试的“逐帧生图微调”因图像模型帧间飘移导致动作不连贯，而“程序绘制几何手臂拼接”又与原画角色存在画风割裂。为此，v4.0 将自定义宠物工坊彻底精简重构为 **「🎬 视频动画宠物工坊」**：

1. **三 AI 协同（新增第 3 类「🎬 视频 AI」）**：在「多 AI 配置中心」保留「生图 AI」「会话校验 AI」并新增 **「🎬 视频 AI」**，原生适配 **Google Veo**、**火山方舟 · 即梦 Seedance** 以及 **OpenAI 兼容 / 通用中转站视频接口**（全部支持自定义 Endpoint、模型名与 API Key，且每段动作支持拖入本地 MP4 / WebM / GIF 兜底）。
2. **标准绿幕首帧锁定 + 双层校验（防废图）**：工坊内展示标准绿幕首帧参考示意图，用户可上传原图由生图 AI 生成（或直接上传现成绿幕图），必须经过「本地绿幕/分辨率/前景检测 + 会话 AI 语义审核」才进入视频生成，确保人+弧形桌+左鼠标+右键盘且双手贴合鼠键、纯 `#00FF00` 背景干净无杂物。
3. **同一张首帧生成 3 段短片 + 透明帧序列播放**：以锁定首帧为统一参考分别生成「待机呼吸 (`idle`)」「敲键盘 (`typing`)」「点鼠标 (`clicking`)」3 段动作，自动抽成透明帧序列（8–16 帧/段），支持起止时间裁剪、往返 Ping-Pong 无缝循环 / 顺序循环与 0ms 瞬切试玩，桌面端占用极低且保持像素级防穿透。
4. **界面彻底做减法**：移除旧工坊顶栏堆叠的骨骼 / 模板袖 / 分部件面板（内置鲸鱼娘 / 星光娘及历史已保存宠物在主渲染窗口的兼容代码完整保留）。

---

## 2. 核心设计规范

### 2.1 多 AI 配置中心（`src/main/ai-profile-store.js`）
- 新增能力角色 `'video'`（`CAPABILITIES = ['image', 'chat', 'video', 'both']`）与服务商 `'volcengine'`（火山方舟 / 即梦 Seedance，默认接口 `https://ark.cn-beijing.volces.com/api/v3`）；
- 新增激活绑定 `activeVideoAiId`；`resolveActiveAiConfig(settings, 'video')` 仅解析显式指派的配置或 `capability === 'video'` 的配置，绝不误拿纯对话模型填充。

### 2.2 多厂商图生视频引擎（`src/main/ai-video-generator.js`）
- 导出 `DEFAULT_VIDEO_PROMPTS = { baseImage, baseReview, idle, typing, clicking }`；
- 实现三个可配置异步轮询适配器并将视频统一下载返回为 `data:video/mp4;base64,...`：
  - `generateVideoWithGoogleVeo()`：Gemini `:predictLongRunning` + 轮询；
  - `generateVideoWithVolcengineArk()`：方舟 `/contents/generations/tasks` + 轮询；
  - `generateVideoWithOpenAICompat()`：兼容 `/v1/videos` / `/video/generations` + 轮询/直出；
- 导出 `generateActionVideoClip()` 统一调度。

### 2.3 绿幕首帧双层校验与三段帧序列引擎
- **`src/shared/frame-animator.js`**：
  - `normalizeFrameData()` 支持 `mode: 'clips'`、`loopMode`（`'pingpong'` | `'loop'`）、`clips: { idle, typing, clicking }`（每段 `0..16` 帧）；
  - `computeLoopFrameIndex(tick, count, loopMode)` 实现往返 Ping-Pong 无缝首尾过渡与顺序循环；
  - `validateGreenScreenBaseLocal(imageData)` 执行本地分辨率、顶侧绿幕占比、全图绿幕占比与前景构图包络校验；
  - `alignVideoClipsToLockedBase(clipsMap, options)` 对全部分段共享固定基准坐标变换与预乘 Alpha 双线性重采样，保证切动作零跳变、桌子 0 晃动；
  - `selectActiveFrameKey()` 支持 `'clips'` 模式按键盘/鼠标/待机 0ms 切换 `typing_i` / `clicking_i` / `idle_i`。
- **`src/main/ai-quality-reviewer.js`**：新增 `validateGreenScreenBaseWithVision()` 核查纯 `#00FF00` 绿幕、人+桌+左鼠+右键齐备与双手真实贴合鼠键。
- **`src/main/character-store.js`**：`allowedKeys` 扩充 `idle_0..15`、`typing_0..15`、`clicking_0..15`，保存 `clips` 宠时自动补全 `frameIdle` 与 `neutral` 兜底头像。

### 2.4 极简「🎬 视频动画工坊 v4.0」UI
- `src/settings/settings.html` / `src/settings/settings.js` / `src/settings/video-studio.js`：
  - Tab 2 仅保留「当前宠物库」与三步式 `#video-studio-root`；
  - 第 1 步含内置标准绿幕示意图 SVG、双层校验提示（不通过拦截）与生图/直传入口；
  - 第 2 步含 3 段视频一键生成、单段重生成/本地 MP4·WebM·GIF 导入、起止进度裁剪滑块、抽帧数、Ping-Pong/Loop 开关、单帧剔除与可编辑提示词抽屉；
  - 第 3 步含 420×380 实时键鼠 0ms 瞬切试玩台、FPS（4–16）/位置/缩放调节与保存上岗。

---

## 3. 验收标准
1. 多 AI 配置中心支持新增、测试与激活 `'video'` 角色及 `'volcengine'` / `'gemini'` / `'openai'` 协议；
2. 3 种视频适配器在 Mock Fetch 异步轮询场景下均可正确提交首帧、轮询完成并提取视频 DataURL；
3. `validateGreenScreenBaseLocal` 能精准拦截非绿幕/白底/过小废图，放行合规绿幕带桌图；`computeLoopFrameIndex` 与 `alignVideoClipsToLockedBase` 校验准确、`selectActiveFrameKey` 响应 `clips` 三态切换，`CharacterStore` 持久化与回读完整；
4. Tab 2 界面仅保留极简「🎬 视频动画工坊」，HTML 标签严格成对平衡，全量 `node --test` 与 Electron `--smoke-test` 通过。
