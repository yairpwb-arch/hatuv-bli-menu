package com.hatovblitafrit.hatovblitafrit

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** The notification's "סיימתי סט" button, and the rest-over alarm. Works even if the app was stopped. */
class WorkoutLiveReceiver : BroadcastReceiver() {
    companion object {
        const val ACTION_DONE = "com.hatovblitafrit.hatovblitafrit.WORKOUT_SET_DONE"
        const val ACTION_REST_END = "com.hatovblitafrit.hatovblitafrit.WORKOUT_REST_END"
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
        }
    }
}
