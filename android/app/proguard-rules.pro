# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# ── R8 (minifyEnabled) ─────────────────────────────────────────────────────
# Shrinking/obfuscation runs on the libraries (androidx, Firebase, Kotlin...).
# The native plugins are left exactly as they are: Capacitor finds plugins and
# their methods by name from JavaScript, so renaming or dropping any of their
# code would crash only when that feature is used.

# Readable crash reports in Play Console (with the uploaded mapping file).
-keepattributes SourceFile,LineNumberTable,*Annotation*,Signature,InnerClasses,EnclosingMethod
-renamesourcefileattribute SourceFile

# Capacitor itself and the bridge.
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * { @com.getcapacitor.PluginMethod public *; }
-keepclassmembers class * { @android.webkit.JavascriptInterface <methods>; }

# Each plugin the app uses (android/capacitor.settings.gradle).
-keep class com.capacitorjs.plugins.** { *; }
-keep class app.capgo.pedometer.** { *; }
-keep class dev.barooni.capacitor.calendar.** { *; }
-keep class com.fit_up.health.capacitor.** { *; }
-keep class com.revenuecat.purchases.** { *; }
-keep class com.equimaps.capacitor_background_geolocation.** { *; }
-keep class com.getcapacitor.community.** { *; }

# Health Connect reads record types by class.
-keep class androidx.health.connect.client.records.** { *; }

# The app's own activity.
-keep class com.hatovblitafrit.hatovblitafrit.** { *; }
