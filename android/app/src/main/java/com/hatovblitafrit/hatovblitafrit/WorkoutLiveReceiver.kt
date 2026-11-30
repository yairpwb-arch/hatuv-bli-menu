package com.hatovblitafrit.hatovblitafrit

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** The notification's "סיימתי סט" button, the rest-over alarm, and a swiped-away notification. Works even if the app was stopped. */
class WorkoutLiveReceiver : BroadcastReceiver() {
    companion object {
        const val ACTION_DONE = "com.hatovblitafrit.hatovblitafrit.WORKOUT_SET_DONE"
        const val ACTION_REST_END = "com.hatovblitafrit.hatovblitafrit.WORKOUT_REST_END"
        const val ACTION_WORKOUT_DISMISSED = "com.hatovblitafrit.hatovblitafrit.WORKOUT_DISMISSED"
        const val ACTION_WALK_DISMISSED = "com.hatovblitafrit.hatovblitafrit.WALK_DISMISSED"
    }

    override fun onReceive(ctx: Context, intent: Intent) {
        when (intent.action) {
            ACTION_DONE -> {
                if (WorkoutLiveStore.markDone(ctx)) {
                    WorkoutLiveNotifier.show(ctx)
                    // The app, if it's awake, marks it right away.
                    WorkoutLivePlugin.instance?.notifySetDone()
                }
            }
            ACTION_REST_END -> WorkoutLiveNotifier.restOver(ctx)
            // Swiped away while still going: back right away (it goes when it's over).
            ACTION_WORKOUT_DISMISSED -> if (WorkoutLiveStore.state(ctx) != null) WorkoutLiveNotifier.show(ctx)
            ACTION_WALK_DISMISSED -> if (WalkLiveNotifier.active(ctx)) WalkLiveNotifier.show(ctx)
        }
    }
}
