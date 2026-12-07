# TapMate v2.2 宠物工坊逐槽审阅工作流与内置联网更新规格 (`05-studio-and-updater`)

> **背景**：v2.1 的自定义宠物工坊直接复用了内置女仆装整臂模板换色，导致上传任意风格的二次元/卡通角色时出现“身体风格与手部女仆袖格格不入”的割裂感；同时应用缺乏内置联网检测与更新能力，每次发版需要人工重新下载覆盖。

---

## 1. 自定义宠物工坊 v2.2 升级目标

### 1.1 双轨全流程（审阅通过再创建）
- 严禁在点击生成后直接跳过确认写入宠物库；无论是 **AI 逐张补全** 还是 **手动逐槽上传**，都必须先进入 **素材槽位工作台**：
  1. 逐张查看抠图去背后的透明素材；
  2. 对单张不满意时可单独点击 **🔄 重生成**（可附带单槽位文字修改意见，如“手画小一点”“袖口加上蝴蝶结”），或在任意模式下直接 **上传替换** 该槽位；
  3. 在底部的 **实机合体三态预览器** 中实时切换 `idle / typing / clicking`，结合轻量化 **手臂缩放与肩部 X/Y 微调滑块** 确认贴合度；
  4. 当且仅当 4 个核心必填槽位全部就绪且用户手动点击 **「✅ 确认并生成保存宠物」** 时，才持久化到 `CharacterStore` 并切换上岗。

### 1.2 8 槽位体系（4 核心必填 + 4 可选扩展）
| 槽位 Key | 类型 | 说明 |
| :--- | :--- | :--- |
| `neutralArmless` | **核心必填** | 无垂臂正面 Q 版二头身坐姿主体（兼作 `neutral.png` 头像与基准坐姿） |
| `armMouseIdle` | **核心必填** | 角色专属风格左握鼠双节整臂（肩帽→手肘→角色服饰袖口→Q 版圆手+无线鼠标）；配置后自动毫秒级派生像素对齐的 `armMouseClick`（食指弯曲+主题色左键柔光） |
| `armTypeHover` | **核心必填** | 角色专属风格右待机整臂（往左轻搭胸前桌面，露出右侧小键盘） |
| `armTypeTap` | **核心必填** | 角色专属风格右打字拍键整臂（与左臂袖型镜像对称、无鼠标、短圆小手指轻拍按键；AI 生成时自动附带水平镜像后的 `armMouseIdle` 作为第 2 参考图） |
| `blink` | 可选扩展 | 闭眼/眨眼表情帧（未提供时回退坐姿或动态处理） |
| `stretch` | 可选扩展 | 高举双臂伸懒腰姿态 |
| `lifted` | 可选扩展 | 被拎起悬空全身 Q 版 |
| `wallPeek` | 可选扩展 | 靠屏幕边缘侧身扒墙探头姿态 |

- **手动模式辅助**：每个槽位均配备 **「📋 一键复制提示词」** 按钮，方便用户在外部使用 ChatGPT / 豆包生成后直接上传进对应槽位。
- **独立角色微调参数持久化**：滑块微调的 `armScale`（`0.80–1.25`）、`shoulderDx` / `shoulderDy`（`-15..+15`）写入 `manifest.json` 的 `anchors.fullArms`，在 `registerCustomCharacters` 时与 `SHARED_FULL_ARMS` 合并，**完全隔离不同角色的体型差异**，同时保持旧版自定义角色向后兼容。

---

## 2. 内置联网自动更新与 GitHub Actions 发版

### 2.1 基于 GitHub Releases API 的内置更新器 (`src/main/auto-updater.js`)
- 仓库目标：`Riam-jimmy/TapMate`（通过 `https://api.github.com/repos/Riam-jimmy/TapMate/releases/latest` 查询最新版本）。
- 能力范围：
  1. **启动静默检测**：应用启动约 6 秒后（可通过设置开关 `autoCheckUpdate` 控制）静默检测新版本；有更新时温和弹窗引导打开设置页下载。
  2. **手动检查与进度下载**：托盘菜单「🔄 检查更新...」与设置页「🔄 软件更新」卡片支持即时查新、查看发行说明、按当前运行形态（安装包 NSIS `Setup` / 便携版 `portable`）自动匹配 `.exe` 资产、应用内流式进度条下载，并在下载后校验 PE 文件头（`MZ`）与最小字节数防 HTML 错误页误判。
  3. **可选国内下载加速前缀 (`updateMirror`)**：允许用户配置安全的 `https://` 加速前缀，同时严格校验 `https:` 协议。
  4. **无签名安装兼容**：NSIS 安装包由主进程拉起并退出当前实例完成覆盖安装；便携版则打开所在目录方便用户直接替换。

### 2.2 自动化构建工作流 (`.github/workflows/release.yml`)
- 监听 `v*` 标签推送及手动触发（`workflow_dispatch`），在 `windows-latest` 上自动执行 `npm test` → `npm run build:hook` → `npx electron-builder --win nsis portable --publish never`（显式禁用 electron-builder 在 tag 推送时的隐式发布，避免未配置 `GH_TOKEN` 时构建失败），并将 `TapMate-Setup-*.exe` 与 `TapMate-*-portable.exe` 上传至对应 GitHub Release，与客户端内置更新器无缝闭环。

---

## 3. v2.2.1 主体可用性体检与分部件精细微调

1. **主体独立微调与持久化**：
   - 新增「主体上下偏移 (`-60..+60px`)」与「主体大小缩放 (`70%..140%`)」，持久化至 `manifest.json` 的 `anchors.bodyBottomY`、`anchors.bodyWidth`、`anchors.bodyHeight`。
   - `arm-renderer.js` 中 `renderFullArms` 直接使用 `mouseCfg.scale` / `hoverCfg.scale` / `tapCfg.scale`（不再乘以主体 `bodyWidth / 256` 比例），保证缩放或抬高主体时不会连带放大或缩小左右整臂。
2. **左右手臂独立微调**：
   - 拆分为 **左臂（鼠标手）** `leftArmDx` (`-30..+30`)、`leftArmDy` (`-25..+25`)、`leftArmScale` (`70%..130%`) 与 **右臂（键盘手）** `rightArmDx` (`-30..+30`)、`rightArmDy` (`-25..+25`)、`rightArmScale` (`70%..130%`)，工坊实时预览与实机渲染 1:1 完全一致。
3. **主体图片智能体检与一键自动适配**：
   - 基于 `512 × 512` 去背结果实时检测空图 (`EMPTY_IMAGE`)、背景未抠净 (`BG_NOT_REMOVED`)、被桌面严重遮挡只剩头 (`BURIED_BEHIND_DESK` / `ONLY_HEAD_OR_FULLBODY`)、悬空未贴桌 (`FLOATING_ABOVE_DESK`) 与超宽/过小构图 (`TOO_WIDE_OR_SMALL`)。
   - 当检测存在桌沿遮挡、全身比例偏低或悬空问题时，提供 **「✨ 一键自动适配」** 按角色轮廓自动计算最佳 `bodyOffsetY` 与 `bodyScale`；遇到严重不可用图（背景未去背、空图、严重被桌面吞没未修正）时阻止直接创建。
