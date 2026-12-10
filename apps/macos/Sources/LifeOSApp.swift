import AppKit
import WebKit

private let defaultLocalURL = "http://localhost:3000"
private let productionURL = "https://lifeos-topaz-chi.vercel.app"
private let serverURLKey = "LifeOS.ServerURL"
private let pageZoomKey = "LifeOS.PageZoom"

final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    private var window: NSWindow!
    private var webView: WKWebView!
    private var titleObservation: NSKeyValueObservation?
    private var localMenuItem: NSMenuItem?
    private var prodMenuItem: NSMenuItem?
    private var customMenuItem: NSMenuItem?
    private var pendingTargetURL: URL?

    private var currentServerURLString: String {
        if let env = ProcessInfo.processInfo.environment["LIFEOS_MAC_URL"]?.trimmingCharacters(in: .whitespacesAndNewlines),
           !env.isEmpty,
           URL(string: env) != nil {
            return env
        }
        if let saved = UserDefaults.standard.string(forKey: serverURLKey),
           !saved.isEmpty,
           URL(string: saved) != nil {
            return saved
        }
        return defaultLocalURL
    }

    private var currentServerURL: URL {
        URL(string: currentServerURLString) ?? URL(string: defaultLocalURL)!
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        setupMenus()
        setupWindow()
        loadServerHome()
        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag {
            window.makeKeyAndOrderFront(nil)
        }
        return true
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        false
    }

    // MARK: - Window & WebView

    private func setupWindow() {
        let visible = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let defaultWidth = min(1440, max(1080, floor(visible.width * 0.90)))
        let defaultHeight = min(920, max(720, floor(visible.height * 0.90)))
        let originX = visible.origin.x + floor((visible.width - defaultWidth) / 2)
        let originY = visible.origin.y + floor((visible.height - defaultHeight) / 2)

        window = NSWindow(
            contentRect: NSRect(x: originX, y: originY, width: defaultWidth, height: defaultHeight),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "LifeOS"
        window.minSize = NSSize(width: 420, height: 560)
        window.collectionBehavior = [.fullScreenPrimary]
        window.backgroundColor = NSColor(calibratedRed: 0.961, green: 0.965, blue: 0.933, alpha: 1.0)
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.setFrameAutosaveName("LifeOSMainWindow")

        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.preferences.javaScriptCanOpenWindowsAutomatically = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.allowsAirPlayForMediaPlayback = true
        config.applicationNameForUserAgent = "Version/18.0 Safari/605.1.15"

        webView = WKWebView(frame: window.contentView?.bounds ?? .zero, configuration: config)
        webView.autoresizingMask = [.width, .height]
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.allowsMagnification = false
        if #available(macOS 13.3, *) {
            webView.isInspectable = true
        }

        let savedZoom = UserDefaults.standard.double(forKey: pageZoomKey)
        if savedZoom >= 0.5 && savedZoom <= 2.5 {
            webView.pageZoom = savedZoom
        } else {
            webView.pageZoom = 1.0
        }

        titleObservation = webView.observe(\.title, options: [.new]) { [weak self] view, _ in
            DispatchQueue.main.async {
                let raw = view.title?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
                self?.window.title = raw.isEmpty ? "LifeOS" : raw
            }
        }

        window.contentView = webView
        window.makeKeyAndOrderFront(nil)
    }

    private func loadServerHome() {
        let url = currentServerURL
        pendingTargetURL = url
        updateServerMenuCheckmarks()
        webView.load(URLRequest(url: url))
    }

    // MARK: - Menus

    private func setupMenus() {
        let mainMenu = NSMenu()

        // App Menu
        let appMenuItem = NSMenuItem()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "关于 LifeOS", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())

        let serverMenuItem = NSMenuItem(title: "服务地址", action: nil, keyEquivalent: "")
        let serverMenu = NSMenu(title: "服务地址")

        let localItem = NSMenuItem(title: "本地开发服 (localhost:3000)", action: #selector(useLocalServer), keyEquivalent: "")
        localItem.target = self
        serverMenu.addItem(localItem)
        localMenuItem = localItem

        let prodItem = NSMenuItem(title: "线上站点 (lifeos-topaz-chi.vercel.app)", action: #selector(useProductionServer), keyEquivalent: "")
        prodItem.target = self
        serverMenu.addItem(prodItem)
        prodMenuItem = prodItem

        let customItem = NSMenuItem(title: "自定义地址…", action: #selector(promptCustomServer), keyEquivalent: "")
        customItem.target = self
        serverMenu.addItem(customItem)
        customMenuItem = customItem

        serverMenu.addItem(.separator())
        let openBrowserItem = NSMenuItem(title: "在浏览器中打开当前页", action: #selector(openInBrowser), keyEquivalent: "")
        openBrowserItem.target = self
        serverMenu.addItem(openBrowserItem)

        serverMenuItem.submenu = serverMenu
        appMenu.addItem(serverMenuItem)

        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "隐藏 LifeOS", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        let hideOthers = appMenu.addItem(withTitle: "隐藏其他", action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
        hideOthers.keyEquivalentModifierMask = [.command, .option]
        appMenu.addItem(withTitle: "全部显示", action: #selector(NSApplication.unhideAllApplications(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "退出 LifeOS", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appMenuItem.submenu = appMenu
        mainMenu.addItem(appMenuItem)

        // Edit Menu (essential for copy/paste/undo/select-all in WebView inputs)
        let editMenuItem = NSMenuItem()
        let editMenu = NSMenu(title: "编辑")
        editMenu.addItem(withTitle: "撤销", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(withTitle: "重做", action: Selector(("redo:")), keyEquivalent: "Z")
        editMenu.addItem(.separator())
        editMenu.addItem(withTitle: "剪切", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "拷贝", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "粘贴", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "全选", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editMenuItem.submenu = editMenu
        mainMenu.addItem(editMenuItem)

        // View Menu
        let viewMenuItem = NSMenuItem()
        let viewMenu = NSMenu(title: "显示")

        let backItem = NSMenuItem(title: "返回", action: #selector(goBack), keyEquivalent: "[")
        backItem.target = self
        viewMenu.addItem(backItem)

        let forwardItem = NSMenuItem(title: "前进", action: #selector(goForward), keyEquivalent: "]")
        forwardItem.target = self
        viewMenu.addItem(forwardItem)

        viewMenu.addItem(.separator())

        let reloadItem = NSMenuItem(title: "刷新页面", action: #selector(reloadPage), keyEquivalent: "r")
        reloadItem.target = self
        viewMenu.addItem(reloadItem)

        let homeItem = NSMenuItem(title: "回到首页", action: #selector(reloadHome), keyEquivalent: "R")
        homeItem.target = self
        viewMenu.addItem(homeItem)

        viewMenu.addItem(.separator())

        let zoomInItem = NSMenuItem(title: "放大", action: #selector(zoomIn), keyEquivalent: "+")
        zoomInItem.target = self
        viewMenu.addItem(zoomInItem)

        let zoomInEqItem = NSMenuItem(title: "放大", action: #selector(zoomIn), keyEquivalent: "=")
        zoomInEqItem.target = self
        zoomInEqItem.isHidden = true
        viewMenu.addItem(zoomInEqItem)

        let zoomOutItem = NSMenuItem(title: "缩小", action: #selector(zoomOut), keyEquivalent: "-")
        zoomOutItem.target = self
        viewMenu.addItem(zoomOutItem)

        let zoomResetItem = NSMenuItem(title: "实际大小", action: #selector(zoomReset), keyEquivalent: "0")
        zoomResetItem.target = self
        viewMenu.addItem(zoomResetItem)

        viewMenu.addItem(.separator())
        let fullScreenItem = NSMenuItem(title: "进入全屏", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        fullScreenItem.keyEquivalentModifierMask = [.command, .control]
        viewMenu.addItem(fullScreenItem)

        viewMenuItem.submenu = viewMenu
        mainMenu.addItem(viewMenuItem)

        // Window Menu
        let windowMenuItem = NSMenuItem()
        let windowMenu = NSMenu(title: "窗口")
        windowMenu.addItem(withTitle: "最小化", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windowMenu.addItem(withTitle: "缩放", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        windowMenu.addItem(withTitle: "关闭窗口", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        windowMenu.addItem(.separator())
        windowMenu.addItem(withTitle: "前置全部窗口", action: #selector(NSApplication.arrangeInFront(_:)), keyEquivalent: "")
        windowMenuItem.submenu = windowMenu
        mainMenu.addItem(windowMenuItem)

        NSApp.mainMenu = mainMenu
        NSApp.windowsMenu = windowMenu
        updateServerMenuCheckmarks()
    }

    private func updateServerMenuCheckmarks() {
        let current = currentServerURLString
        localMenuItem?.state = (current == defaultLocalURL) ? .on : .off
        prodMenuItem?.state = (current == productionURL) ? .on : .off
        let isCustom = current != defaultLocalURL && current != productionURL
        customMenuItem?.state = isCustom ? .on : .off
        customMenuItem?.title = isCustom ? "自定义地址 (\(current))…" : "自定义地址…"
    }

    // MARK: - Actions

    @objc private func useLocalServer() {
        UserDefaults.standard.set(defaultLocalURL, forKey: serverURLKey)
        loadServerHome()
    }

    @objc private func useProductionServer() {
        UserDefaults.standard.set(productionURL, forKey: serverURLKey)
        loadServerHome()
    }

    @objc private func promptCustomServer() {
        let alert = NSAlert()
        alert.messageText = "设置 LifeOS 服务地址"
        alert.informativeText = "输入本地开发服地址（例如 http://localhost:3000）或部署域名："
        alert.addButton(withTitle: "连接")
        alert.addButton(withTitle: "取消")

        let input = NSTextField(frame: NSRect(x: 0, y: 0, width: 340, height: 24))
        input.stringValue = currentServerURLString
        alert.accessoryView = input

        if alert.runModal() == .alertFirstButtonReturn {
            let trimmed = input.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
            guard let parsed = URL(string: trimmed),
                  let scheme = parsed.scheme?.lowercased(),
                  scheme == "http" || scheme == "https",
                  parsed.host != nil else {
                let err = NSAlert()
                err.messageText = "地址格式不正确"
                err.informativeText = "请输入完整的 http:// 或 https:// 地址。"
                err.runModal()
                return
            }
            UserDefaults.standard.set(trimmed, forKey: serverURLKey)
            loadServerHome()
        }
    }

    @objc private func openInBrowser() {
        let target = webView.url ?? currentServerURL
        if target.scheme == "http" || target.scheme == "https" {
            NSWorkspace.shared.open(target)
        } else {
            NSWorkspace.shared.open(currentServerURL)
        }
    }

    @objc private func goBack() {
        if webView.canGoBack { webView.goBack() }
    }

    @objc private func goForward() {
        if webView.canGoForward { webView.goForward() }
    }

    @objc private func reloadPage() {
        if let url = webView.url, url.scheme == "http" || url.scheme == "https" {
            webView.reload()
        } else {
            loadServerHome()
        }
    }

    @objc private func reloadHome() {
        loadServerHome()
    }

    @objc private func zoomIn() {
        setZoom(min(2.0, round((webView.pageZoom + 0.1) * 10) / 10))
    }

    @objc private func zoomOut() {
        setZoom(max(0.6, round((webView.pageZoom - 0.1) * 10) / 10))
    }

    @objc private func zoomReset() {
        setZoom(1.0)
    }

    private func setZoom(_ zoom: Double) {
        webView.pageZoom = zoom
        UserDefaults.standard.set(zoom, forKey: pageZoomKey)
    }

    // MARK: - WKNavigationDelegate

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.allow)
            return
        }

        if navigationAction.shouldPerformDownload {
            decisionHandler(.download)
            return
        }

        let scheme = url.scheme?.lowercased() ?? ""
        if scheme != "http" && scheme != "https" && scheme != "about" && scheme != "data" && scheme != "blob" {
            // Forward custom schemes like lifeos-pet:// or mailto: to macOS.
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }

        if navigationAction.targetFrame == nil {
            if isSameOrigin(url, as: currentServerURL) {
                webView.load(navigationAction.request)
            } else if scheme == "http" || scheme == "https" {
                NSWorkspace.shared.open(url)
            }
            decisionHandler(.cancel)
            return
        }

        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if navigationResponse.canShowMIMEType {
            decisionHandler(.allow)
        } else {
            decisionHandler(.download)
        }
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let nsError = error as NSError
        if nsError.domain == NSURLErrorDomain && nsError.code == NSURLErrorCancelled {
            return
        }
        if nsError.domain == "WebKitErrorDomain" && nsError.code == 102 {
            return
        }
        let target = pendingTargetURL ?? currentServerURL
        showOfflinePage(targetURL: target, message: error.localizedDescription)
    }

    // MARK: - WKUIDelegate

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url {
            if isSameOrigin(url, as: currentServerURL) {
                webView.load(navigationAction.request)
            } else {
                NSWorkspace.shared.open(url)
            }
        }
        return nil
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.beginSheetModal(for: window) { response in
            completionHandler(response == .OK ? panel.urls : nil)
        }
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = NSAlert()
        alert.messageText = "LifeOS"
        alert.informativeText = message
        alert.addButton(withTitle: "确定")
        alert.beginSheetModal(for: window) { _ in completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = "LifeOS"
        alert.informativeText = message
        alert.addButton(withTitle: "确定")
        alert.addButton(withTitle: "取消")
        alert.beginSheetModal(for: window) { response in
            completionHandler(response == .alertFirstButtonReturn)
        }
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let alert = NSAlert()
        alert.messageText = "LifeOS"
        alert.informativeText = prompt
        alert.addButton(withTitle: "确定")
        alert.addButton(withTitle: "取消")
        let field = NSTextField(frame: NSRect(x: 0, y: 0, width: 300, height: 24))
        field.stringValue = defaultText ?? ""
        alert.accessoryView = field
        alert.beginSheetModal(for: window) { response in
            completionHandler(response == .alertFirstButtonReturn ? field.stringValue : nil)
        }
    }

    // MARK: - WKDownloadDelegate

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename
        panel.beginSheetModal(for: window) { response in
            completionHandler(response == .OK ? panel.url : nil)
        }
    }

    // MARK: - Helpers

    private func isSameOrigin(_ lhs: URL, as rhs: URL) -> Bool {
        lhs.scheme?.lowercased() == rhs.scheme?.lowercased()
            && lhs.host?.lowercased() == rhs.host?.lowercased()
            && lhs.port == rhs.port
    }

    private func showOfflinePage(targetURL: URL, message: String) {
        let escapedURL = escapeHTML(targetURL.absoluteString)
        let escapedMsg = escapeHTML(message)
        let html = """
        <!doctype html>
        <html lang="zh-CN">
        <head>
          <meta charset="utf-8">
          <title>LifeOS · 等待本地服务</title>
          <style>
            :root { color-scheme: light; }
            body {
              margin: 0; min-height: 100vh; display: grid; place-items: center;
              background: #f5f6ee; color: #13201a;
              font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
            }
            .card {
              width: min(460px, 88vw); padding: 28px 30px; border-radius: 16px;
              background: #fffffa; border: 1px solid #dfe2cf;
              box-shadow: 0 18px 40px -20px rgba(6, 59, 47, 0.25);
            }
            h1 { margin: 0 0 10px; font-size: 20px; }
            p { margin: 8px 0; font-size: 14px; line-height: 1.65; color: #5f6d66; }
            code {
              background: #eef0e4; color: #096149; padding: 2px 6px;
              border-radius: 6px; font-family: ui-monospace, SFMono-Regular, monospace; font-size: 12px;
            }
            .err { font-size: 12px; color: #8a958f; margin-top: 10px; word-break: break-all; }
            .actions { margin-top: 18px; display: flex; gap: 10px; }
            a.btn {
              display: inline-flex; align-items: center; justify-content: center;
              padding: 9px 18px; border-radius: 10px; text-decoration: none;
              font-size: 14px; font-weight: 600; background: #096149; color: #eef3dc;
            }
            a.btn:hover { background: #249d6d; }
          </style>
        </head>
        <body>
          <div class="card">
            <h1>暂未连接到本地 LifeOS 服务</h1>
            <p>目标地址：<code>\(escapedURL)</code></p>
            <p>请确认已在项目根目录启动本地服务（<code>npm run dev</code>），或者在顶部菜单栏「LifeOS → 服务地址」中切换目标地址。</p>
            <p class="err">\(escapedMsg)</p>
            <div class="actions">
              <a class="btn" href="\(escapedURL)">重新连接</a>
            </div>
          </div>
        </body>
        </html>
        """
        webView.loadHTMLString(html, baseURL: nil)
    }

    private func escapeHTML(_ value: String) -> String {
        value
            .replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
            .replacingOccurrences(of: "\"", with: "&quot;")
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.regular)
let delegate = AppDelegate()
app.delegate = delegate
app.run()
