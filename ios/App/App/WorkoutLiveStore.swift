import Foundation
import UIKit
import UserNotifications
#if canImport(ActivityKit)
import ActivityKit
#endif

extension Notification.Name {
    /// A set was marked done outside the app; the plugin tells the web app.
    static let workoutLiveSetDone = Notification.Name("WorkoutLiveSetDone")
}

/// The workout shown on the lock screen / in the Dynamic Island (app side).
/// The web app sends the state (sets left, clock, rest); "סיימתי סט" moves
/// it on here and queues the set until the web app takes it (drainDone).
enum WorkoutLiveStore {
    private static let kState = "workoutLive.state"
    private static let kQueue = "workoutLive.queue"
    private static let restNotificationId = "workout-rest-over"
    private static let lock = NSLock()

    // MARK: State (JSON from the web app, as a dictionary)

    static func state() -> [String: Any]? {
        guard let data = UserDefaults.standard.data(forKey: kState) else { return nil }
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
    }

    static func save(_ s: [String: Any]) {
        if let data = try? JSONSerialization.data(withJSONObject: s) {
            UserDefaults.standard.set(data, forKey: kState)
        }
    }

    static func clear() {
        UserDefaults.standard.removeObject(forKey: kState)
        cancelRestAlert()
    }

    /// Takes the queued "done" taps (and forgets them).
    static func drain() -> [[String: Any]] {
        lock.lock(); defer { lock.unlock() }
        let q = UserDefaults.standard.array(forKey: kQueue) as? [[String: Any]] ?? []
        UserDefaults.standard.removeObject(forKey: kQueue)
        return q
    }

    private static func ms(_ v: Any?) -> Double? {
        if let n = v as? NSNumber { return n.doubleValue }
        return nil
    }

    // MARK: "סיימתי סט"

    /// Marks the set now done, moves to the next one, starts its rest.
    @discardableResult
    static func markDone(now: Date = Date()) -> Bool {
        lock.lock(); defer { lock.unlock() }
        guard var s = state(), (s["paused"] as? Bool) != true,
              let steps = s["steps"] as? [[String: Any]], let cur = steps.first else { return false }
        var q = UserDefaults.standard.array(forKey: kQueue) as? [[String: Any]] ?? []
        q.append(["ex": cur["ex"] ?? 0, "set": cur["set"] ?? 0, "at": now.timeIntervalSince1970 * 1000])
        UserDefaults.standard.set(q, forKey: kQueue)

        let rest = Array(steps.dropFirst())
        s["steps"] = rest
        s["done"] = ((s["done"] as? NSNumber)?.intValue ?? 0) + 1
        let restSec = (cur["restSec"] as? NSNumber)?.doubleValue ?? 0
        if !rest.isEmpty && restSec > 0 {
            s["restEndsAt"] = (now.timeIntervalSince1970 + restSec) * 1000
        } else {
            s["restEndsAt"] = NSNull()
        }
        save(s)
        return true
    }

    /// From the Live Activity's button (the app may be in the background).
    static func markDoneFromOutside() async {
        guard markDone() else { return }
        await refreshActivity()
        let inFront = await MainActor.run { UIApplication.shared.applicationState == .active }
        if !inFront { scheduleRestAlert() }
        await MainActor.run {
            NotificationCenter.default.post(name: .workoutLiveSetDone, object: nil)
        }
    }

    // MARK: Live Activity

    #if canImport(ActivityKit)
    @available(iOS 16.2, *)
    private static func content(_ s: [String: Any]) -> (WorkoutLiveAttributes, WorkoutLiveAttributes.ContentState) {
        let steps = s["steps"] as? [[String: Any]] ?? []
        let cur = steps.first
        let next = steps.count > 1 ? steps[1] : nil
        let restEnd = ms(s["restEndsAt"]).map { Date(timeIntervalSince1970: $0 / 1000) }
        let state = WorkoutLiveAttributes.ContentState(
            name: cur?["name"] as? String ?? "",
            setLabel: cur?["setLabel"] as? String ?? "",
            target: cur?["target"] as? String ?? "",
            nextName: next?["name"] as? String,
            restEndsAt: (restEnd.map { $0 > Date() } ?? false) ? restEnd : nil,
            startedAt: Date(timeIntervalSince1970: (ms(s["startedAt"]) ?? Date().timeIntervalSince1970 * 1000) / 1000),
            done: (s["done"] as? NSNumber)?.intValue ?? 0,
            total: (s["total"] as? NSNumber)?.intValue ?? 0,
            paused: (s["paused"] as? Bool) ?? false,
            finished: cur == nil
        )
        return (WorkoutLiveAttributes(workoutName: s["title"] as? String ?? "אימון"), state)
    }
    #endif

    /// Shows / updates the Live Activity from the stored state.
    static func refreshActivity() async {
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        guard let s = state() else {
            await endActivity()
            return
        }
        let (attrs, st) = content(s)
        // At the end of a rest the view switches back to the set (it's "stale" then).
        let shown = ActivityContent(state: st, staleDate: st.restEndsAt)
        // Swiped away from the lock screen (iOS always allows that), it's "dismissed":
        // updating it shows nothing, so a new one is started instead. iOS lets an app
        // start one only while it's on screen, so it comes back at the next update
        // with the app open, or as soon as the app is opened again.
        if let a = Activity<WorkoutLiveAttributes>.activities.first(where: { $0.activityState == .active }) {
            await a.update(shown)
        } else {
            for old in Activity<WorkoutLiveAttributes>.activities { await old.end(nil, dismissalPolicy: .immediate) }
            _ = try? Activity.request(attributes: attrs, content: shown, pushType: nil)
        }
        #endif
    }

    static func endActivity() async {
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        for a in Activity<WorkoutLiveAttributes>.activities {
            await a.end(nil, dismissalPolicy: .immediate)
        }
        #endif
    }

    // MARK: Rest-over alert (only while the app isn't on screen)

    static func scheduleRestAlert() {
        cancelRestAlert()
        guard let s = state(), (s["paused"] as? Bool) != true,
              let endMs = ms(s["restEndsAt"]) else { return }
        let end = Date(timeIntervalSince1970: endMs / 1000)
        let wait = end.timeIntervalSinceNow
        guard wait > 1 else { return }
        let cur = (s["steps"] as? [[String: Any]])?.first
        let c = UNMutableNotificationContent()
        c.title = "המנוחה נגמרה"
        if let cur = cur {
            c.body = "עכשיו: \(cur["name"] as? String ?? "") · \(cur["setLabel"] as? String ?? "")"
        }
        c.sound = .default
        if #available(iOS 15.0, *) { c.interruptionLevel = .timeSensitive }
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: wait, repeats: false)
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: restNotificationId, content: c, trigger: trigger))
    }

    static func cancelRestAlert() {
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [restNotificationId])
    }

    // MARK: The GPS walk (its own Live Activity; the web app sends its numbers)

    /// The walk's last numbers, to bring its Live Activity back when the app is opened.
    private static var lastWalk: [String: Any]?

    /// The app is back on screen: whatever was swiped away comes back.
    static func restoreActivities() async {
        if state() != nil { await refreshActivity() }
        if let w = lastWalk { await walkSync(w) }
    }

    static func walkSync(_ s: [String: Any]) async {
        lastWalk = s
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        let clock = ms(s["clockFrom"]).map { Date(timeIntervalSince1970: $0 / 1000) }
        let st = WalkLiveAttributes.ContentState(
            phase: s["phase"] as? String ?? "ready",
            paused: (s["paused"] as? Bool) ?? false,
            clockFrom: clock,
            distanceKm: s["distanceKm"] as? String ?? "0.00",
            pace: s["pace"] as? String ?? "—",
            steps: s["steps"] as? String
        )
        let shown = ActivityContent(state: st, staleDate: nil)
        if let a = Activity<WalkLiveAttributes>.activities.first(where: { $0.activityState == .active }) {
            await a.update(shown)
        } else {
            for old in Activity<WalkLiveAttributes>.activities { await old.end(nil, dismissalPolicy: .immediate) }
            _ = try? Activity.request(attributes: WalkLiveAttributes(title: "הליכה"), content: shown, pushType: nil)
        }
        #endif
    }

    static func walkEnd() async {
        lastWalk = nil
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        for a in Activity<WalkLiveAttributes>.activities {
            await a.end(nil, dismissalPolicy: .immediate)
        }
        #endif
    }
}
