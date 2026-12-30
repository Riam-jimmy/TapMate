# TapMate v4.1 无大桌同源连体整图引擎与鲸鱼娘样板规格（Clack-Clack 启发重构）

- **状态**: Phase 1 已实施并验证（鲸鱼娘 8 态无大桌连体引擎 + 浮出键名三档系统已落地；Phase 2 星光娘待实机验收后推进）
- **前置版本**: v4.0（`spec/11-video-animation-studio.md`）
- **灵感与根因复盘**：对标 [Chingyim/Clack-Clack](https://github.com/Chingyim/Clack-Clack) 的无遮挡完整坐姿与浑然一体观感，彻底根治 v2.1 遗留的四大视觉硬伤：
  1. 独立手臂贴图（`arm_*.png`）自带封闭黑线帽檐，硬贴在长发正前方导致“假肢贴纸感”；
  2. 鼠标移动时手臂肩轴跟随平移导致“视觉脱臼”；
  3. 待机态（`armTypeHover`）与敲键态（`armTypeTap`）贴图造型差异过大导致硬切突兀；
  4. 高耸弧形桌拦腰裁断角色身躯，掩盖了裙摆与围裙的完整坐姿美感。

---

## 1. 核心架构决策（经 `/grill-me` 完整对齐）

1. **核心视觉路线：Clack-Clack 无大桌构图 + 同源连体整图帧（`renderMode: 'unified'`）**
   - 彻底取消内置角色的巨型弧形桌面与独立断臂贴图层，画面改为**完整正面端坐 + 紧凑机械小键盘 + 左侧无线鼠标**，100% 保留精致二次元原画画风且手臂与躯干一笔画成，从根源实现 **0 断臂、0 接缝**。
2. **像素锁定防抖工艺（0.00 px 零漂移红线）**
   - 同一角色的 8 张坐姿整图均以同一张高清无大桌坐姿母版（`1024 × 1024` 规范导出至 `512 × 512` 透明 PNG）为唯一像素基准；
   - 通过「局部蒙版重绘 + 基准像素锚定合成」确保除手臂/手指/击键光效/面部五官变化区之外，**头廓、发丝、呆毛、鲸鱼尾、围裙、键盘外壳与鼠标位置 100% 锁定同一像素坐标**，杜绝切帧抖动或画风漂移。
3. **推进节奏：两阶段稳步交付**
   - **Phase 1（本阶段主线）**：完成 `unified` 无大桌渲染引擎、Clack-Clack 浮出键名三档系统，并以 **「鲸鱼娘 (`whale`)」** 完成全套 8 态素材制作与实机验收（先交付 8 态素材对比预览图确认 0 漂移，再接入主渲染窗口实机体验）；
   - **Phase 2（Phase 1 验收通过后）**：按完全锁定的规范同步升级 **「星光娘 (`starlight`)」**；
   - **自定义宠物工坊边界**：Phase 1 期间保持现有 v4.0 视频动画工坊及历史自定义角色（`sprites` / `rig2d` / `frames` / `smooth`）100% 原样兼容不破坏，待内置新引擎实机满意后再统一升级工坊构图。

---

## 2. 素材规格清单（8 态像素锁定整图 + 既有全身态复用）

以「鲸鱼娘 (`assets/characters/whale/unified/`)」为例，所有坐姿帧均为 `512 × 512` 透明 RGBA PNG（边沿泛洪无损去底，严格保留白色发箍/围裙/键帽内部纯白像素）：

| 资源键 (`assets.*`) | 文件名 | 动作与视觉规格 |
| :--- | :--- | :--- |
| `unifiedIdle` | `unified/idle.png` | 正面完整端坐待机：右手（画面左）自然搭在左侧蓝白无线鼠标上，左手（画面右）轻搭在紧凑机械小键盘右侧，长发垂于肩后，鲸鱼尾露于左下 |
| `unifiedBlink` | `unified/blink.png` | 仅眼部闭眼微笑（与 `idle` 其余像素 100% 锁定一致），用于自然眨眼、摸摸头 `PAT`、打盹 `DOZE` |
| `unifiedTypeLeft` | `unified/type_left.png` | 双爪交替敲键·右臂（画面左）伸向键盘左区拍下键帽 + 冰蓝击键微光，左臂（画面右）微抬蓄势 |
| `unifiedTypeRight` | `unified/type_right.png` | 双爪交替敲键·左臂（画面右）按下键盘右区键帽 + 冰蓝击键微光，右臂（画面左）微抬蓄势 |
| `unifiedMouseClickL` | `unified/mouse_click_l.png` | 右手握左侧无线鼠标食指下压左键 + 冰蓝点击高光，左手轻放键盘 |
| `unifiedMouseClickR` | `unified/mouse_click_r.png` | 右手握左侧无线鼠标中指下压右键 + 粉红点击高光，左手轻放键盘 |
| `unifiedYawn` | `unified/yawn.png` | 坐姿同源打哈欠（仅面部微眯眼张小口打哈欠，身体/双臂/键鼠与 `idle` 100% 像素锁定） |
| `unifiedDaze` | `unified/daze.png` | 坐姿同源发呆（仅面部放空呆萌眼神，其余与 `idle` 100% 像素锁定） |

**无缝复用既有完整无桌素材（无需重做）**：
- `lifted.png`（拎起悬空）、`wall_peek.png`（边缘挂壁探头）、`stretch.png` / `stretch_1.png` / `stretch_3.png`（伸懒腰序列）。

---

## 3. 引擎与交互规格设计

### 3.1 `unified` 无大桌同源整图渲染模式与 60fps 固定肘轴跟鼠（`src/renderer/engine/pet-canvas.js` & `src/renderer/engine/unified-selector.js`）
- 在 `characters.js` 中为升级后的角色标注 `renderMode: 'unified'` 及 `unifiedConfig`（绘制基准尺寸、鼠标点击波纹坐标、键盘浮字锚点、微倾系数与 `mouseArmRig`）；
- **v4.1.1 固定肘轴无接缝 60fps 鼠标跟随层**：
  - 在非敲键态（待机/眨眼/哈欠/发呆/摸头/鼠标点击），将角色拆为「无静态握鼠臂坐姿底图（`*_body.png`，由 `type_right` 同源原画鲸鱼尾无损修补被遮区域）」+「无描边开口肘部的前臂+手+无线鼠标前景层（`mouse_arm_idle/click_l/click_r.png`）」；
  - 前臂网格采用三段连续蒙皮：肘轴以上（`t <= 0`）**严格 0.00px 焊死**、暗藏青无描边渐变融入上臂泡泡袖，彻底消灭接缝与脱臼；前臂段（`0 < t < 1`）保体积弯曲伸缩；手腕以下（`t >= 1`）**100% 刚体随动**，小手与无线鼠标零畸变，在安全范围（`dx ∈ [-24, +4]`, `dy ∈ [-12, +12]`，永不撞击键盘）内以 60fps 物理弹簧顺滑追踪真实鼠标；
  - 鼠标左右键点击波纹实时跟随移动后的鼠标坐标；滚轮触发轻柔前后推动感；开始敲键盘瞬间 0ms 切换回完整双爪敲键整图（`unifiedTypeLeft` / `unifiedTypeRight`）。
- 主渲染循环在 `renderMode === 'unified'` 时：
  - **跳过** `desk-renderer.js`（旧弧形桌）与 `arm-renderer.js`（旧独立断臂层）；
  - **0ms 帧选择优先级**：
    1. 敲键盘活跃期（`pressedKeys.size > 0 || leftExtSpring > 0.15 || keyStrikePulse > 0.08`）：根据按键分区（左区 `left` → `unifiedTypeLeft`，右区 `right` → `unifiedTypeRight`，中区/空格 `mid`/`space` 按 `keyStrikeCount` 奇偶交替），实现真实 Clack-Clack 式双爪交替敲击；
    2. 鼠标点击期（左/右键按下或 `clickPulse > 0.15`）：左键切 `unifiedMouseClickL` + 冰蓝点击环，右键切 `unifiedMouseClickR` + 粉红点击环；
    3. 闲置/互动表情期：`YAWN` → `unifiedYawn`、`DAZE`/`POKE`/`DIZZY` → `unifiedDaze`、`PAT`/`DOZE`/眨眼 → `unifiedBlink`、默认 → `unifiedIdle`；
  - **零漂移体感增强（只做整体微动，绝不拆裂部位）**：
    - 敲键瞬间触发 60–80ms 轻微底部锚定 Q 弹压扁回弹（`scaleX +3% / scaleY -3.5%`），保持键盘底边稳贴桌面；
    - 移动鼠标时整身做极克制柔和的视差微倾（`±1.6°` 以内）与鼠标滚轮微点头反馈；
    - 摸摸头/戳脸/晃晕/投喂/喝水提醒/串门/换班击掌全部兼容复用。

### 3.2 Clack-Clack 招牌「浮出键名」三档隐私系统
- **纯本地映射（`src/renderer/config/keymap.js`）**：新增 `mapVkToKeyLabel(vkCode)`，将 Windows 虚拟键码实时映射为简洁键帽字符（`A–Z`、`0–9`、`SPC`、`↵`、`⌫`、`ESC`、`TAB`、`⇧`、`CTRL`、`ALT`、`↑↓←→` 等）；仅在内存中即时渲染动画粒子，**绝不记录按键历史、不读写剪贴板、不联网上报**。
- **粒子系统扩展（`src/renderer/engine/particles.js`）**：新增 `'keybadge'` 粒子类型，绘制带轻微投影和角色主题描边的圆角小键帽，在敲击位置上方平滑上浮并淡出（生命周期约 `0.72s`，并发上限防止刷屏遮脸）。
- **三档设置开关（`src/main/main.js`、`src/renderer/engine/state-machine.js`、`src/settings/`）**：
  - `features.floatingKeyBadge`: `'key'`（**默认**：显示真实键名） | `'symbol'`（隐私脱敏：随机浮出 `✦` / `♪` / `🐾` / `♡`） | `'off'`（关闭）。
  - 在设置面板「常规与互动」中提供即时生效的三档切换控件，主宠物窗口与配置持久化同步更新。

### 3.3 像素级防穿透与兼容性保障
- `unified` 模式所有整图均为严格透明底 PNG，继续走 `PetCanvasEngine.isOpaqueAt()` 的 3×3 邻域 Alpha 像素检测，确保角色及键鼠实体区域可正常点击/拖拽/拎起、周边透明区域顺滑穿透；
- 未升级的 `starlight`（Phase 1 期间）以及全部历史自定义角色（`sprites` / `rig2d` / `frames` / `smooth`）渲染链路零破坏。

---

## 4. Phase 1 实施计划与验收标准

### 实施步骤
1. **步骤 1（鲸鱼娘 8 态像素锁定素材制作与初验）**：
   - 制作/锁定鲸鱼娘高清无大桌坐姿母版，衍生其余 7 态并执行严格像素对齐与边沿泛洪无损去底；
   - 在 artifact 目录生成「8 态网格总览 + 帧间像素差热力图 / 动画试看」交用户验收，确认 **0 断臂、0 漂移、画风一致** 后进入编码。
2. **步骤 2（渲染引擎与浮出键名实现）**：
   - 扩展 `keymap.js`（`mapVkToKeyLabel`）、`particles.js`（`keybadge`）、`state-machine.js`（`floatingKeyBadge` 三档）、`characters.js`（`whale` 切换 `renderMode: 'unified'`）、`pet-canvas.js`（`unified` 渲染与互动微动）、以及设置页与主进程持久化开关。
3. **步骤 3（自动化测试与实机烟测）**：
   - 新增单元测试覆盖 `mapVkToKeyLabel`、三档隐私脱敏逻辑、`unified` 帧选择优先级与交替敲键逻辑；
   - 运行全量 `node --test tests/*.test.mjs` 与 Electron `--smoke-test` 确认全部通过后，交付用户实机体验。

### 验收标准
1. 鲸鱼娘实机呈现**无巨型弧形桌、完整坐姿露出小鲸鱼围裙与尾巴、双臂与身体浑然一体 0 断臂**；
2. 连续打字时双爪交替敲击键盘且头身/键盘 **0 像素抖动**，键盘上方顺滑浮出圆角键名徽章；
3. 左右键点击可清晰区分左/右点击姿态与彩色波纹，滚轮与移动鼠标手感轻盈自然；
4. 设置页可随时在「显示键名 / 隐私符号 / 关闭」三档间即时切换；
5. 星光娘与全部已有自定义宠物运行无回归，拎起/挂壁/摸头/换班/防鼠标误穿透均正常。
