import Capacitor
import UIKit

class MainViewController: CAPBridgeViewController {
    private static let macIPadIdiomScale: CGFloat = 0.77

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(NativeAuthPlugin())
        bridge?.registerPluginInstance(CompanionPlugin())
        if ProcessInfo.processInfo.isiOSAppOnMac {
            webView?.pageZoom = 1 / Self.macIPadIdiomScale
        }
    }
}
