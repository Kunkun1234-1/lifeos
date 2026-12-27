# LifeOS iOS 壳

Capacitor 8 + Swift Package Manager 的 iOS 应用壳，WebView 默认加载线上站点
`https://lifeos-topaz-chi.vercel.app`，断网时回退到内置 `offline.html`。
首次连接超过 15 秒或停在本地回退页时，会给出原生重试按钮；重试使用当前配置的远程地址（不重载本地占位页）。正常连接、超时、离线和恢复状态可执行 `sh apps/mobile/tests/test-startup.sh` 回归测试。

## 前置条件

需要 Node.js 22.12+，以及从 App Store 安装的 Xcode。首次安装后在项目根目录执行：

```sh
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
sudo xcodebuild -license accept
xcodebuild -runFirstLaunch
xcodebuild -downloadPlatform iOS
```

## 本机使用

在项目根目录：

```sh
npm install
npm run ios:sync   # 同步 Web 资源与插件到 ios 工程
npm run ios:open   # 用 Xcode 打开 ios/App/App.xcodeproj
```

在 Xcode 里选择目标设备后 Run 即可。

开发时指向本地 `next dev`（需要设备与电脑同一局域网）：

```sh
CAP_SERVER_URL=http://<局域网IP>:3000 npm run ios:sync
```

## 签名

- 在 Xcode 的 Signing & Capabilities 中选择付费 Apple Developer Program 团队。
- Bundle ID `com.kunkun1234.lifeos` 需在该团队下注册；Xcode 勾选
  Automatically manage signing 时会自动处理。

## 应用内登录

Google/Apple 登录在 WKWebView 里会被拒绝（`disallowed_useragent`），所以应用内
改走系统浏览器：Web 端调用原生插件 `NativeAuth` 弹出 ASWebAuthenticationSession，
完成后服务端签发一次性 ticket，再通过 `https://lifeos-topaz-chi.vercel.app/native-auth/callback?ticket=…`
回调带回 WebView 换取正常会话。这个 https 回调依赖 Associated Domains 的
`webcredentials:lifeos-topaz-chi.vercel.app`  entitlement（需要 iOS 17.4+），
只有我们签名的应用能拦截；因此线上站点的
`/.well-known/apple-app-site-association`（AASA）必须先生效，应用内
Google/Apple 登录才可用。自定义 scheme 回调（`com.kunkun1234.lifeos://`）只在
非生产环境可用，用于本地 `CAP_SERVER_URL=http://…` 开发调试。
用户名/密码登录直接在 WebView 内完成。

## 陪伴计时（Live Activity / 灵动岛）

`ios/App/CompanionWidget` 是一个 Widget Extension target
（`com.kunkun1234.lifeos.CompanionWidget`，iOS 17），配合 App 内的
`Companion` Capacitor 插件（`ios/App/App/CompanionPlugin.swift`）实现
「陪伴计时」的灵动岛 / 锁屏 Live Activity 与结束提醒。

- Web 侧通过 `Companion.sync(payload)` 把当前计时器 + 配置一次性推给原生，
  `CompanionEngine`（`ios/App/Shared/CompanionEngine.swift`）持久化到
  `UserDefaults` 并按状态 启动/更新/结束 Live Activity、调度
  `companion-end` 本地通知（前台时由 AppDelegate 抑制横幅，Web 自己展示横幅）。
- Live Activity 上的按钮是 `LiveActivityIntent`
  （`ios/App/Shared/CompanionIntents.swift`，App 与 Widget 两个 target 共用），
  在 App 进程执行、复用与 Web 相同的 reducer 语义；结果通过
  `companionAction` 事件（`{timer, open?}`）回传给 Web。
- 深链 `lifeos://companion`（widgetURL）→ `companionAction {open:true}`，
  Web 收到后打开计时 Sheet。

### DEBUG 启动参数（仅 Debug 构建生效）

```sh
xcrun simctl launch <device> com.kunkun1234.lifeos \
  -companionDemo running        # 注入演示状态: running|paused|finished|ending15(15s后结束)
  -companionIntent toggle       # 启动 2s 后执行一次: toggle|reset|switch
  -companionRender /tmp/render  # 用 ImageRenderer 把锁屏/灵动岛视图渲染成 PNG
```

Web 侧另有 dev 钩子：`NODE_ENV!==production` 时打开
`?companionDebug=start1` 会启动一个 1 分钟的工作计时，便于验证
JS→原生 sync 链路：

```sh
CAP_SERVER_URL='http://localhost:3000/tasks?companionDebug=start1' npm run ios:sync
```
