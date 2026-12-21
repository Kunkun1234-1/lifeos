# LifeOS 桌面陪伴

真正的 macOS 透明悬浮窗口，保留男孩、小狗、电脑、木板和奶油木色倒计时。
固定视角分层 PNG + Canvas 合成，人物动作用离线切分骨架驱动：`npm run desktop:rig` 按 `scripts/pet-rig/parts.json` 把素材裁成绕枢轴旋转的部件并烘出关节填充层，`renderer/rig.js` 在运行时按位姿摆放；深色背景上不留三角网格接缝。素材来自本项目已确认的桌宠预览；骨架数据缺失时回退到干净原图与整体动作。

## 本机使用

需要 Node.js 22.12+。在项目根目录：

```sh
npm install
npx install-electron --no
npm run desktop:dev
```

生成 macOS Apple 芯片应用、ZIP 和 DMG。

```sh
npm run desktop:package
```

版本号由 `apps/desktop/package.json` 统一管理。打包输出到 `dist/desktop/`。

- `LifeOS-darwin-arm64/LifeOS.app` 是应用本体，首次打开会注册 `lifeos-pet://` 和 `lifeos://` 协议。
- `LifeOS-mac-arm64.zip` 供本地网页下载。
- `LifeOS-mac-arm64.dmg` 用于拖放安装。

开发模式的 `desktop:dev` 不注册 macOS 协议，也不支持设置登录启动。
应用可留在本项目目录运行，或复制到「应用程序」。不要在应用运行时重新打包覆盖它。
脚本优先使用本机开发者签名，无可用身份时回退到 ad-hoc 签名。分发到其他 Mac 前需 Developer ID 签名与公证。

## 项目入口

- 2D 顶栏、3D 家园工具栏：「桌宠」按钮。
- 设置页：桌面陪伴配置卡片。
- 全部功能 → 桌面陪伴，或 `/desktop-pet`：独立配置页，无账户数据。
- 「打开桌宠」仅唤起已有状态；「保存并应用」发送时长、大小、置顶、所有桌面与透明区域穿透设置。
- 网页配置保存在当前浏览器，桌面配置保存在本机；不会自动双向同步。发送配置会覆盖桌面端对应选项，当前阶段时长变化会重置计时。
- 网站不会静默开启登录启动，该选项只能在桌宠内设置。
- 本地 `npm run dev` 提供下载接口；先打包，再从配置页下载。线上站点目前不托管安装包，下载接口返回 404。

## 操作

- 拖动人物：移动系统窗口；松手后限制在所在显示器工作区。
- 点击人物招手、点击小狗互动；陪伴设置中可切换 10 种动作，包括玩游戏、和小狗散步、伸懒腰休息。
- 计时牌上的「工作 / 休息」切换阶段；黄色键开始/暂停，浅色键重置。
- 默认工作 25 分钟、休息 5 分钟，支持 1–180 的整数分钟。
- 暂停动画不会暂停计时；隐藏窗口、休眠恢复、重启均按真实时间计算。
- 一段结束只提示，不自动开始下一段。
- 悬浮设置按钮：打开独立、非模态的设置窗口，自动放在桌宠旁边；调整大小时实时显示效果，关闭设置不会关闭桌宠。可调整时长、大小、动作、置顶、所有桌面、透明区点击穿透、登录启动。
- 右键或菜单栏爪印：设置、切换计时、找回位置、隐藏、返回 LifeOS、退出。
- 桌宠设置中的「返回 LifeOS」默认打开项目线上地址；开发时可通过 `LIFEOS_WEB_URL=http://127.0.0.1:3018/desktop-pet` 指定本地入口。

## 可选的本机模型

在 Apple 芯片 Mac 上，主窗口的猫猫问答可选 Qwen3 4B。点击「用本机模型」后，开启「结合应用数据」即可查知识库、读正文、提出操作草案。关闭问答或点「切回账号连接」会结束本次选择。修改记录前仍需确认。

推理程序使用本机 Metal，按次启动，结束后退出。它不监听端口，也不读取云端模型密钥。LifeOS 的资料检索、对话同步和操作确认仍需要联网。桌宠气泡的独立快捷翻译继续使用其 DeepSeek 连接。

### 构建与安装

1. 准备 CMake 3.24+、Ninja 和 [llama.cpp 源码](https://github.com/ggml-org/llama.cpp/tree/7b923e60af99239b876f33c192b736623ab573cf)。在仓库根目录运行 `LIFEOS_LLAMA_ROOT=/path/to/llama.cpp npm run desktop:package`，安装后启动 LifeOS 一次。未设置此变量的构建会省略本机推理程序。
2. 单独下载 [Qwen3 4B Instruct 2507 的 Q4_K_M 权重](https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/a06e946bb6b655725eafa393f4a9745d460374c9/Qwen3-4B-Instruct-2507-Q4_K_M.gguf)，约 2.5 GB，遵循 [模型许可](https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507/blob/main/LICENSE)。应用和安装包均不包含权重。
3. 运行 `node scripts/install-desktop-model.mjs "$HOME/Downloads/Qwen3-4B-Instruct-2507-Q4_K_M.gguf"`。安装程序以 SHA-256 校验文件，不覆盖已有文件。首次推理前应用会再次校验。重新打开猫猫问答即可选择。
4. 需要释放空间时，先退出应用，仅删除 `~/Library/Application Support/LifeOS/models/Qwen3-4B-Instruct-2507-Q4_K_M.gguf`。如已保留下载的副本，也可以单独清理。

## 账号连接与桌宠问答

### 查知识库和操作 LifeOS

- 在问答气泡或菜单中点「知识库与应用操作」，打开主窗口的猫猫问答。未配置桌宠密钥时，可以直接输入问题并按回车带入草稿。登录后开启「结合应用数据」，即可查笔记或管理记录。默认使用 LifeOS 账号的模型设置。
- 也可以在主窗口猫猫问答的侧栏点「用桌宠模型」，在系统弹窗中授权。窄窗口先打开「历史对话」。仅线上主窗口可以使用这项功能。桌宠使用本机保存的 DeepSeek 连接，直接把问题、上下文和相关资料发往官方接口。LifeOS 会收到模型输出并校验操作，密钥留在电脑上。调用失败后不会自动改用其他连接。
- 授权最多持续 30 分钟或 40 次推理。关闭问答、重新载入网页或点击「切回账号连接」会结束授权。模型拟定的修改仍需核对并点击「确认执行」。要验证是否读到了正文，可以先「搜索知识库『读书』」，再让猫猫「总结第一篇并提取三个任务」。
- 如已在气泡输入问题，点击「知识库与应用操作 · 带入草稿」可将当前输入带到主窗口，核对后再发送。主窗口已有草稿时可选择替换或忽略。有操作等待确认时也可以选择新对话。
- 只传递本次选择的文字，限 2000 字。问题不会出现在网址中。主窗口未登录或仍在加载时，问题留在气泡里，登录后再点一次即可。气泡不会传递翻译原文、历史对话和密钥。

### 普通问答和翻译

- 桌宠旁的对话按钮、陪伴设置和托盘菜单均可打开问答气泡。连接配置收在右上角齿轮中。
- 在其他应用选中英文，按 **⌘⌥T** 读取选中文字并翻译成中文。需要在 macOS「系统设置 → 隐私与安全性 → 辅助功能」允许 LifeOS。某些应用不提供选中文字，可复制后在 AI 窗口点「粘贴原文」，再点「翻译成中文」。未取得选中文字时不会自动发送剪贴板。
- 配置密钥后，按 Enter 发送普通问答，Shift+Enter 换行。支持当前会话上下文、流式回答、停止、复制和清空。关闭应用后不保留气泡对话。
- 连接设置可以保存和更换本机密钥。默认使用 `deepseek-flash`，可选 Flash 深度思考或 `deepseek-v4-pro`。普通问答和翻译请求只发往 `https://api.deepseek.com/chat/completions`，费用由用户的 DeepSeek 账户承担。
- 密钥通过 Electron safeStorage / macOS 钥匙串保护后保存在用户目录 `deepseek-connection-v1.json`（权限 0600），不进入源码、网页配置或安装包。前端只收到是否已配置，不会取回密钥。
- 只有用户主动翻译/提问的文本和当前问答上下文会发送给 DeepSeek；不后台监听剪贴板、不读屏、不执行模型输出。文字单次最多 12,000 字符，网络请求 45 秒超时。
- 原生划词组件由 `scripts/build-desktop-native.mjs` 使用系统 Swift 工具链编译；开发和打包命令都会构建它。需安装 Xcode Command Line Tools。更新本机 ad-hoc 构建后，系统可能要求重新授权辅助功能。
- 可用 `LIFEOS_ELECTRON_ZIP_DIR` 指定包含对应 Electron ZIP 的本地目录进行离线打包。

## 安全与存储边界

- Electron main 创建透明无边框窗口，preload 仅公开白名单 IPC，渲染器不具备 Node.js 权限。
- 只加载本地文件；CSP 禁止网络连接和任意脚本，拦截页面导航与新窗口。
- 协议严格校验地址、动作及配置字段。网页消息不允许任意 URL、命令或文件路径。
- 配置/窗口位置/计时截止时间：`~/Library/Application Support/LifeOS/companion-v1.json`。
- 显示器移除、尺寸变动、系统唤醒时，把窗口约束到可见工作区。
- 透明区按当前 Canvas alpha 命中测试；计时器、设置弹窗和按钮始终可交互。
- 渲染素材及字体位于 `renderer/assets`，字体许可见 `timer-font-license.txt`。
- 目前提供 macOS arm64 打包；Windows、Intel Mac、Linux 未打包验收。

## 验证

```sh
npm run test:desktop
npm run typecheck
npx eslint apps/desktop scripts/package-desktop.mjs src/components/desktop-pet src/app/desktop-pet src/app/api/desktop-pet src/lib/desktop-pet.ts
```

自动测试覆盖墙上时钟计时、暂停恢复、完成一次、重启恢复、设置变更保留运行状态、输入边界、协议校验、多屏窗口约束。
AI 测试覆盖碎片化 UTF-8 流、断流、认证失败、超时、取消、上下文角色与长度校验、密钥加密存储/重启/移除。
原生 UI 验证工作/休息、实际一分钟结束、暂停、置顶开关、拖动保存与重启。
内置浏览器安全策略阻止自动调用自定义协议，因此网页 → 应用唤起仍需手动点击验证；未绕过该策略。

图形回归：用本地静态服务器打开 `apps/desktop/tests/sprite-warp.html`，检查不透明/半透明、静止/变形四组共 102,400 个像素是否出现接缝。拖动区域不绘制焦点外框，按钮和输入框保留键盘焦点提示。
