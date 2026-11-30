package com.hatovblitafrit.hatovblitafrit

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import org.json.JSONObject

/**
 * The workout as an ongoing notification: the set now (or the rest countdown
 * and what's next), the workout clock, and a "סיימתי סט" button. On Android 16
 * it's asked to be "promoted" (a Live Update: a chip in the status bar).
 * When a rest ends while the app is in the background, a short alert buzzes.
 */
object WorkoutLiveNotifier {
    const val CHANNEL = "workout_live"
    private const val CHANNEL_REST = "workout_rest"
    const val ID = 4711
    private const val ID_REST = 4712
    private const val ORANGE = 0xFFFF8A2A.toInt()

    /** The app is on screen (set by the plugin): no rest alert then, the app buzzes itself. */
    @Volatile var appInFront = true

    private fun channels(ctx: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = ctx.getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(CHANNEL) == null) {
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL, "אימון פעיל", NotificationManager.IMPORTANCE_LOW).apply {
                    description = "התרגיל הבא, המנוחה והזמן, כשיוצאים מהאפליקציה באמצע אימון"
                    setShowBadge(false)
                },
            )
        }
        if (nm.getNotificationChannel(CHANNEL_REST) == null) {
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL_REST, "סוף המנוחה", NotificationManager.IMPORTANCE_HIGH).apply {
                    description = "רטט כשהמנוחה בין הסטים נגמרת"
                    enableVibration(true)
                    vibrationPattern = longArrayOf(0, 200, 100, 200)
                    lightColor = Color.rgb(255, 138, 42)
                },
            )
        }
    }

    private fun openApp(ctx: Context): PendingIntent {
        val i = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)
            ?: Intent(ctx, MainActivity::class.java)
        i.flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        return PendingIntent.getActivity(ctx, 0, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    private fun broadcast(ctx: Context, action: String, code: Int): PendingIntent {
        val i = Intent(ctx, WorkoutLiveReceiver::class.java).setAction(action)
        return PendingIntent.getBroadcast(ctx, code, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    /** Shows / refreshes the notification from the stored state (and the rest alert). */
    fun show(ctx: Context) {
        val s = WorkoutLiveStore.state(ctx) ?: return cancel(ctx)
        channels(ctx)
        if (!NotificationManagerCompat.from(ctx).areNotificationsEnabled()) return

        val steps = s.optJSONArray("steps")
        val now = System.currentTimeMillis()
        val paused = s.optBoolean("paused")
        val restEndsAt = if (s.isNull("restEndsAt")) 0L else s.optLong("restEndsAt")
        val resting = !paused && restEndsAt > now
        val cur: JSONObject? = if (steps != null && steps.length() > 0) steps.getJSONObject(0) else null
        val next: JSONObject? = if (steps != null && steps.length() > 1) steps.getJSONObject(1) else null
        val progress = "${s.optInt("done")}/${s.optInt("total")} סטים"

        val b = NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_workout_notification)
            .setColor(ORANGE)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_WORKOUT)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(openApp(ctx))
            .setDeleteIntent(broadcast(ctx, WorkoutLiveReceiver.ACTION_WORKOUT_DISMISSED, 3))
            .setSubText(progress)

        when {
            cur == null -> {
                b.setContentTitle("כל הכבוד! סיימתם את כל הסטים")
                    .setContentText("פתחו את האפליקציה כדי לשמור את האימון")
                    .setOngoing(false)
                    .setAutoCancel(true)
            }
            paused -> {
                b.setContentTitle("האימון מושהה")
                    .setContentText("${cur.optString("name")} · ${cur.optString("setLabel")}")
            }
            resting -> {
                b.setContentTitle("מנוחה · הבא: ${cur.optString("name")}")
                    .setContentText("${cur.optString("setLabel")} · ${cur.optString("target")}")
                    .setShowWhen(true)
                    .setWhen(restEndsAt)
                    .setUsesChronometer(true)
                    .setChronometerCountDown(true)
                    .setShortCriticalText("מנוחה")
            }
            else -> {
                val then = next?.let { " · אחר כך: ${it.optString("name")}" } ?: ""
                b.setContentTitle("${cur.optString("name")} · ${cur.optString("setLabel")}")
                    .setContentText("${cur.optString("target")}$then")
                    .setShowWhen(true)
                    .setWhen(s.optLong("startedAt", now))
                    .setUsesChronometer(true)
                    .setShortCriticalText(cur.optString("setLabel").replace("סט ", "").replace(" מתוך ", "/"))
            }
        }
        if (cur != null && !paused) {
            b.addAction(0, "סיימתי סט", broadcast(ctx, WorkoutLiveReceiver.ACTION_DONE, 1))
            // A Live Update on Android 16 (status bar chip, top of the shade).
            b.setRequestPromotedOngoing(true)
        }

        try {
            NotificationManagerCompat.from(ctx).notify(ID, b.build())
        } catch (_: SecurityException) {
            /* notifications not allowed */
        }
        scheduleRestAlert(ctx, if (resting) restEndsAt else 0L)
    }

    fun cancel(ctx: Context) {
        NotificationManagerCompat.from(ctx).cancel(ID)
        NotificationManagerCompat.from(ctx).cancel(ID_REST)
        scheduleRestAlert(ctx, 0L)
    }

    /** At `at` (0 = none): the rest-over alert. Inexact (no special permission), usually on time. */
    private fun scheduleRestAlert(ctx: Context, at: Long) {
        val am = ctx.getSystemService(AlarmManager::class.java) ?: return
        val pi = broadcast(ctx, WorkoutLiveReceiver.ACTION_REST_END, 2)
        am.cancel(pi)
        if (at > System.currentTimeMillis()) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
    }

    /** The rest is over: buzz (only when the app isn't on screen) and refresh. */
    fun restOver(ctx: Context) {
        val s = WorkoutLiveStore.state(ctx) ?: return
        show(ctx)
        if (appInFront || s.optBoolean("paused")) return
        val cur = s.optJSONArray("steps")?.takeIf { it.length() > 0 }?.getJSONObject(0) ?: return
        channels(ctx)
        val n = NotificationCompat.Builder(ctx, CHANNEL_REST)
            .setSmallIcon(R.drawable.ic_workout_notification)
            .setColor(ORANGE)
            .setContentTitle("המנוחה נגמרה")
            .setContentText("עכשיו: ${cur.optString("name")} · ${cur.optString("setLabel")}")
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setContentIntent(openApp(ctx))
            .setAutoCancel(true)
            .setTimeoutAfter(60_000)
            .build()
        try {
            NotificationManagerCompat.from(ctx).notify(ID_REST, n)
        } catch (_: SecurityException) {
            /* notifications not allowed */
        }
    }
}
