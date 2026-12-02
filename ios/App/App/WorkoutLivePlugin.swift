import Foundation
import UIKit
import Capacitor

/// WorkoutLive — the workout on the lock screen / in the Dynamic Island
/// (see src/plugins/WorkoutLivePlugin.ts). Registered in MainViewController.
@objc(WorkoutLivePlugin)
public class WorkoutLivePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WorkoutLivePlugin"
    public let jsName = "WorkoutLive"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "sync", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "drainDone", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "walkSync", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "walkEnd", returnType: CAPPluginReturnPromise),
    ]

    override public func load() {
        let nc = NotificationCenter.default
        nc.addObserver(self, selector: #selector(setDoneOutside), name: .workoutLiveSetDone, object: nil)
        // The rest-over alert only while the app is in the background (in front, the app buzzes itself).
        nc.addObserver(self, selector: #selector(wentToBackground), name: UIApplication.didEnterBackgroundNotification, object: nil)
        nc.addObserver(self, selector: #selector(cameToFront), name: UIApplication.willEnterForegroundNotification, object: nil)
    }

    @objc private func setDoneOutside() {
        notifyListeners("setDone", data: [:])
    }

    @objc private func wentToBackground() {
        WorkoutLiveStore.scheduleRestAlert()
    }

    @objc private func cameToFront() {
        WorkoutLiveStore.cancelRestAlert()
    }

    @objc func sync(_ call: CAPPluginCall) {
        let s = call.jsObjectRepresentation as [String: Any]
        WorkoutLiveStore.save(s)
        Task {
            await WorkoutLiveStore.refreshActivity()
            call.resolve()
        }
    }

    @objc func end(_ call: CAPPluginCall) {
        WorkoutLiveStore.clear()
        Task {
            await WorkoutLiveStore.endActivity()
            call.resolve()
        }
    }

    /// The GPS walk on the lock screen / in the Dynamic Island.
    @objc func walkSync(_ call: CAPPluginCall) {
        let s = call.jsObjectRepresentation as [String: Any]
        Task {
            await WorkoutLiveStore.walkSync(s)
            call.resolve()
        }
    }

    @objc func walkEnd(_ call: CAPPluginCall) {
        Task {
            await WorkoutLiveStore.walkEnd()
            call.resolve()
        }
    }

    @objc func drainDone(_ call: CAPPluginCall) {
        call.resolve(["items": WorkoutLiveStore.drain()])
    }
}
