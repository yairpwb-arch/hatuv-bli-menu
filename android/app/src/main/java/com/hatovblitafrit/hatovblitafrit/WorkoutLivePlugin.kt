package com.hatovblitafrit.hatovblitafrit

import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject

/**
 * WorkoutLive — the workout outside the app (see src/plugins/WorkoutLivePlugin.ts).
 *   sync(state)  — show / update the ongoing notification
 *   end()        — remove it
 *   drainDone()  — sets marked with "סיימתי סט" since last time
 * Event: 'setDone' when the button was tapped while the app is alive.
 */
@CapacitorPlugin(name = "WorkoutLive")
class WorkoutLivePlugin : Plugin() {
    companion object {
        @Volatile var instance: WorkoutLivePlugin? = null
    }

    override fun load() {
        instance = this
    }

    override fun handleOnResume() {
        WorkoutLiveNotifier.appInFront = true
    }

    override fun handleOnPause() {
        WorkoutLiveNotifier.appInFront = false
    }

    override fun handleOnDestroy() {
        if (instance === this) instance = null
    }

    fun notifySetDone() {
        notifyListeners("setDone", JSObject())
    }

    @PluginMethod
    fun sync(call: PluginCall) {
        val ctx = context
        val state = JSONObject(call.data.toString())
        WorkoutLiveStore.save(ctx, state)
        WorkoutLiveNotifier.show(ctx)
        call.resolve()
    }

    @PluginMethod
    fun end(call: PluginCall) {
        WorkoutLiveStore.clear(context)
        WorkoutLiveNotifier.cancel(context)
        call.resolve()
    }

    @PluginMethod
    fun drainDone(call: PluginCall) {
        val q = WorkoutLiveStore.drain(context)
        call.resolve(JSObject().put("items", JSArray(q.toString())))
    }
}
