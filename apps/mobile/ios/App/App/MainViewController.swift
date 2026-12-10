import Capacitor
import UIKit

class MainViewController: CAPBridgeViewController {
    private static let macIPadIdiomScale: CGFloat = 0.77
    private static let pageBg = UIColor(red: 0.961, green: 0.965, blue: 0.933, alpha: 1.0)

    override func viewDidLoad() {
        super.viewDidLoad()
        configureWebViewAppearance()
    }

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(NativeAuthPlugin())
        bridge?.registerPluginInstance(CompanionPlugin())
        configureWebViewAppearance()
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
