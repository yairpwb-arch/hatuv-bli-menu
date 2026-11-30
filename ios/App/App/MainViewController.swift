import UIKit
import Capacitor

/// The app's web view. Plugins that live inside the app (not in an npm
/// package) are registered here — Capacitor doesn't find them on its own.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(WorkoutLivePlugin())
    }
}
