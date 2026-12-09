# TapMate v3.0 单图智能 2D 骨骼宠物工坊需求文档（Single-Image Rig Studio）

- **状态**: 已评审通过，实施中（Active）
- **前置版本**: v2.2.1（提交 `fdbdb52`）
- **取代文档**: `spec/06-full-expression-studio.md`（已废止）

---

## 1. 背景与核心共识

### 1.1 为什么从“多图 AI 生图”转向“单图 2D 骨骼”

1. **手臂重绘不稳定**：让图像生成模型反复单独画左右悬空臂与点击/敲击态，极易出现透视漂移、袖口细节不一致、与主体接缝突兀等问题，用户试错成本高。
2. **多图拼装繁琐**：凑齐 4~12 张高度一致的表情与动作立绘门槛太高。

### 1.2 v3.0 八项架构共识

1. **单图输入、零重绘**：用户仅需上传 **1 张任意背景完整人物图**，100% 保留原图外观、服装、比例与画风，不重绘角色。
2. **一次性预处理 + 全本地 60fps 实时驱动**：仅在导入阶段完成抠图与识骨，保存后桌面运行全程本地计算，丝滑追踪鼠标与键盘输入。
3. **无损自动抠图 + 本地兜底**：默认提供按需下载缓存的轻量本地 ONNX 抠图模型（如 `u2netp` / `rmbg`，免费无限次、发丝级精度），同时内置本地四角聚类 + BFS 泛洪智能去背兜底算法。
4. **手绘/二次元自动识骨 + 本地兜底**：优先复用现有 Gemini / OpenAI 兼容多模态视觉 API，一次性输出 14 关节点归一化坐标与配色主题；无 Key 或离线时回退本地前景包围盒启发式骨架模板。
5. **自动分层切臂 + 一键切换骨骼萌手**：沿肩-肘-腕胶囊带自动剥离原图左右臂为独立骨骼层，并对躯干肩腋邻域做纹理填充修补（防止抬臂露洞）；若原图抱胸/背手或半身缺手，一键切换为「自动取色 2D 骨骼萌手」。
6. **全状态表情与互动呈现**：待机呼吸、随鼠歪头、四段伸懒腰、拎起摆荡、靠边探头由 2D 脊柱骨骼驱动；眨眼与打哈欠/投喂张嘴通过眼嘴局部高斯网格微变形与柔和眼线弧实现；戳一戳/眩晕叠加 Q 弹形变与动漫气泡特效。
7. **双模式工坊与高阶扩展**：默认「简易 3 步模式」（上传自动处理 → 拖拽关节点/切手模式/微调偏移/试玩 → 保存）；按需切换「精细编辑模式」（关节点精调、抠图擦除/恢复画笔、左/右臂/躯干蒙皮画笔、缩放与 15 步撤销）；提供默认折叠的「可选手动覆盖表情图」扩展区，并支持已有 `rig2d` 宠物二次载入编辑。
8. **平滑兼容**：新「单图骨骼工坊」成为默认主工坊，废止 `06` 多图生图草案；保留「经典多图手动导入」兼容入口；内置角色（鲸鱼娘 / 星光娘）及历史 v2.x 自定义宠物 100% 向后兼容。

---

## 2. 14 关节点 `rigData` 数据结构

所有关节点坐标均采用相对于原图宽高的归一化坐标 `[0.0, 1.0]`，落盘于 `manifest.json` 对应角色的 `rigData` 字段：

| 分组 | 关节点 Key | 说明 |
| :--- | :--- | :--- |
| 头部与面部 | `headTop`, `headCenter`, `leftEye`, `rightEye`, `mouth` | 用于歪头枢轴及眼嘴局部微变形区域锚定 |
| 躯干脊柱 | `neck`, `chest`, `hip` | 构成 `hip -> chest -> neck -> headCenter` 脊柱 LBS 蒙皮链 |
| 画面左臂（鼠标臂） | `leftArmShoulder`, `leftArmElbow`, `leftArmWrist` | 2-Bone Analytical IK 追踪桌面鼠标坐标与点击脉冲 |
| 画面右臂（键盘臂） | `rightArmShoulder`, `rightArmElbow`, `rightArmWrist` | 2-Bone Analytical IK 跟随键盘热区并做拍键按压回弹 |

附加控制字段：
- `armMode`: `'cutout' | 'procedural'`（原图分层切臂 / 自动取色 2D 骨骼萌手）
- `bodyOffsetY`: `[-80, 80]`，角色坐姿上下微调偏移（px）
- `bodyScale`: `[0.65, 1.5]`，整体缩放倍率
- `armWidthRatio`: `[0.06, 0.24]`，自动切臂胶囊半径比例
- `eyeRadius`: `[0.015, 0.08]`，`mouthRadius`: `[0.012, 0.07]`
- `palette`: `{ sleeveMain, sleeveLight, sleeveDark, sleeveTrim, skin, skinShade, outline, bowColor }`

---

## 3. 核心管线与模块划分

1. **共享核心引擎 (`src/shared/rig2d-engine.js`)**
   - UMD 模块同时供主渲染进程、设置工坊与 Node 单元测试使用；
   - 提供 `normalizeRigData`、`buildHeuristicRigFromBBox`、`samplePaletteFromImageData`、`smartRemoveBackground`、`generateAutoArmMask`、`segmentCharacterLayers`、`solveTwoBoneIK`、`buildGridMesh`、`deformTorsoMesh`、`deformArmMesh`、`drawTexturedMesh`（三顶点外扩 `0.65px` 抗接缝）、`computeRigPose`、`renderRig2DBody`、`renderRig2DArms`。
2. **主进程预处理与存储 (`src/main/rig-vision.js`, `src/main/bg-remover.js`, `src/main/character-store.js`)**
   - `rig-vision.js`：调用 Gemini / OpenAI 视觉模型解析 14 关节点 JSON，`parseVisionRigResponse` 保证容错与越界插值；
   - `bg-remover.js`：管理本地 ONNX 抠图模型下载至 `userData/models/bg-remover`（`u2netp.onnx` 默认 / `rmbg_1_4_q8.onnx` 高精度），支持 `hf-mirror.com` 自动回退、进度推送与缓存清理；
   - `character-store.js`：新增 `renderMode`（`'sprites' | 'rig2d'`）、`rigData` 与图元键 `rigSource` / `rigTorso` / `rigLeftArm` / `rigRightArm` / `rigArmMask` / `accessory`，提供 `readCharacterAssetDataUrls(id)` 支撑工坊二次载入编辑。
3. **主渲染器 (`src/renderer/engine/pet-canvas.js`, `src/renderer/config/characters.js`)**
   - 新增 `isRig2DCharacter(character)` 判断，无缝分流至 `Rig2DEngine.renderRig2DBody` 与 `Rig2DEngine.renderRig2DArms`，桌宠自带鼠标恢复展示以便骨骼左手直接握持随动。
4. **双模式工坊 (`src/settings/rig-studio.js`, `settings.html`, `settings.css`, `settings.js`)**
   - 简易模式 3 步直出 + 精细画笔微调 + 9 态实时交互试玩 + 折叠覆盖图上传 + 经典多图手动兼容切换。

---

## 4. 验收标准

1. **共享引擎与单测**：`node --test tests/*.test.mjs` 全量通过（含新增 `rig2d-engine.test.mjs` 与 `rig-vision.test.mjs`）。
2. **实机与工坊联调**：上传单张人物图完成本地去背与识骨（有/无 API Key 均可用），可在简易模式拖拽关节、切换原图手/骨骼萌手、实时试玩 9 种工况并保存切换上岗。
3. **向后兼容**：鲸鱼娘、星光娘与历史 v2.x 自定义宠物表现与原有单测零回归；`npx electron . --smoke-test` 启动与控制台零报错。
