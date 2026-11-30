package com.hatovblitafrit.hatovblitafrit

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import org.json.JSONObject

/**
 * The GPS walk in the notification shade. It *is* the location service's
 * notification (same id and channel as @capacitor-community/background-geolocation),
 * with the walk's numbers instead of a fixed text. From Android 14 the system
 * lets any such notification be swiped away: while the walk is on it's posted
 * again right away (deleteIntent). It goes when the walk ends, or with the app.
 */
object WalkLiveNotifier {
    /** BackgroundGeolocationService.NOTIFICATION_ID and its channel (the service's package name). */
    private const val ID = 28351
    private const val CHANNEL = "com.equimaps.capacitor_background_geolocation"
    private const val PREFS = "walk_live"
    private const val K_STATE = "state"
    private const val ORANGE = 0xFFFF8A2A.toInt()
    private val main = Handler(Looper.getMainLooper())

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun state(ctx: Context): JSONObject? =
        prefs(ctx).getString(K_STATE, null)?.let { runCatching { JSONObject(it) }.getOrNull() }

    fun save(ctx: Context, s: JSONObject) {
        prefs(ctx).edit().putString(K_STATE, s.toString()).apply()
    }

    fun active(ctx: Context) = state(ctx) != null

    fun end(ctx: Context) {
        prefs(ctx).edit().remove(K_STATE).apply()
        main.removeCallbacksAndMessages(null)
        NotificationManagerCompat.from(ctx).cancel(ID)
    }

    private fun channel(ctx: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = ctx.getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(CHANNEL) == null) {
            nm.createNotificationChannel(NotificationChannel(CHANNEL, "הליכה פעילה", NotificationManager.IMPORTANCE_DEFAULT))
        }
    }

    /** Shows it now, and once more a moment later: the location service may post its own plain one right after starting. */
    fun showSoon(ctx: Context) {
        show(ctx)
        val app = ctx.applicationContext
        main.removeCallbacksAndMessages(null)
        main.postDelayed({ show(app) }, 1500)
    }

    fun show(ctx: Context) {
        val s = state(ctx) ?: return
        channel(ctx)
        if (!NotificationManagerCompat.from(ctx).areNotificationsEnabled()) return

        val active = s.optString("phase") == "active"
        val paused = s.optBoolean("paused")
        val km = s.optString("distanceKm", "0.00")
        val pace = s.optString("pace", "—")
        val steps = if (s.isNull("steps")) null else s.optString("steps")
        val clockFrom = if (s.isNull("clockFrom")) 0L else s.optLong("clockFrom")

        val open = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: Intent(ctx, MainActivity::class.java)
        open.flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
        val dismissed = Intent(ctx, WorkoutLiveReceiver::class.java).setAction(WorkoutLiveReceiver.ACTION_WALK_DISMISSED)

        val b = NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_steps_notification)
            .setColor(ORANGE)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_WORKOUT)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setContentIntent(PendingIntent.getActivity(ctx, 10, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
            .setDeleteIntent(PendingIntent.getBroadcast(ctx, 11, dismissed, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
            .setRequestPromotedOngoing(true)

        if (!active) {
            b.setContentTitle("מוכנים להליכה")
                .setContentText("לחצו \"התחל\" באפליקציה כשאתם יוצאים לדרך")
        } else {
            val bits = listOfNotNull("קצב $pace", steps?.let { "$it צעדים" })
            b.setContentTitle(if (paused) "ההליכה מושהית · $km ק\"מ" else "הליכה · $km ק\"מ")
                .setContentText(bits.joinToString(" · "))
                .setShortCriticalText("$km ק\"מ")
            if (!paused && clockFrom > 0) {
                b.setShowWhen(true).setWhen(clockFrom).setUsesChronometer(true)
            }
        }
        try {
            NotificationManagerCompat.from(ctx).notify(ID, b.build())
        } catch (_: SecurityException) {
            /* notifications not allowed */
        }
    }
}
