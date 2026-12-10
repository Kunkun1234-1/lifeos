import AuthenticationServices
import Capacitor
import Foundation
import UIKit
import os.log

@objc(NativeAuthPlugin)
public class NativeAuthPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "NativeAuthPlugin"
    public let jsName = "NativeAuth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "supportsHttpsCallback", returnType: CAPPluginReturnPromise)
    ]

    private let log = OSLog(subsystem: "com.kunkun1234.lifeos", category: "NativeAuth")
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
            if let error = error as? ASWebAuthenticationSessionError {
                os_log("ASWebAuthenticationSession error code=%d desc=%{public}@",
                       log: self?.log ?? .default, type: .error,
                       error.code.rawValue, error.localizedDescription)
                if error.code == .canceledLogin {
                    call.reject("canceled", "CANCELED")
                    return
                }
                call.reject(error.localizedDescription, "AUTH_ERROR")
                return
            }
            if let error = error {
                os_log("ASWebAuthenticationSession unknown error: %{public}@",
                       log: self?.log ?? .default, type: .error,
                       error.localizedDescription)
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
                if #available(iOS 17.4, *) {
                    session = ASWebAuthenticationSession(url: url, callback: .https(host: host, path: path), completionHandler: completion)
                } else {
                    call.reject("Requires iOS 17.4 or later", "UNSUPPORTED")
                    return
                }
            } else {
                let scheme = call.getString("callbackScheme") ?? "lifeos"
                session = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme, completionHandler: completion)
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
        if let window = bridge?.webView?.window {
            return window
        }
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        if let active = scenes.first(where: { $0.activationState == .foregroundActive })?.windows.first(where: { $0.isKeyWindow }) {
            return active
        }
        return scenes.first?.windows.first ?? ASPresentationAnchor()
    }
}
