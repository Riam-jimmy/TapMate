# TapMate 版本发布记录

本文件记录 TapMate 自初始化以来的功能演进。当前仓库**尚无 Git 标签**，以下版本号依据 `spec/` 升级文档与 Git 提交信息整理，用于发布时创建对应标签与 Release Notes。

## 版本总览

| 版本 | 日期 | 关键提交 | 主题 |
| :--- | :--- | :--- | :--- |
| v4.3.0 | 2026-12-31 | `本版本` | 三角色满血无大桌双形态（鲸鱼娘 / 星光娘 / Gemini 娘）、5 款原画级主题魔法变装、切换卡顿根治 |
| v3.1.0 | 2026-12-11 | `15a1113` | 双 AI 自主造宠闭环、多 AI 配置中心、入图双层体检、10 槽全拓展与卡顿根治 |
| v3.0.0 | 2026-12-10 | `7a129a8` | 单图智能 2D 骨骼宠物工坊、2-Bone IK 与网格蒙皮、双模式编辑器、视觉识骨与公开模型缓存 |
| v2.2.1 | 2026-12-07 | `93c20a5` | 工坊主体与左右臂独立微调、主体可用性智能体检 |
| v2.2.0 | 2026-12-06 | `8033c38` | 宠物工坊逐槽审阅工作流、内置联网自动更新 |
| v2.1.1 | 2026-12-06 | `20b0e48` | 双臂手感精调、自定义宠物工坊接入整臂 |
| v2.1.0 | 2026-12-06 | `e5aee07`、`ca44227` | 鲸鱼娘与星光娘同源双节整臂、内八字外设布局 |
| v2.0.0 | 2026-12-05 | `d616678` | 一体跨桌沿双臂、扒墙探头、多帧伸懒腰、创意互动、宠物工坊 |
| v1.0.0 | 2026-12-04 | `bff5ff6` | 更名 TapMate、Q 版手部、双 180° 翻转键鼠、Windows 打包 |
| v0.1.0 | 2026-12-03 | `527ad5c` | 项目初始化：双角色桌面键鼠映射宠物 |

---

## v4.3.0 — 三角色满血双形态、Gemini 娘登场与 5 款原画级魔法变装

**日期**：2026-12-31　**规格**：[`spec/14-full-stretch-starlight-and-gemini.md`](./spec/14-full-stretch-starlight-and-gemini.md)

- **三位内置角色 100% 原画级满血双形态**：鲸鱼娘（`whale`）、星光娘（`starlight`）与新增 Gemini 娘（`gemini`，ZipZipPipe 设定猫耳异色瞳极光双马尾）全部接入无大桌 `unified` 引擎，工作态 60fps 固定肘轴跟鼠 + 独立双敲键盘弹性前臂（零卡手），自由态无缝收起键鼠切换完整全身立绘（站立、伸懒腰、捧波霸奶茶、眨眼、哈欠、发呆），修复鲸鱼娘白袜/蕾丝/鞋面alpha误抠与伸懒腰下半身缺失。
- **休息 ↔ 工作过渡卡顿根治**：清理误清零的 `lastUpdateNowMs`，增加图片异步 `img.decode()` 预解码、`smoothstep` 交叉淡入与 `WeakMap` 紧包围盒离屏缓存，过渡帧耗时由 `max 2.2ms` 降至 `max 0.8ms`。
- **5 款原画级主题魔法变装（15 张专属贴图）**：全面替换旧版程序化矢量配饰，通过桌面端豆包 `Seedream 5.5` 生成并派生冰蓝 / 薰衣草紫 / 极光蓝紫粉三套专属贴图（丝绒星月睡帽、海军蝴蝶结贝雷帽、香槟金珍珠宝石皇冠、Q 版宽头梁展开 3D 音乐耳机、对称渐变酷炫墨镜）；支持逐人（3 人）× 逐态（`work` / `full` / `stretch`）精确锚点，附带角色主题色星芒爆发、Q 弹换装回弹与动态微光特效。
- **Gemini 极光星芒小 UI 与托盘变装菜单**：仅在 Gemini 娘值班时于左上角显示可折叠极光四角星面板（摸头 / 换装 / 投喂 / 换班）；托盘新增持久化「🎀 魔法变装」单选子菜单与自由动作预览。
- **历史里程碑整合**：一并包含 v3.2（鼠标穿透修复与一体帧动画）、v3.3（双核工坊）、v4.0（视频动画工坊）、v4.1（无大桌连体引擎）、v4.2（双形态活体桌宠）。

## v3.1.0 — 双 AI 自主造宠闭环、多 AI 配置中心与卡顿根治

**日期**：2026-12-11　**规格**：[`spec/08-agentic-dual-ai-studio.md`](./spec/08-agentic-dual-ai-studio.md)

- **多 AI 配置中心 (`src/main/ai-profile-store.js`)**：支持保存多个自定义 AI（名称、用途 `both`/`image`/`chat`、协议、Endpoint、Model、Key），支持一键测试连通性并独立指派「当前生图 AI」与「当前会话/校验 AI」，无损迁移旧配置。
- **双 AI 自主造宠闭环 (`src/main/ai-quality-reviewer.js` + `ai-pet-generator.js`)**：默认首页升级为「✨ AI 全自动成品」，生成后自动由会话 AI 对比原图质检打分，不达标带纠偏建议自动重绘（默认最多 2 次）并择优保留最高分版本，自动对齐坐姿直出成品；底部保留折叠微调。
- **完整 10 槽与一键全部扩展动作**：补齐 `yawn` / `daze` 共 10 槽，全自动工坊与 2D 骨骼扩展区均支持「✨ 一键生成全部 6 个扩展动作」。
- **入图双层体检与骨骼自动对齐**：新增 `validateUploadedImageLocal` 本地像素体检 + 会话 AI 语义审图；识骨前叠加 `10×10` 标尺坐标网格，返回后自动执行 `snapRigJointsToForeground` 吸附真实前景轮廓。
- **彻底解决新增宠物卡死**：`drawTexturedMesh` 改为按三角形 UV 局部裁剪绘制并补充无变形极速直绘路径；隐藏页签/窗口自动暂停 `requestAnimationFrame`；`PetCanvasEngine` 改为增量加载并等资源就绪后再平滑换班。

## v3.0.0 — 单图智能 2D 骨骼宠物工坊

**日期**：2026-12-10　**规格**：[`spec/07-single-image-rig-studio.md`](./spec/07-single-image-rig-studio.md)

- **单图输入零重绘**：仅需上传 1 张任意背景人物图，100% 保留原图画风、比例与服饰，无需手动拆部件或绿幕。
- **2D 骨骼网格蒙皮与 2-Bone IK**：新增共享核心引擎 `src/shared/rig2d-engine.js`，支持本地智能泛洪去背（`smartRemoveBackground`）、肩-肘-腕自动分层切臂与躯干空洞修补、双节手臂实时 2-Bone Analytical IK 追踪键鼠以及眼嘴局部高斯微变形（眨眼/哈欠），附带一键切换「自动取色 2D 骨骼萌手」与 0.65px 抗接缝三角贴图绘制。
- **一次性多模态视觉识骨**：新增 `src/main/rig-vision.js`，复用 Gemini / OpenAI 兼容视觉接口自动定位 14 个关节点与服装配色（默认 `gemini-2.5-flash` / `gpt-4o-mini`），无 Key 或离线时自动回退启发式骨架模板。
- **公开抠图模型缓存管理**：新增 `src/main/bg-remover.js`，支持按需下载缓存 `u2netp` / `modnet` / `silueta` 免鉴权公开模型至本地 `userData/models/bg-remover`。
- **双模式工坊与二次编辑**：全新 `src/settings/rig-studio.js` 提供「简易模式（拖拽 14 关节点 + 9 态鼠标实时试玩）」与「精细编辑模式（抠图擦除/恢复、左/右臂/躯干蒙皮画笔、画布缩放与 15 步撤销）」，保留折叠高阶覆盖图上传、已保存 `rig2d` 宠物二次编辑及「经典多图导入」兼容切换。

## v2.2.1 — 工坊精细微调与主体体检

**日期**：2026-12-07　**提交**：`93c20a5`　**规格**：[`spec/05-studio-and-updater.md`](./spec/05-studio-and-updater.md) 第 3 节

- 主体独立微调：新增「主体上下偏移（`-60..+60px`）」与「主体大小缩放（`70%..140%`）」，持久化至 `manifest.json` 的 `anchors.bodyBottomY` / `bodyWidth` / `bodyHeight`。
- 左右手臂独立微调：左臂（鼠标手）与右臂（键盘手）各自支持水平/垂直位移（`-30..+30` / `-25..+25`）与缩放（`70%..130%`），工坊预览与实机渲染 1:1 一致。
- 主体图片智能体检：识别空图、背景未抠净、被桌面严重遮挡、悬空未贴桌与超宽/过小构图；提供「一键自动适配」按轮廓计算最佳偏移与缩放，严重不可用时阻止创建。
- 渲染层调整：`renderFullArms` 直接使用各手臂自身的 `scale`，主体缩放或抬高时不再连带缩放整臂。
- 新增测试：`buildCustomAnchors` 微调参数与 `extractBodyMetrics` / `analyzeBodySuitability` 体检逻辑覆盖。

## v2.2.0 — 逐槽审阅工坊与内置自动更新

**日期**：2026-12-06　**提交**：`8033c38`　**规格**：[`spec/05-studio-and-updater.md`](./spec/05-studio-and-updater.md) 第 1–2 节

- 宠物工坊双轨流程：AI 逐张补全与手动逐槽上传统一进入素材槽位工作台，支持逐张审阅、单槽重生成（可附修改意见）或上传替换、实机合体三态预览（`idle` / `typing` / `clicking`）。仅当 4 个核心槽位就绪并手动确认后才写入宠物库并上岗。
- 8 槽位体系：4 个核心必填（`neutralArmless`、`armMouseIdle`、`armTypeHover`、`armTypeTap`）+ 4 个可选扩展（`blink`、`stretch`、`lifted`、`wallPeek`），手动模式提供一键复制提示词。
- 角色微调参数按角色隔离持久化至 `anchors.fullArms`，与 `SHARED_FULL_ARMS` 合并，保持旧版自定义角色向后兼容。
- 内置更新器（`src/main/auto-updater.js`）：查询 `Riam-jimmy/TapMate` 最新 Release，启动约 6 秒后静默检测（可通过 `autoCheckUpdate` 关闭），托盘与设置页支持手动查新、查看发行说明、按 NSIS / portable 形态匹配资产、应用内流式下载与 `MZ` 文件头校验，支持可选 `https://` 加速前缀。
- 新增 GitHub Actions 工作流（`.github/workflows/release.yml`）：监听 `v*` 标签与手动触发，在 Windows 上执行 `npm test` → 编译原生钩子 → `electron-builder --win nsis portable` → 上传 Release 资产。
- 新增测试：自动更新器与工坊预览相关用例。

## v2.1.1 — 双臂手感精调与工坊整臂接入

**日期**：2026-12-06　**提交**：`20b0e48`　**规格**：[`spec/04-arm-redesign.md`](./spec/04-arm-redesign.md) 第 6 节

- 肩部绑定主体实时位移（呼吸、打字微弹跳、摸头挤压、打盹点头），跨桌肩帽与衣领保持一体。
- 极短点击也保留完整按下切换与点击环扩散反馈；滚轮滑动触发手腕轻量俯仰；打字奇偶拍手腕微摆、狂暴模式能量增强、打盹态舒缓摇摆。
- 新增 `src/settings/arm-recolor.js`：基于鲸鱼娘双节整臂模板像素重着色为自定义宠物主题袖色、蝴蝶结色与鼠标配色，保留暖肤色与金线细节。
- `CharacterStore` 支持持久化 `armMouseIdle` / `armMouseClick` / `armTypeHover` / `armTypeTap`；具备整臂资源的自定义角色自动挂载 `SHARED_FULL_ARMS` 锚点。

## v2.1.0 — 同源双节整臂重绘

**日期**：2026-12-06　**提交**：`e5aee07`、`ca44227`　**规格**：[`spec/04-arm-redesign.md`](./spec/04-arm-redesign.md)

- 以 Bongo Cat「同源分层」方式重构手臂：从统一母版提取身体与左右臂，取消代码绘制袖管与发丝遮罩层，采用纤细女仆袖与 Q 版团子手，肤色统一为 `#FEEDE5`。
- 鲸鱼娘完成 4 帧整臂素材（`arm_mouse_idle` / `arm_mouse_click` / `arm_type_hover` / `arm_type_tap`），旧版草稿归档至 `assets/raw/whale/_v21_old/`。
- 星光娘基于定稿整臂重着色为星紫系，鼠标左键叠加 `#C084FC` 柔光，右键采用暖星金 `#FDE68A` 反馈。
- 桌面外设升级为内八字布局：左侧鼠标垫 `+12°`、右侧 180° 翻转小键盘 `-12°`，整体向两肩下方内收；鼠标跟随收敛至左右约 `±12px`、前后约 `±6px`。
- 打字触发 60–80ms 压扁回弹，松键后 150ms 防抖回归待机帧；左右键以不同点击环区分。
- 新增整臂渲染、锚点与镜像对称性单元测试。

## v2.0.0 — 一体跨桌沿双臂与创意互动

**日期**：2026-12-05　**提交**：`d616678`　**规格**：[`spec/03-v2-upgrade.md`](./spec/03-v2-upgrade.md)

- 一体跨桌沿前景臂：移除垂臂坐姿底图（`*_armless.png`），手臂自肩部泡芙袖起笔跨过桌面，叠加接触阴影并柔化桌沿描边。
- 原画级侧身扒墙探头（`wall_peek.png`）与多关键帧伸懒腰（起势 → 高举 → 满足微晃 → 回落，约 `3.8s`）。
- 五组可独立开关的创意互动：疯狂打字「燃起来」与按键/滚轮彩蛋、摸头与戳脸区分及鼠标视线跟随、投喂小零食、久坐喝水/整点举牌、伙伴串门与深夜睡帽。
- 新增独立设置窗口（常规与互动、宠物工坊、AI 生图配置页签）与自定义宠物双模式生成：本地 Canvas 去背主色提取，AI 精绘模式对接 Gemini / OpenAI 兼容接口；角色清单持久化于 `%APPDATA%\tapmate\custom-characters\manifest.json`，通过 `tapmate-custom://` 白名单协议加载。
- 打包瘦身：切换 `nsis` + `dir` 目标，`compression: "maximum"`，`afterPack` 脚本剔除多余语言包，后台钩子不再闪现 cmd 窗口。

## v1.0.0 — TapMate 正式命名与 Windows 打包

**日期**：2026-12-04　**提交**：`bff5ff6`

- 项目由 `pet_cat` 更名为 `TapMate`。
- 升级 Q 版手部贴图与双 180° 翻转键鼠表现，完善摸头、拎起、挥手、伸懒腰等互动动画。
- 完成 Windows 打包链路：应用图标、托盘图标、Electron Builder 配置与原生钩子集成。
- 扩充需求与架构文档，新增状态机测试。

## v0.1.0 — 项目初始化

**日期**：2026-12-03　**提交**：`527ad5c`

- 初始化桌面键鼠映射宠物：鲸鱼娘与星光娘双角色、透明置顶画布、全局键鼠钩子、四个分区键位映射、闲置状态机与换班动画。
- 建立美术素材管线（绿幕去背、Despill、基准对齐）与项目协作规范 `AGENTS.md`。

---

## 发布流程

1. 统一 `package.json` 中的 `version` 与目标发布版本。
2. 确保 `npm test` 全部通过。
3. 创建并推送标签：`git tag v4.3.0 && git push origin v4.3.0`。
4. GitHub Actions 自动构建并上传 `TapMate-Setup-*.exe` 与 `TapMate-*-portable.exe` 至对应 Release（Release Notes 由 `generate_release_notes` 自动生成）。
5. 客户端更新器会从 `https://api.github.com/repos/Riam-jimmy/TapMate/releases/latest` 检测新版本。

## 发布事项

- `package.json`、`settings.html`、`README.md` 与 `RELEASES.md` 已统一至 **`v4.3.0`**。
- 自动化测试当前为 **`79` 项**，全部通过。
