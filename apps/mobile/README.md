# LifeOS iOS 壳

Capacitor 8 + Swift Package Manager 的 iOS 应用壳，WebView 默认加载线上站点
`https://lifeos-topaz-chi.vercel.app`，断网时回退到内置 `offline.html`。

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
