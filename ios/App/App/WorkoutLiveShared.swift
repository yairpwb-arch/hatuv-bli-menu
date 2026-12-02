import Foundation
#if canImport(ActivityKit)
import ActivityKit
#endif
#if canImport(AppIntents)
import AppIntents
#endif

// Shared by the app and the WorkoutLiveExtension target (the lock screen /
// Dynamic Island view). The extension is built with WIDGET_EXTENSION set.

/// What the Live Activity shows. Kept small (the system allows ~4KB).
@available(iOS 16.2, *)
public struct WorkoutLiveAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        /// The set now: "סקוואט עם משקולות", "סט 2 מתוך 3", "12 ק"ג × 10"
        public var name: String
        public var setLabel: String
        public var target: String
        /// The one after it, if any.
        public var nextName: String?
        /// While resting: when the rest ends.
        public var restEndsAt: Date?
        /// The workout clock's start (pauses already taken out).
        public var startedAt: Date
        public var done: Int
        public var total: Int
        public var paused: Bool
        /// All sets marked: open the app to save.
        public var finished: Bool
    }

    /// "אימון A"
    public var workoutName: String
}

/// "סיימתי סט" on the lock screen / in the Dynamic Island. Runs in the app's process.
@available(iOS 17.0, *)
public struct WorkoutSetDoneIntent: LiveActivityIntent {
    public static var title: LocalizedStringResource = "סיימתי סט"
    public static var description = IntentDescription("מסמן את הסט הנוכחי כבוצע ומתחיל את המנוחה")
    public static var openAppWhenRun: Bool = false

    public init() {}

    public func perform() async throws -> some IntentResult {
        #if !WIDGET_EXTENSION
        await WorkoutLiveStore.markDoneFromOutside()
        #endif
        return .result()
    }
}

/// A GPS walk on the lock screen / in the Dynamic Island.
@available(iOS 16.2, *)
public struct WalkLiveAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        /// "ready" (before "התחל") or "active".
        public var phase: String
        public var paused: Bool
        /// The walk clock's start (pauses taken out); nil while paused / not started.
        public var clockFrom: Date?
        /// "2.34"
        public var distanceKm: String
        /// "9:51" or "—"
        public var pace: String
        /// "3,120"
        public var steps: String?
    }

    public var title: String
}
