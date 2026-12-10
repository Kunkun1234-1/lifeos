import Capacitor
import UIKit

class MainViewController: CAPBridgeViewController {
    private static let macIPadIdiomScale: CGFloat = 0.77
    private static let pageBg = UIColor(red: 0.961, green: 0.965, blue: 0.933, alpha: 1.0)
    private var pendingQuickPath: String?

    override func viewDidLoad() {
        super.viewDidLoad()
        configureWebViewAppearance()
    }

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(NativeAuthPlugin())
        bridge?.registerPluginInstance(CompanionPlugin())
        configureWebViewAppearance()
        flushPendingQuickPath()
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
