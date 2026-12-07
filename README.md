# TapMate

Bongo Cat 风格的 Windows 桌面键鼠映射宠物。应用以透明置顶窗口常驻桌面，实时同步后台任意窗口中的键盘敲击与鼠标移动/点击，并在闲置时播放日常动画。内置「鲸鱼娘」与「星光反重力小精灵女仆」两位角色，支持换班、桌面挂壁探头、自定义宠物工坊与内置自动更新。

## 功能特性

### 键鼠映射

- **键盘映射**：屏幕右侧 180° 翻转机械小键盘，虚拟键码划分为 `left` / `mid` / `right` / `space` 四个键区。左手以高响应阻尼弹簧伸出拍击对应键区并亮起主题柔光，全部松开约 `140ms` 后收回。
- **鼠标映射**：屏幕左侧 180° 翻转鼠标与迷你鼠标垫，右手呈正面 3/4 弓指握鼠，随鼠标在虚拟桌面内全范围跟随；左右键分别呈现点击环与波纹反馈。
- **全局钩子**：基于 Win32 低级键鼠钩子（`WH_KEYBOARD_LL` / `WH_MOUSE_LL`）实现，原生进程去重、多屏归一化与 60Hz 节流，后台窗口亦可驱动动画。

### 角色与动画

- **双角色**：鲸鱼娘（深海冰蓝主题）与星光娘（极光紫粉主题），画风与描边体系统一。
- **换班小剧场**：约 `1.9s` 的告别 → 空中击掌 → 落座接班三段动画，伴随粒子与桌面主题色过渡。
- **闲置状态机**：`ACTIVE` / `IDLE_CALM` / `YAWN` / `STRETCH` / `DAZE` / `DOZE` / `STARTLED` 按时轮播，任意键鼠输入可即时打断。
- **互动状态**：拖拽拎起（`DRAGGED`）、摸头（`PAT`）、戳脸（`POKE`）、屏幕边缘挂壁与探头（`WALL_HANG` / `WALL_PEEK`）。
- **创意互动**：疯狂打字「燃起来」、退格/回车/滚轮彩蛋、投喂小零食、久坐喝水举牌、伙伴串门与深夜睡帽，可在设置中独立开关。

### 宠物工坊 v2.2.1

- **8 槽位体系**：4 个核心必填槽位（无臂主体、握鼠整臂、待机整臂、打字整臂）+ 4 个可选扩展槽位（眨眼、伸懒腰、拎起、扒墙）。
- **逐槽审阅工作流**：AI 逐张补全或手动逐槽上传后，必须先进入素材槽位工作台逐张查看、单槽重生成/替换，并在实机合体三态预览器中确认，才会写入宠物库。
- **双模式生成**：本地零配置 Canvas 去背与主色提取；AI 精绘模式可对接自备的 Gemini 或 OpenAI 兼容图像接口。
- **精细微调**：主体上下偏移与大小缩放、左右手臂独立位移与缩放，参数按角色隔离持久化。
- **主体可用性体检**：识别空图、背景未抠净、被桌面遮挡、悬空与构图异常，并提供一键自动适配。

### 更新与发布

- 内置基于 GitHub Releases API 的更新器：启动静默检测、手动查新、按安装包/便携版形态匹配资产、应用内流式下载与 PE 文件头校验，支持可选的 `https://` 下载加速前缀。
- GitHub Actions 监听 `v*` 标签，自动执行测试、原生钩子编译、Windows 安装包与便携版构建，并上传至对应 Release。详见 [`.github/workflows/release.yml`](./.github/workflows/release.yml)。

## 环境要求

| 场景       | 要求                                          |
| :------- | :------------------------------------------ |
| 运行已打包程序  | Windows 10/11 x64，无需安装 Node.js              |
| 本地开发与调试  | Node.js 22、npm                              |
| 编译原生键鼠钩子 | Windows `.NET Framework 4.x`（需存在 `csc.exe`） |
| 重新生成美术素材 | Python 3 + `numpy` + `Pillow`               |

## 快速开始

```bash
# 安装依赖
npm install

# 编译原生钩子并启动应用
npm run build:hook
npm start

# 运行单元测试（当前 33 项）
npm test
```

打包 Windows 程序：

```bash
# 标准安装版（NSIS）+ 免安装目录版
npm run build:exe

# 便携版单文件
npm run build:portable

# 仅重新处理美术素材（需要 Python 依赖）
npm run process:assets
```

产物默认输出至 `dist/`：

- `dist/TapMate-Setup-<version>.exe`：标准安装版
- `dist/win-unpacked/TapMate.exe`：绿色目录版
- `dist/TapMate-<version>-portable.exe`：便携版

## 操作说明

| 入口     | 操作                                      |
| :----- | :-------------------------------------- |
| 宠物实体   | 左键按住拖拽移动；单击摸头/戳脸；双击触发换班                 |
| 屏幕左右边缘 | 拖至边缘 `28px` 内松手可磁吸挂壁，悬停或点击探头            |
| 托盘图标   | 换班、窗口缩放（75%/100%/125%/150%）、锁定鼠标穿透、始终置顶 |
| 托盘菜单   | 闲置表演预览、检查更新、重置窗口位置、打开设置、退出              |
| 设置窗口   | 常规与互动、宠物工坊、AI 生图配置、软件更新四个页签             |

透明区域自动鼠标穿透，仅实体区域响应拖拽、双击与右键菜单；窗口位置与设置会自动持久化。

## 技术架构

```text
Win32 低级键鼠钩子
  -> native/input-hook.exe（去重 / 归一化 / 60Hz 节流，stdout JSON Lines）
  -> src/main/input-bridge.js（IPC: input-event）
  -> src/main/main.js（透明置顶窗 / 设置持久化）
  -> src/renderer/（Native ESM，60fps Canvas 状态机与分层渲染）

托盘/设置命令 -> src/main/tray.js -> IPC -> src/renderer/engine/handover.js -> 画布
```

- **主进程**：CommonJS，负责窗口、原生钩子子进程、设置与自定义角色持久化、托盘菜单、自动更新与安装器调用。
- **渲染进程**：Native ESM，逻辑画布 `420 × 380`，按 `devicePixelRatio` 高分屏绘制；状态机、弹簧、粒子、手臂与桌面分层渲染。
- **原生层**：`native/InputHook.cs` 使用 `/target:exe` 编译以保障 `stdout` 管道通信，由主进程以 `windowsHide: true` 隐藏拉起，避免控制台黑框。
- **通信协议**：逐行 JSON，事件包含 `kd` / `ku` / `mm` / `md` / `mu` / `mw`。

## 目录结构

```text
TapMate/
├── AGENTS.md                  # 项目协作与开发规范
├── README.md                  # 本文件
├── RELEASES.md                # 版本发布记录
├── spec/                      # 需求、架构与升级规格（单一事实来源）
├── native/                    # Win32 键鼠钩子源码与编译产物
├── scripts/                   # 钩子编译、素材处理与打包后处理脚本
├── assets/
│   ├── characters/            # 角色透明分层贴图（whale / starlight）
│   ├── raw/                   # AI 生成原始素材与旧版归档
│   ├── reference/             # 角色设定与动作参考
│   └── tray-icon.png
├── src/
│   ├── main/                  # Electron 主进程模块
│   ├── preload/               # 安全 IPC 桥接
│   ├── renderer/              # 画布引擎、配置与交互
│   └── settings/              # 设置与宠物工坊独立窗口
├── tests/                     # node:test 单元测试
└── .github/workflows/         # Windows 自动构建与发版工作流
```

## 数据与隐私

- 自定义角色清单存储于 `%APPDATA%\tapmate\custom-characters\manifest.json`，通过白名单校验的 `tapmate-custom://` 协议加载。
- 全局钩子仅实时提取虚拟键码、按键状态、鼠标按钮与归一化坐标用于本地动画。**不记录按键历史、不保存击键日志、不向网络传输任何输入数据**。
- 主程序退出时立即卸载系统钩子并销毁子进程。
- AI 生图模式仅在用户主动配置并使用自备 API 凭据时调用外部图像接口，与键鼠输入无关。

## 版本与文档

- 功能代际与发布记录见 [`RELEASES.md`](./RELEASES.md)。
- 需求规格：[`spec/01-requirements.md`](./spec/01-requirements.md)
- 系统架构：[`spec/02-architecture.md`](./spec/02-architecture.md)
- v2.0 升级：[`spec/03-v2-upgrade.md`](./spec/03-v2-upgrade.md)
- v2.1 整臂重绘：[`spec/04-arm-redesign.md`](./spec/04-arm-redesign.md)
- v2.2 工坊与更新器：[`spec/05-studio-and-updater.md`](./spec/05-studio-and-updater.md)
