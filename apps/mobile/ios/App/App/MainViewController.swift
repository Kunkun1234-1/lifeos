import Capacitor
import UIKit
import WebKit

class MainViewController: CAPBridgeViewController {
    private static let macIPadIdiomScale: CGFloat = 0.77
    private static let pageBg = UIColor(red: 0.961, green: 0.965, blue: 0.933, alpha: 1.0)
    private var pendingQuickPath: String?
    private var startupDeadline: DispatchWorkItem?
    private var loadingObservation: NSKeyValueObservation?
    private var urlObservation: NSKeyValueObservation?
    private var awaitingStartup = false
    private lazy var reconnectOverlay = makeReconnectOverlay()

    override func viewDidLoad() {
        super.viewDidLoad()
        configureWebViewAppearance()
        observeStartupNavigation()
        beginStartupAttempt()
    }

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(NativeAuthPlugin())
        bridge?.registerPluginInstance(CompanionPlugin())
        configureWebViewAppearance()
        flushPendingQuickPath()
    }

    // Keep Capacitor's navigation delegate (including native auth and plugins) intact.
    // The local fallback is not a successful launch, even when isLoading is false.
    private func observeStartupNavigation() {
        guard let webView = webView else { return }
        loadingObservation = webView.observe(\.isLoading, options: [.new]) { [weak self] _, _ in
            DispatchQueue.main.async { self?.checkStartupNavigation() }
        }
        urlObservation = webView.observe(\.url, options: [.new]) { [weak self] _, _ in
            DispatchQueue.main.async { self?.checkStartupNavigation() }
        }
    }

    private func beginStartupAttempt() {
        guard let config = bridge?.config, config.serverURL != config.localURL else { return }
        awaitingStartup = true
        reconnectOverlay.isHidden = true
        startupDeadline?.cancel()
        let deadline = DispatchWorkItem { [weak self] in
            guard let self = self, self.awaitingStartup else { return }
            self.checkStartupNavigation(deadlineExpired: true)
        }
        startupDeadline = deadline
        DispatchQueue.main.asyncAfter(deadline: .now() + 15, execute: deadline)
    }

    private func checkStartupNavigation(deadlineExpired: Bool = false) {
        guard let config = bridge?.config, let webView = webView else { return }
        switch StartupRecoveryPolicy.decision(server: config.serverURL, local: config.localURL,
                                              current: webView.url, loading: webView.isLoading,
                                              deadlineExpired: deadlineExpired) {
        case .waiting:
            break
        case .connected:
            awaitingStartup = false
            startupDeadline?.cancel()
            startupDeadline = nil
            reconnectOverlay.isHidden = true
        case .reconnect:
            showReconnectOverlay()
        }
    }

    private func showReconnectOverlay() {
        startupDeadline?.cancel()
        startupDeadline = nil
        if reconnectOverlay.superview == nil {
            view.addSubview(reconnectOverlay)
            NSLayoutConstraint.activate([
                reconnectOverlay.leadingAnchor.constraint(equalTo: view.leadingAnchor),
                reconnectOverlay.trailingAnchor.constraint(equalTo: view.trailingAnchor),
                reconnectOverlay.topAnchor.constraint(equalTo: view.topAnchor),
                reconnectOverlay.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            ])
        }
        reconnectOverlay.isHidden = false
        view.bringSubviewToFront(reconnectOverlay)
    }

    @objc private func retryStartup() {
        beginStartupAttempt()
        // Always use the configured remote start URL, never reload the local placeholder.
        loadWebView()
    }

    private func makeReconnectOverlay() -> UIView {
        let overlay = UIView()
        overlay.translatesAutoresizingMaskIntoConstraints = false
        overlay.backgroundColor = Self.pageBg
        overlay.accessibilityIdentifier = "lifeos.reconnect"
        let title = UILabel()
        title.text = "暂时无法连接 LifeOS"
        title.font = .preferredFont(forTextStyle: .title2)
        title.textColor = UIColor(red: 0.02, green: 0.23, blue: 0.18, alpha: 1)
        title.textAlignment = .center
        title.numberOfLines = 0
        let detail = UILabel()
        detail.text = "请检查网络后重试。你的云端资料不会因此丢失。"
        detail.font = .preferredFont(forTextStyle: .body)
        detail.textColor = .secondaryLabel
        detail.textAlignment = .center
        detail.numberOfLines = 0
        var style = UIButton.Configuration.filled()
        style.title = "重新连接"
        style.baseBackgroundColor = UIColor(red: 0.02, green: 0.23, blue: 0.18, alpha: 1)
        style.baseForegroundColor = .white
        style.cornerStyle = .large
        style.contentInsets = .init(top: 14, leading: 24, bottom: 14, trailing: 24)
        let retry = UIButton(configuration: style)
        retry.accessibilityIdentifier = "lifeos.retry"
        retry.addTarget(self, action: #selector(retryStartup), for: .touchUpInside)
        let stack = UIStackView(arrangedSubviews: [title, detail, retry])
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 16
        stack.translatesAutoresizingMaskIntoConstraints = false
        overlay.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerXAnchor.constraint(equalTo: overlay.centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: overlay.centerYAnchor),
            stack.widthAnchor.constraint(lessThanOrEqualToConstant: 340),
            stack.leadingAnchor.constraint(greaterThanOrEqualTo: overlay.leadingAnchor, constant: 24),
            stack.trailingAnchor.constraint(lessThanOrEqualTo: overlay.trailingAnchor, constant: -24),
            detail.widthAnchor.constraint(equalTo: stack.widthAnchor),
            title.widthAnchor.constraint(equalTo: stack.widthAnchor),
        ])
        return overlay
    }

    func handleAppDeepLink(_ url: URL) {
        guard url.scheme == "lifeos" else { return }
        if url.host == "companion" {
            CompanionEngine.shared.notifyOpenRequested()
            return
        }
        if url.host == "quick" {
            let comps = URLComponents(url: url, resolvingAgainstBaseURL: false)
            let action = comps?.queryItems?.first(where: { $0.name == "action" })?.value ?? ""
            switch action {
            case "expense":
                navigateToAppPath("/assets?quick=expense")
            case "time":
                navigateToAppPath("/routines?quick=add")
            case "notes":
                navigateToAppPath("/notes")
            default:
                break
            }
        }
    }

    private func navigateToAppPath(_ path: String) {
        pendingQuickPath = path
        flushPendingQuickPath()
    }

    private func flushPendingQuickPath() {
        guard let path = pendingQuickPath else { return }
        guard let webView = webView else { return }
        let baseURL = bridge?.config.serverURL ?? URL(string: "https://lifeos-topaz-chi.vercel.app")!
        guard let targetURL = URL(string: path, relativeTo: baseURL)?.absoluteURL else {
            return
        }
        pendingQuickPath = nil
        DispatchQueue.main.async {
            webView.load(URLRequest(url: targetURL))
        }
    }

    private func configureWebViewAppearance() {
        view.backgroundColor = Self.pageBg
        guard let webView = webView else { return }
        webView.isOpaque = false
        webView.backgroundColor = Self.pageBg

        let scroll = webView.scrollView
        scroll.backgroundColor = Self.pageBg
        scroll.contentInsetAdjustmentBehavior = .never
        scroll.bounces = false
        scroll.alwaysBounceVertical = false
        scroll.alwaysBounceHorizontal = false

        if ProcessInfo.processInfo.isiOSAppOnMac {
            webView.pageZoom = 1 / Self.macIPadIdiomScale
        } else {
            scroll.minimumZoomScale = 1.0
            scroll.maximumZoomScale = 1.0
            scroll.bouncesZoom = false
        }
    }
}
