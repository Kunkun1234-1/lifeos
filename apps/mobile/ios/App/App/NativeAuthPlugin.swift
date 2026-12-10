import AuthenticationServices
import Capacitor
import Foundation

@objc(NativeAuthPlugin)
public class NativeAuthPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "NativeAuthPlugin"
    public let jsName = "NativeAuth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "supportsHttpsCallback", returnType: CAPPluginReturnPromise)
    ]

    private var session: ASWebAuthenticationSession?

    @objc func supportsHttpsCallback(_ call: CAPPluginCall) {
        if #available(iOS 17.4, *) {
            call.resolve(["supported": true])
        } else {
            call.resolve(["supported": false])
        }
    }

    @objc func start(_ call: CAPPluginCall) {
        guard let urlString = call.getString("url"), let url = URL(string: urlString) else {
            call.reject("Missing or invalid url")
            return
        }

        let completion: ASWebAuthenticationSession.CompletionHandler = { [weak self] callbackURL, error in
            self?.session = nil
            if let error = error as? ASWebAuthenticationSessionError, error.code == .canceledLogin {
                call.reject("canceled", "CANCELED")
                return
            }
            if let error = error {
                call.reject(error.localizedDescription)
                return
            }
            guard let callbackURL = callbackURL else {
                call.reject("No callback URL")
                return
            }
            call.resolve(["url": callbackURL.absoluteString])
        }

        DispatchQueue.main.async {
            let session: ASWebAuthenticationSession
            if let host = call.getString("callbackHost"), let path = call.getString("callbackPath") {
                // https callback claimed via Associated Domains webcredentials — only
                // our signed app can intercept it. Requires iOS 17.4+.
                if #available(iOS 17.4, *) {
                    session = ASWebAuthenticationSession(url: url, callback: .https(host: host, path: path), completionHandler: completion)
                } else {
                    call.reject("Requires iOS 17.4 or later", "UNSUPPORTED")
                    return
                }
            } else {
                session = ASWebAuthenticationSession(url: url, callbackURLScheme: call.getString("callbackScheme"), completionHandler: completion)
            }
            session.prefersEphemeralWebBrowserSession = false
            session.presentationContextProvider = self
            self.session = session
            if !session.start() {
                self.session = nil
                call.reject("Could not start authentication session")
            }
        }
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        return bridge?.webView?.window ?? ASPresentationAnchor()
    }
}
