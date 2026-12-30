# TapMate v4.3 完整全身伸懒腰修复、星光娘升级与 Gemini 娘登场规格

- **状态**: 已完成（Completed；星光娘 / Gemini 娘真全身立绘待生图 503 恢复后可选补全）
- **前置版本**: v4.2（`spec/13-dual-mode-living-pet.md`）
- **参考资料**: [Gemini 娘：形象與角色檔案 | Gender Swap AI](https://genderswapai.com/zh-TW/ai-gijinka/gemini)（ZipZipPipe 非官方拟人化设定）

---

## 1. 本阶段 3 大核心目标

1. **修复鲸鱼娘自由态伸懒腰下半身缺失** ✅
   - 原 `FREE_IDLE` 伸懒腰复用了旧版半身切底图 `stretch.png`；
   - 基于 `assets/raw/whale/full/stand_raw.jpg` 生成像素锁定的**完整 Q 版全身伸懒腰** `assets/characters/whale/full/stretch.png`（露出完整裙摆、鲸鱼尾、白短袜与玛丽珍小皮鞋），并在 `pet-canvas.js` 恢复 `fullStretch` 脚底柔和接地投影。
2. **升级「星光娘 (`starlight`)」为 v4.2 无大桌引擎** ✅
   - 切换 `renderMode: 'unified'`，彻底告别旧版弧形桌与断臂贴纸；
   - 具备无大桌工作底图、`60fps` 固定肘轴鼠标跟随（薰衣草紫白鼠标）、`60fps` 弹性独立双敲键盘前臂（深靛紫罗兰金绣袖）、星光紫/暖星金点击波纹及独立眼部/头部配饰锚点（`workEyeAnchor: { x: -3.9, y: -184.4, scale: 0.90 }`）；
   - 已修复 `type_left` 蓝发与鲸鱼尾残留问题；由于当前未生成独立真全身立绘，暂不挂载半身图作为 `fullStand`，防止出现下半身缺失。
3. **新增第 3 位内置角色「Gemini 娘 (`gemini`)」与极光星芒小 UI** ✅
   - 融合 ZipZipPipe 设定经典特征：**蓝紫色猫耳（粉白内耳绒）+ 粉紫渐层毛茸茸猫尾 + 异色瞳（左眼洋红玫瑰粉、右眼璀璨星金黄）+ 极光蓝紫粉幻彩渐变双马尾长发 + 原画四角星蝴蝶结发饰 + 深靛紫/白/金边女仆裙**；
   - 同步接入 `CHARACTERS.gemini`、`character-store.js`、`main.js`、`tray.js`、`settings.js` 与 `settings.css`（极光渐变角色卡片）；
   - 新增桌面右上角**「Gemini 极光星芒小 UI」**（`#gemini-micro-ui`）：仅在 Gemini 娘值班时显现，默认收敛为 28×28px 极光呼吸四角星 `✦` 按钮，点击展开毛玻璃快捷面板（摸头 / 换装 / 投喂 / 换班），并兼容鼠标透明穿透防止误点穿。

---

## 2. 验收标准

1. 鲸鱼娘自由全身态触发伸懒腰时，**从呆毛到小皮鞋完整呈现且有脚底接地影**；
2. 鲸鱼娘、星光娘与 Gemini 娘均接入 `renderMode: 'unified'` 无大桌引擎，0 断臂、敲键零卡手、滑鼠 60fps 平滑跟随；
3. 托盘菜单、右键菜单、宠物库及换班击掌支持「鲸鱼娘 / 星光娘 / Gemini 娘」三位内置角色自由切换；
4. 全部单元测试（79/79）与 Electron `--smoke-test` 通过，输出三角色实机多态验收总览图。

---

## 3. 验收与细节修复记录

- **白袜子/蕾丝/鞋面误抠修复**：排查发现旧腿缝清理逻辑误将 `x ∈ [480, 544)` 内的白袜、鞋背及裙摆白蕾丝清成透明；已改为逐行检测真实左右描边夹缝，并重绘验收鲸鱼娘全套 6 张 `full/` 立绘（`stand`、`stretch`、`sip_tea`、`blink`、`yawn`、`daze`）。
- **休息 → 工作切换卡顿修复**：清除 `pet-canvas.js` 中 3 处误清零 `this.lastUpdateNowMs = 0`；增加图片异步 `img.decode()` 预解码；过渡期采用 `smoothstep`（240ms/180ms）、跳过 96 次三角形 `clip()` 网格变形、仅在主显层绘制 1 次变装配件，并在 `unified-selector.js` 增加 `WeakMap` 紧包围盒离屏缓存（纹理面积减少约 93%）。实测过渡帧耗时由 `max 2.2ms / avg 0.52ms` 降至 `max 0.8ms / avg 0.35ms`。
- **托盘与设置页体验完善**：在 `tray.js` 新增「🎀 魔法变装」持久化单选子菜单及全身自由动作预览入口；同步 `settings.html` 版本文案至 `v4.3` / `180ms`；完成 Gemini 娘 5 款魔法配饰与星光娘 `lifted.png` 透明通道核验。

- **Gemini 娘升级为豆包 Seedream 5.5 原生 ZipZipPipe 满血双形态** ✅：
  - 通过 `cua-driver` 驱动桌面端豆包 `Seedream 5.5` 基于 ZipZipPipe 立绘与鲸鱼娘布局参考图生成 4 张 `1536×1536` 超清原画：键鼠工作待机、完整全身站立（已清除多余第 2 条尾巴与水印）、完整全身伸懒腰、完整全身捧极光波霸奶茶；
  - 无损抠图（严格逐行描边夹缝法去腿缝，3x 放大洋红棋盘格验证白泡泡袜与裙摆白蕾丝 100% 实心无破洞），重建 `gemini/unified/` 21 张原生和风宽袖层与 `gemini/full/` 6 张全身表情图，正式解锁 `gemini` 双形态自由待机与全身拎起！

- **星光娘升级为豆包 Seedream 5.5 原画级满血双形态** ✅：
  - 通过 `cua-driver` 驱动桌面端豆包 `Seedream 5.5` 基于星光娘白底参考图生成 `full/stand_seedream_raw.png`、`full/stretch_seedream_raw.png`、`full/sip_tea_seedream_raw.png`（`1536×1536` 超清原画）；
  - 无损去水印 + 逐行描边夹缝法去腿缝（3x 放大洋红棋盘格验证白短袜、白蕾丝裙摆、玛丽珍鞋面 100% 实心无破洞），生成 `starlight/full/{stand,stretch,sip_tea,blink,yawn,daze}.png`，正式解锁三位内置角色（鲸鱼娘 / 星光娘 / Gemini 娘）全部 **100% 原画级满血双形态**！

- **星月丝绒睡帽贴图全面升级** ✅：
  - 替换原程序化纯色三角矢量睡帽，通过桌面端豆包 `Seedream 5.5` 生成 `1536×1536` 高精赛璐璐丝绒星月毛绒睡帽原画（`assets/raw/costumes/nightcap_raw.png`）；
  - 使用连通域丝绒掩膜精准变色（100% 隔离奶白羊羔绒毛边、内衬阴影、毛球与金绣弯月星星，零紫粉溢色与白边破洞），并裁除斜仰视露出的冷灰内衬开口以保留圆润贴头的前排奶白羊羔绒毛边，产出三款角色专属主题贴图：`assets/costumes/nightcap_whale.png`（冰蓝）、`nightcap_starlight.png`（薰衣草紫）、`nightcap_gemini.png`（极光蓝紫粉渐变）；
  - 接入 `costume-renderer.js` 与 `pet-canvas.js`（以帽口中心 `(0.35, 0.61)` 为旋转锚点，预加载 + `img.decode()`，保留矢量兜底以兼容无 DOM 单元测试），并在 `characters.js` 中为鲸鱼娘、星光娘、Gemini 娘的 `work` / `full` / `stretch` 三态逐一配置专属 `nightCapPlacement` 参数（避开鲸鳍、翅膀蝴蝶结与 Gemini 娘双猫耳/四角星）；在 `package.json` `build.files` 中纳入 `assets/costumes/**/*`。

## 4. 全套 5 款原画级魔法变装升级（v4.3.0 正式版）

- **全 5 款高精原画母版**（桌面端豆包 `Seedream 5.5` 生成，`1536×1536` 无背景纯净原画，存放在 `assets/raw/costumes/`）：
  - `nightcap`（丝绒星月毛绒睡帽 — 贴头前缘去内衬开口优化）
  - `beret`（软糯毛呢蝴蝶结海军贝雷帽）
  - `crown`（香槟金珍珠宝石星光小皇冠）
  - `headphones`（正面对称 Q 版宽头梁展开无线 3D 音乐耳机，不夹眼、零变形）
  - `sunglasses`（对称圆润渐变酷炫墨镜，带星光反光）
- **15 张角色专属主题贴图**（`assets/costumes/{type}_{whale,starlight,gemini}.png`）：冰蓝（鲸鱼娘）、薰衣草紫（星光娘）、极光蓝紫粉渐变（Gemini 娘），全部经过高对比洋红/石板灰棋盘格透明通道核验。
- **逐人逐态精确锚点**：在 `characters.js` 中为 3 位角色 × 3 种姿态（`work` / `full` / `stretch`）独立配置 `costumePlacements`，避免遮挡大眼、压歪猫耳、漏出尴尬呆毛圈。
- **换装互动体验升级**：切换变装时播放角色主题色星芒爆发与轻快 Q 弹回弹，皇冠带星芒闪烁、墨镜带周期星光一闪、耳机带柔光呼吸律动；`package.json` `build.files` 已纳入 `assets/costumes/**/*`。

## 5. 本阶段圆满达成

- 三位内置角色均已具备无大桌 `unified` 工作态、60fps 跟鼠/敲键、完整全身 `FREE_IDLE`（含完整伸懒腰与喝奶茶）、5 款双态原画级魔法变装与持久化托盘菜单；全量 79 项单测与 Electron `--smoke-test` 均通过，正式发布 **`v4.3.0`**！
