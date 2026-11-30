package com.hatovblitafrit.hatovblitafrit

import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.IBinder

/**
 * Runs (doing nothing) while a walk or a workout shows a notification, only to
 * hear when the app is swiped away from the recent apps (onTaskRemoved):
 * then the notifications go, and a walk ends — its location service would
 * otherwise keep running, and the walk can't be saved without the app.
 */
class AppExitService : Service() {
    companion object {
        fun start(ctx: Context) {
            try {
                ctx.startService(Intent(ctx, AppExitService::class.java))
            } catch (_: Exception) {
                /* not allowed from the background; it was started earlier */
            }
        }

        fun stopIfIdle(ctx: Context) {
            if (WalkLiveNotifier.active(ctx) || WorkoutLiveStore.state(ctx) != null) return
            ctx.stopService(Intent(ctx, AppExitService::class.java))
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int = START_NOT_STICKY

    override fun onTaskRemoved(rootIntent: Intent?) {
        val ctx = applicationContext
        val walking = WalkLiveNotifier.active(ctx)
        WorkoutLiveStore.clear(ctx)
        WorkoutLiveNotifier.cancel(ctx)
        WalkLiveNotifier.end(ctx)
        stopSelf()
        // The location service is in this process: ending it ends the walk and its notification.
        if (walking) android.os.Process.killProcess(android.os.Process.myPid())
    }
}
