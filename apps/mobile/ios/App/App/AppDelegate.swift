import UIKit
import Capacitor

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        applyCompanionDebugArgs()
        return true
    }

    /// DEBUG launch arguments for the companion timer (see apps/mobile/README.md):
    /// -companionDemo running|paused|finished|ending15, -companionIntent toggle|reset|switch.
    private func applyCompanionDebugArgs() {
        #if DEBUG
        let args = ProcessInfo.processInfo.arguments
        if let i = args.firstIndex(of: "-companionDemo"), i + 1 < args.count {
            let mode = args[i + 1]
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) {
                CompanionEngine.shared.applyDemo(mode)
            }
        }
        if let i = args.firstIndex(of: "-companionIntent"), i + 1 < args.count {
            let action = args[i + 1]
            DispatchQueue.main.asyncAfter(deadline: .now() + 2.0) {
                switch action {
                case "toggle": CompanionEngine.shared.toggle()
                case "reset":  CompanionEngine.shared.reset()
                case "switch": CompanionEngine.shared.switchPhase()
                default: break
                }
            }
        }
        #endif
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}

extension AppDelegate: UNUserNotificationCenterDelegate {
    // The web layer shows its own in-app banner when a phase finishes; suppress
    // the system banner while the app is foreground.
    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([])
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        if response.notification.request.identifier == CompanionEngine.endNotificationId {
            CompanionEngine.shared.notifyOpenRequested()
        }
        completionHandler()
    }
}
