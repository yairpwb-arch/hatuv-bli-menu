package com.hatovblitafrit.hatovblitafrit

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * The workout shown outside the app (the ongoing notification), kept in
 * SharedPreferences so "סיימתי סט" works even if the app's process was
 * stopped in the background:
 *   state — what the app last sent (steps left, clock, rest)
 *   queue — sets marked done outside the app, until the app takes them
 */
object WorkoutLiveStore {
    private const val PREFS = "workout_live"
    private const val K_STATE = "state"
    private const val K_QUEUE = "queue"

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun state(ctx: Context): JSONObject? =
        prefs(ctx).getString(K_STATE, null)?.let { runCatching { JSONObject(it) }.getOrNull() }

    fun save(ctx: Context, state: JSONObject) {
        prefs(ctx).edit().putString(K_STATE, state.toString()).apply()
    }

    fun clear(ctx: Context) {
        prefs(ctx).edit().remove(K_STATE).apply()
    }

    /** Takes the queued "done" taps (and forgets them). */
    fun drain(ctx: Context): JSONArray {
        val p = prefs(ctx)
        val q = runCatching { JSONArray(p.getString(K_QUEUE, "[]")) }.getOrDefault(JSONArray())
        p.edit().remove(K_QUEUE).apply()
        return q
    }

    /**
     * "סיימתי סט": the set now is done — remember it for the app, move to the
     * next one and start its rest. Returns false when there's nothing to mark.
     */
    @Synchronized
    fun markDone(ctx: Context, now: Long = System.currentTimeMillis()): Boolean {
        val s = state(ctx) ?: return false
        if (s.optBoolean("paused")) return false
        val steps = s.optJSONArray("steps") ?: return false
        if (steps.length() == 0) return false
        val cur = steps.getJSONObject(0)

        val p = prefs(ctx)
        val q = runCatching { JSONArray(p.getString(K_QUEUE, "[]")) }.getOrDefault(JSONArray())
        q.put(JSONObject().put("ex", cur.optInt("ex")).put("set", cur.optInt("set")).put("at", now))

        val rest = JSONArray()
        for (i in 1 until steps.length()) rest.put(steps.getJSONObject(i))
        s.put("steps", rest)
        s.put("done", s.optInt("done") + 1)
        val restSec = cur.optInt("restSec", 0)
        if (rest.length() > 0 && restSec > 0) s.put("restEndsAt", now + restSec * 1000L) else s.put("restEndsAt", JSONObject.NULL)

        p.edit().putString(K_QUEUE, q.toString()).putString(K_STATE, s.toString()).apply()
        return true
    }
}
