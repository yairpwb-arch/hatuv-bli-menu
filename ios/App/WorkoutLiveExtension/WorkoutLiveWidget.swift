import ActivityKit
import SwiftUI
import WidgetKit

// The active workout on the lock screen and in the Dynamic Island.
// Data: WorkoutLiveAttributes (WorkoutLiveShared.swift, shared with the app).

private let orange = Color(red: 1.0, green: 138 / 255, blue: 42 / 255)

@main
struct WorkoutLiveBundle: WidgetBundle {
    var body: some Widget {
        WorkoutLiveWidget()
        WalkLiveWidget()
    }
}

struct WorkoutLiveWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: WorkoutLiveAttributes.self) { context in
            LockScreenView(attrs: context.attributes, s: context.state, stale: context.isStale)
                .environment(\.layoutDirection, .rightToLeft)
                .activityBackgroundTint(Color.black.opacity(0.85))
                .activitySystemActionForegroundColor(orange)
        } dynamicIsland: { context in
            let s = context.state
            let resting = isResting(s, stale: context.isStale)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Image(systemName: resting ? "timer" : "dumbbell.fill")
                        .foregroundColor(orange)
                        .font(.title2)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    ClockView(s: s, resting: resting)
                        .font(.title3.monospacedDigit().bold())
                        .foregroundColor(resting ? orange : .white)
                        .frame(maxWidth: 80)
                }
                DynamicIslandExpandedRegion(.center) {
                    Text(resting ? "מנוחה" : s.name)
                        .font(.headline)
                        .lineLimit(1)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 6) {
                        DetailLines(s: s, resting: resting)
                        DoneButton(s: s)
                    }
                    .environment(\.layoutDirection, .rightToLeft)
                }
            } compactLeading: {
                Image(systemName: resting ? "timer" : "dumbbell.fill")
                    .foregroundColor(orange)
            } compactTrailing: {
                if resting || s.paused || s.finished {
                    ClockView(s: s, resting: resting)
                        .font(.caption.monospacedDigit())
                        .frame(maxWidth: 44)
                        .foregroundColor(orange)
                } else {
                    Text("\(s.done)/\(s.total)")
                        .font(.caption.monospacedDigit())
                        .foregroundColor(orange)
                }
            } minimal: {
                Image(systemName: resting ? "timer" : "dumbbell.fill")
                    .foregroundColor(orange)
            }
            .keylineTint(orange)
        }
    }
}

/// Resting until the rest ends (then the activity turns "stale" and shows the set again).
private func isResting(_ s: WorkoutLiveAttributes.ContentState, stale: Bool) -> Bool {
    guard !s.paused, !s.finished, !stale, let end = s.restEndsAt else { return false }
    return end > Date()
}

/// The rest countdown, or the workout clock.
private struct ClockView: View {
    let s: WorkoutLiveAttributes.ContentState
    let resting: Bool
    var body: some View {
        if s.paused {
            Text("מושהה")
        } else if s.finished {
            Image(systemName: "checkmark")
        } else if resting, let end = s.restEndsAt {
            Text(timerInterval: Date()...max(end, Date()), countsDown: true)
                .multilineTextAlignment(.trailing)
        } else {
            Text(s.startedAt, style: .timer)
                .multilineTextAlignment(.trailing)
        }
    }
}

/// "סט 2 מתוך 3 · 12 ק"ג × 10" and what comes after.
private struct DetailLines: View {
    let s: WorkoutLiveAttributes.ContentState
    let resting: Bool
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            if s.finished {
                Text("פתחו את האפליקציה כדי לשמור את האימון")
                    .font(.subheadline)
            } else if resting {
                Text("הבא: \(s.name)")
                    .font(.subheadline.bold())
                    .lineLimit(1)
                Text("\(s.setLabel) · \(s.target)")
                    .font(.subheadline)
                    .foregroundColor(.secondary)
                    .lineLimit(1)
            } else {
                Text("\(s.setLabel) · \(s.target)")
                    .font(.subheadline.bold())
                    .lineLimit(1)
                if let next = s.nextName {
                    Text("אחר כך: \(next)")
                        .font(.caption)
                        .foregroundColor(.secondary)
                        .lineLimit(1)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// "סיימתי סט" — iOS 17 and up (buttons in a Live Activity).
private struct DoneButton: View {
    let s: WorkoutLiveAttributes.ContentState
    var body: some View {
        if !s.finished && !s.paused {
            if #available(iOS 17.0, *) {
                Button(intent: WorkoutSetDoneIntent()) {
                    Label("סיימתי סט", systemImage: "checkmark")
                        .font(.subheadline.bold())
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(orange)
            }
        }
    }
}

private struct LockScreenView: View {
    let attrs: WorkoutLiveAttributes
    let s: WorkoutLiveAttributes.ContentState
    let stale: Bool
    var body: some View {
        let resting = isResting(s, stale: stale)
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Image(systemName: "dumbbell.fill").foregroundColor(orange)
                Text(attrs.workoutName).font(.caption).foregroundColor(.secondary)
                Spacer()
                Text("\(s.done)/\(s.total) סטים").font(.caption.monospacedDigit()).foregroundColor(.secondary)
            }
            HStack(alignment: .firstTextBaseline) {
                Text(s.finished ? "כל הכבוד! סיימתם את כל הסטים" : resting ? "מנוחה" : s.name)
                    .font(.title3.bold())
                    .foregroundColor(.white)
                    .lineLimit(1)
                Spacer()
                ClockView(s: s, resting: resting)
                    .font(.title2.monospacedDigit().bold())
                    .foregroundColor(resting ? orange : .white)
                    .frame(maxWidth: 90)
            }
            DetailLines(s: s, resting: resting)
                .foregroundColor(.white)
            DoneButton(s: s)
        }
        .padding(16)
    }
}

// MARK: - The GPS walk

/// The walk clock, or "מושהה" / "מוכנים".
private struct WalkClock: View {
    let s: WalkLiveAttributes.ContentState
    var body: some View {
        if s.phase != "active" {
            Text("מוכנים")
        } else if s.paused || s.clockFrom == nil {
            Text("מושהה")
        } else {
            Text(s.clockFrom!, style: .timer)
                .multilineTextAlignment(.trailing)
        }
    }
}

struct WalkLiveWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: WalkLiveAttributes.self) { context in
            WalkLockScreen(s: context.state)
                .environment(\.layoutDirection, .rightToLeft)
                .activityBackgroundTint(Color.black.opacity(0.85))
                .activitySystemActionForegroundColor(orange)
        } dynamicIsland: { context in
            let s = context.state
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Image(systemName: "figure.walk")
                        .foregroundColor(orange)
                        .font(.title2)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    WalkClock(s: s)
                        .font(.title3.monospacedDigit().bold())
                        .frame(maxWidth: 80)
                }
                DynamicIslandExpandedRegion(.center) {
                    Text("\(s.distanceKm) ק\"מ")
                        .font(.headline.monospacedDigit())
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack {
                        Text("קצב \(s.pace)")
                        Spacer()
                        if let steps = s.steps { Text("\(steps) צעדים") }
                    }
                    .font(.subheadline.monospacedDigit())
                    .foregroundColor(.secondary)
                    .environment(\.layoutDirection, .rightToLeft)
                }
            } compactLeading: {
                Image(systemName: "figure.walk")
                    .foregroundColor(orange)
            } compactTrailing: {
                Text(s.distanceKm)
                    .font(.caption.monospacedDigit())
                    .foregroundColor(orange)
                    .frame(maxWidth: 44)
            } minimal: {
                Image(systemName: "figure.walk")
                    .foregroundColor(orange)
            }
            .keylineTint(orange)
        }
    }
}

private struct WalkLockScreen: View {
    let s: WalkLiveAttributes.ContentState
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Image(systemName: "figure.walk").foregroundColor(orange)
                Text(s.phase == "active" ? (s.paused ? "ההליכה מושהית" : "הליכה") : "מוכנים להליכה")
                    .font(.caption)
                    .foregroundColor(.secondary)
                Spacer()
            }
            HStack(alignment: .firstTextBaseline) {
                Text("\(s.distanceKm) ק\"מ")
                    .font(.title.monospacedDigit().bold())
                    .foregroundColor(.white)
                Spacer()
                WalkClock(s: s)
                    .font(.title2.monospacedDigit().bold())
                    .foregroundColor(orange)
                    .frame(maxWidth: 110)
            }
            HStack {
                Text("קצב \(s.pace) לק\"מ")
                Spacer()
                if let steps = s.steps { Text("\(steps) צעדים") }
            }
            .font(.subheadline.monospacedDigit())
            .foregroundColor(.secondary)
        }
        .padding(16)
    }
}
