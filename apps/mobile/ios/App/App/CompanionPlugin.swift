import Capacitor
import UserNotifications
import os.log
#if canImport(ActivityKit)
import ActivityKit
#endif

/// JS bridge for the companion timer. Registered in MainViewController like
/// NativeAuthPlugin; jsName "Companion" matches src/lib/native-companion.ts.
@objc(CompanionPlugin)
public class CompanionPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CompanionPlugin"
    public let jsName = "Companion"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isSupported", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestNotifications", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sync", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getState", returnType: CAPPluginReturnPromise),
    ]
    private let log = OSLog(subsystem: "com.kunkun1234.lifeos", category: "CompanionPlugin")
    private var observer: NSObjectProtocol?

    public override func load() {
        observer = NotificationCenter.default.addObserver(
            forName: CompanionEngine.didChangeNotification,
            object: nil,
            queue: .main
        ) { [weak self] note in
            guard let self = self else { return }
            var data: [String: Any] = [:]
            if let t = note.userInfo?["timer"] as? [String: Any] { data["timer"] = t }
            if let o = note.userInfo?["open"] as? Bool { data["open"] = o }
            os_log("companionAction emit: %{public}@",
                   log: self.log, type: .default, String(describing: data))
            self.notifyListeners("companionAction", data: data)
        }
    }

    deinit {
        if let observer = observer {
            NotificationCenter.default.removeObserver(observer)
        }
    }

    @objc func isSupported(_ call: CAPPluginCall) {
        var live = false
        #if canImport(ActivityKit)
        if #available(iOS 17.0, *) {
            live = ActivityAuthorizationInfo().areActivitiesEnabled
        }
        #endif
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            let status: String
            switch settings.authorizationStatus {
            case .authorized, .provisional, .ephemeral: status = "granted"
            case .denied: status = "denied"
            default: status = "prompt"
            }
            call.resolve(["liveActivities": live, "notifications": status])
        }
    }

    @objc func requestNotifications(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
            call.resolve(["status": granted ? "granted" : "denied"])
        }
    }

    /// Idempotent: web sends the whole current timer + config; native derives
    /// Live Activity + end notification from it.
    @objc func sync(_ call: CAPPluginCall) {
        let payload = (call.options as? [String: Any]) ?? [:]
        os_log("sync: phase=%{public}@ status=%{public}@ round=%{public}@",
               log: log, type: .default,
               String(describing: payload["phase"]),
               String(describing: payload["status"]),
               String(describing: payload["round"]))
        CompanionEngine.shared.sync(payload: payload)
        call.resolve()
    }

    @objc func getState(_ call: CAPPluginCall) {
        call.resolve(["timer": CompanionEngine.shared.currentTimerDictionary()])
    }
}
