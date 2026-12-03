import UIKit
import Capacitor

/// The app's window, through scenes (UIScene lifecycle). From iOS 27 an app
/// built with the iOS 27 SDK that doesn't adopt scenes is stopped at launch
/// (UIKit: _UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption) —
/// a trainee on iOS 27.2.1 saw a black screen and the app closing, 1.12.2026.
///
/// The window and the web view come from Main.storyboard (Info.plist →
/// UIApplicationSceneManifest → UISceneStoryboardFile). Links that open the
/// app go on to Capacitor, as AppDelegate did before scenes.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        // Opened by a link or an activity (Universal Link) while not running.
        if let url = connectionOptions.urlContexts.first?.url {
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url, options: [:])
        }
        if let activity = connectionOptions.userActivities.first {
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: activity, restorationHandler: { _ in })
        }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        for context in URLContexts {
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: context.url, options: [:])
        }
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })
    }
}
