# TapMate v3.1 双 AI 自主造宠工坊与多 AI 配置中心规格（Agentic Dual-AI Studio）

- **状态**: 已实现并发布 (v3.1.0)
- **前置版本**: v3.0.0（提交 `7a129a8`）
- **关联文档**:
  - `spec/05-studio-and-updater.md`
  - `spec/07-single-image-rig-studio.md`

---

## 1. 背景与痛点升级

v3.0 单图 2D 骨骼上线后，针对实际体验反馈集中解决 5 项关键问题，并将用户目标升级为 **「越简单越好：配好生图 AI 与会话 AI → 上传 1 张图自主校验与造宠 → 直接预览成品保存上岗（退而其次支持微调）」**：

1. **骨骼蒙版难以自动对齐**：裸图直发 LLM 小数坐标漂移且切臂仅按几何胶囊硬切。
2. **缺少入图可用性校验**：上传入口缺少分辨率、透明背景与角色语义体检。
3. **不支持保存多个自定义 AI**：旧版单对象 `aiConfig` 无法同时配置生图模型与会话校验模型。
4. **缺少 AI 一键生成全部扩展动作按钮**：缺 `yawn`/`daze` 且扩展区无法由生图 AI 批量补全。
5. **点击新增/保存宠物会卡住**：`drawTexturedMesh` 全图重绘、双窗口并发 60fps、隐藏循环空转、重复 PNG 编码及切换换班异步竞态叠加导致卡顿假死。

---

## 2. 核心设计规范

### 2.1 多 AI 配置中心（`aiProfiles`）
- `settings.json` 扩展字段：
  - `aiProfiles`: `Array<{ id, name, capability: 'image' | 'chat' | 'both', provider: 'gemini' | 'openai', endpoint, model, apiKey, updatedAt }>`
  - `activeImageAiId`: 当前用于生图的 AI Profile ID
  - `activeChatAiId`: 当前用于会话校验 / 审片打分 / 骨骼识别的 AI Profile ID
- **无损迁移**：老版本存在 `settings.aiConfig.apiKey` 时自动迁移至 `aiProfiles` 并绑定默认角色；支持任意新增、编辑、删除与一键测试连通性（`ai:test-profile`）。

### 2.2 入图双层体检（本地毫秒校验 + 会话 AI 语义审图）
1. **本地毫秒级体检（`Rig2DEngine.validateUploadedImageLocal`）**：检测最小分辨率（< 128px 不可用、< 256px 警告）、有效前景占比（< 3% 空白拦截）、极端长宽比与透明/纯色背景特征。
2. **可选会话 AI 语义审图（`validateReferenceImageWithVision`）**：判断图片是否包含清晰单一角色、是否模糊/遮挡/严重裁切，并提取精简中英文 `characterSummary` 自动注入后续生图 Prompt，显著增强画风一致性。

### 2.3 双 AI 自主造宠闭环与 10 槽全拓展
- 工坊统一支持 **10 个标准槽位**：
  - **4 核心**：`neutralArmless`、`armMouseIdle`、`armTypeHover`、`armTypeTap`（点击态自动派生）
  - **6 扩展**：`blink`、`yawn`、`daze`、`stretch`、`lifted`、`wallPeek`
- **闭环自检协议（`runAgenticPetPipeline`）**：
  - 优先采用 **「✨ AI 全自动成品（推荐）」** 作为工坊第 1 默认入口；
  - 每次生图 AI 产出后，由会话 AI 对比原图打分（`passed && score >= 78` 视为通过）；
  - 不达标时携带 `fixPrompt` 自动重绘，**默认最多自动重绘 2 次（最多 3 轮）**，始终择优保留历史最高分版本；
  - 完成后自动计算最佳桌面适配参数（`recommendBodyTransform`），直接呈现可交互成品预览，同时在底部默认折叠「🔧 退而其次：微调与单张重绘」。
- **骨骼工坊升级（第 2 模式）**与 **手动导入（第 3 兼容模式）** 均接入 **「✨ 一键生成全部 6 个扩展动作」** 按钮与单槽生成能力。

### 2.4 骨骼标尺对齐增强与防卡死性能优化
1. **10×10 标尺坐标网格 + 轮廓吸附（`snapRigJointsToForeground`）**：向视觉 AI 发送识骨请求时自动绘制 `0.1–0.9` 刻度网格消除坐标漂移，返回后自动贴合非透明前景像素边界。
2. **渲染性能提速 95%+**：
   - `drawTexturedMesh` 按三角形 UV 包围盒局部裁剪绘制，严禁每三角绘制整张 640×640 原图；
   - 躯干与手臂网格精细精简至 `7×9` 与 `4×6`，无眼嘴/大幅歪头微变形时走单次 `drawImage` 极速直绘路径；
   - `segmentCharacterLayers` 仅扫描肩腋接缝包围盒做空洞修补；
   - 设置窗口所有预览 `requestAnimationFrame` 在隐藏或切走标签时自动暂停（`0%` 后台占用）。
3. **增量加载与顺序换班**：`PetCanvasEngine.loadAssets` 仅解码新增或 `?v=` 变更的图片，保存后由渲染进程 `await loadAssets` 完成再触发 `startHandover`，杜绝主线程冻结与闪烁。

---

## 3. 验收标准
1. 多 AI 配置库完整支持保存/指派/迁移/连通性测试（通过 `tests/ai-profile-store.test.mjs`）。
2. 双 AI 审片解析与低分自动重绘择优逻辑通过单元测试（`tests/ai-quality-reviewer.test.mjs`）。
3. 入图体检、轮廓吸附与网格局部裁剪渲染通过测试（`tests/rig2d-engine.test.mjs`）且 10 槽校验对齐（`tests/studio-preview.test.mjs`）。
4. `node --test tests/*.test.mjs` 与 `.\node_modules\.bin\electron.cmd . --smoke-test` 零错误通过，保存新增宠物流畅不卡死。
