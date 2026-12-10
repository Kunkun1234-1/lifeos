# LifeOS macOS 客户端

原生 macOS（AppKit + WKWebView）应用壳，默认连接本地服务 `http://localhost:3000`，以 1:1 原生桌面比例呈现与网页端一致的完整界面（无 iPad 兼容层 77% 缩放问题）。

## 构建与运行

在项目根目录执行：

```sh
npm run dev          # 启动本地 LifeOS 服务（http://localhost:3000）
npm run macos:open   # 构建 dist/macos/LifeOS.app 并启动
```

仅构建不启动：

```sh
npm run macos:build
```

产物位于 `dist/macos/LifeOS.app`，可直接拖拽到「应用程序」或固定在程序坞使用。

## 功能说明

- **与网页端 1:1 一致**：原生 macOS Retina 渲染、桌面悬停交互、完整 WebGL 3D 家园、本地登录会话持久化。
- **常用 macOS 快捷键**：`⌘R` 刷新、`⇧⌘R` 回首页、`⌘[`/`⌘]` 前进后退、`⌘+`/`⌘-`/`⌘0` 缩放、`⌘C/V/X/A/Z` 编辑、`⌃⌘F` 全屏、`⌘W` 关闭窗口、`⌘Q` 退出。
- **服务地址切换**：菜单栏 `LifeOS → 服务地址` 可在本地开发服（`http://localhost:3000`）、线上站点或自定义地址之间切换；也支持启动时通过环境变量 `LIFEOS_MAC_URL` 指定。
- **原生集成**：支持文件上传/下载弹窗、触控板双指滑动返回，以及直接唤起 `lifeos-pet://` 桌面陪伴应用。
