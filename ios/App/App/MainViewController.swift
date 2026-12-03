import UIKit
import WebKit
import Capacitor

/// The app's web view. Plugins that live inside the app (not in an npm
/// package) are registered here — Capacitor doesn't find them on its own.
///
/// Also guards against a black screen: after a long time in the background
/// (a GPS walk, the map), iOS may end the web view's process to free memory,
/// and the app comes back empty (a trainee saw exactly that, 1.12.2026).
/// Each time the app is back on screen we check that the page has content,
/// and load it again if it doesn't.
class MainViewController: CAPBridgeViewController {
    /// A fresh start draws by itself; only a return from the background is checked.
    private let loadedAt = Date()

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(WorkoutLivePlugin())
        NotificationCenter.default.addObserver(
            self, selector: #selector(checkNotBlank),
            name: UIApplication.didBecomeActiveNotification, object: nil
        )
        // A workout / walk card swiped off the lock screen comes back when the app is opened.
        NotificationCenter.default.addObserver(
            forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main
        ) { _ in
            Task { await WorkoutLiveStore.restoreActivities() }
        }
    }

    @objc private func checkNotBlank() {
        guard let webView = webView, Date().timeIntervalSince(loadedAt) > 10 else { return }
        // Give the page a moment to come back on its own first.
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
            webView.evaluateJavaScript("(document.getElementById('root')||{}).childElementCount||0") { result, error in
                let empty = (result as? Int ?? 0) == 0
                // An error here usually means the page's process is gone.
                if empty || error != nil {
                    CAPLog.print("⚡️ Web view came back empty — reloading")
                    webView.reload()
                }
            }
        }
    }
}
