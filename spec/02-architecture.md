# 02 - 系统架构与技术规范 (Architecture)

## 1. 整体架构

```mermaid
flowchart LR
    subgraph Win32["Windows 原生层"]
        KB["WH_KEYBOARD_LL"]
        MS["WH_MOUSE_LL"]
    end

    subgraph Native["native/input-hook.exe"]
        NH["去重 / 虚拟桌面归一化 / 60Hz 节流"]
    end

    subgraph Main["Electron 主进程 (CommonJS)"]
        IB["input-bridge.js"]
        WM["main.js (透明置顶窗 / 设置持久化)"]
        TR["tray.js (托盘 & 右键菜单)"]
    end

    subgraph Renderer["渲染进程 (Native ESM, 60fps Canvas)"]
        SM["state-machine.js"]
        HO["handover.js"]
        DK["desk-renderer.js"]
        AR["arm-renderer.js"]
        PT["particles.js"]
        PC["pet-canvas.js"]
    end

    KB --> NH
    MS --> NH
    NH -- "stdout JSON Lines" --> IB
    IB -- "IPC: input-event" --> SM
    TR -- "IPC: command" --> HO
    SM --> PC
    HO --> PC
    PC --> DK
    PC --> AR
    PC --> PT
```

---

## 2. 目录结构

```text
pet_cat/
├── AGENTS.md
├── package.json
├── spec/
│   ├── README.md
│   ├── 01-requirements.md
│   └── 02-architecture.md
├── native/
│   ├── InputHook.cs              # Win32 低级键鼠钩子源码 (.NET 4.x)
│   └── input-hook.exe            # 编译产物
├── scripts/
│   ├── build-hook.ps1            # 使用 csc.exe 编译与冒烟脚本
│   └── process-assets.py         # 绿幕去背、Despill 与基准对齐脚本
├── assets/
│   ├── tray-icon.png             # 64x64 托盘图标
│   ├── reference/                # 角色三视图设定图
│   ├── raw/                      # AI 生成原始素材 (绿幕背景)
│   └── characters/
│       ├── whale/                # 鲸鱼娘透明分层 PNG
│       └── starlight/            # 星光娘透明分层 PNG
├── src/
│   ├── main/
│   │   ├── main.js
│   │   ├── tray.js
│   │   └── input-bridge.js
│   ├── preload/
│   │   └── preload.js
│   └── renderer/
│       ├── package.json          # {"type": "module"}
│       ├── index.html
│       ├── styles.css
│       ├── app.js
│       ├── config/
│       │   ├── characters.js
│       │   └── keymap.js
│       └── engine/
│           ├── spring.js
│           ├── particles.js
│           ├── state-machine.js
│           ├── handover.js
│           ├── desk-renderer.js
│           ├── arm-renderer.js
│           └── pet-canvas.js
└── tests/
    ├── keymap.test.mjs
    ├── state-machine.test.mjs
    └── handover.test.mjs
```

---

## 3. 原生钩子通信协议 (JSON Lines)

`native/input-hook.exe` 向 `stdout` 逐行输出精简 JSON 对象：

| 事件类型 | 字段格式 | 说明 |
| :--- | :--- | :--- |
| 键盘按下 | `{"t":"kd","k":65}` | `k` 为 Windows Virtual-Key Code（过滤长按自动重复） |
| 键盘松开 | `{"t":"ku","k":65}` | `k` 为 Windows Virtual-Key Code |
| 鼠标移动 | `{"t":"mm","x":0.452,"y":0.618}` | 虚拟桌面多屏归一化坐标 `[0, 1]`，16ms 节流 |
| 鼠标按下 | `{"t":"md","b":"l"}` | `b` 为 `"l"` / `"r"` / `"m"` |
| 鼠标松开 | `{"t":"mu","b":"l"}` | `b` 为 `"l"` / `"r"` / `"m"` |
| 鼠标滚轮 | `{"t":"mw","d":1}` | `d` 为 `1`（向上）或 `-1`（向下） |

---

## 4. 美术分层与坐标规范

1. **透明画布规格**：每个角色的所有表情立绘（`neutral.png`、`blink.png`、`yawn.png`、`daze.png`、`stretch.png`、`wave.png`）统一标准化为 `512 × 512` 透明 PNG，人物底部统一对齐至 `y = 488`、水平居中，确保表情差分切换零像素跳变；伸懒腰 (`STRETCH`) 使用双侧去垂臂的 `stretch.png` + 肩后动态高举双臂，换班挥手 (`wave`) 使用单侧去右垂臂的 `wave.png` + 动态挥手，确保任意动作均严格保持双臂数量一致。
2. **绿幕去背与本地表情合成管线**（`scripts/process-assets.py`）：
   - 原始生成图采用纯亮绿背景（`#00FF00`），通过强纯绿种子与四边连通洪泛去背（覆盖发丝/呆毛/星环内封闭绿孔）+ 边缘 Green Despill 消除绿边，100% 保留白色蕾丝与眼睛高光。
   - 针对对齐后的角色面部区域，支持基于刘海发丝保护掩码与周围皮肤邻域扩散修复（Inpainting）的本地表情差分迁移与矢量超采样合成。
3. **Canvas 逻辑坐标系与防穿帮裁剪**：主画布逻辑尺寸固定为 `420 × 380`（按 `devicePixelRatio` 高分屏放大绘制），分层渲染顺序如下：
   1. 后景柔光与幻想气泡（伸懒腰时先于角色绘制肩后高举双臂）
   2. 角色后景配件（鲸鱼娘动态尾巴 / 星光娘悬浮旋转星环）
   3. 角色主体与表情立绘（正常坐姿启用桌面下缘裁剪遮罩隐藏原画垂手与裙摆；空中换班跃起时自动叠加云朵柔光托底）
   4. 前景斜透视桌面 + 4 分区发光小机械键盘 + 鼠标垫 + 迷你无线鼠标
   5. 柔性左手（收回身前桌后 / 伸出敲击）与柔性右手（随鼠标同步移动与点击）
   6. 前景粒子特效（水花 / 泡泡 / 星屑 / 爱心 / 泪珠 / Zzz）与换班小气泡
