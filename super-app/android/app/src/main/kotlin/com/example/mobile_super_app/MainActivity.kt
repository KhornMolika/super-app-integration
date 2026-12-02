package com.example.mobile_super_app

import com.fsasuperapp.miniapp.native_sdk.FSAMiniAppNativeEntry
import io.flutter.embedding.android.FlutterFragmentActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterFragmentActivity() {
    /** Vendor SDK screens currently being presented (guards against double launch). */
    private val inFlight = mutableSetOf<String>()

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        // Universal native launcher: one channel for every Native SDK mini app.
        // The build adds each approved SDK library (native_sdks.json); this
        // finds the vendor's entry object by class name and calls the FSA contract.
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, NATIVE_LAUNCHER_CHANNEL)
            .setMethodCallHandler { call, result ->
                if (call.method != "present") {
                    result.notImplemented()
                    return@setMethodCallHandler
                }
                val appId = call.argument<String>("appId")
                val className = call.argument<String>("className")
                val userId = call.argument<String>("userId")
                val jwtToken = call.argument<String>("jwtToken")
                if (appId.isNullOrBlank() || className.isNullOrBlank() ||
                    userId.isNullOrBlank() || jwtToken.isNullOrBlank()
                ) {
                    result.success(mapOf("status" to "error", "error" to "missing identity"))
                    return@setMethodCallHandler
                }
                if (!inFlight.add(appId)) {
                    result.success(mapOf("status" to "error", "error" to "already in progress"))
                    return@setMethodCallHandler
                }
                val entry = try {
                    loadEntry(className)
                } catch (e: ClassNotFoundException) {
                    // The SDK library is not in this build (not approved yet, or archived)
                    inFlight.remove(appId)
                    result.success(mapOf("status" to "unavailable"))
                    return@setMethodCallHandler
                } catch (e: Exception) {
                    inFlight.remove(appId)
                    result.success(mapOf("status" to "error", "error" to (e.message ?: e.javaClass.simpleName)))
                    return@setMethodCallHandler
                }
                try {
                    entry.initialize(userId, jwtToken)
                    entry.present(this) {
                        inFlight.remove(appId)
                        result.success(mapOf("status" to "completed"))
                    }
                } catch (e: Exception) {
                    inFlight.remove(appId)
                    result.success(mapOf("status" to "error", "error" to (e.message ?: e.javaClass.simpleName)))
                }
            }
    }

    /**
     * The vendor's Kotlin `object` (its INSTANCE field), checked to implement the
     * contract. Only classes that implement it can be opened, so a class name
     * cannot be used to reach anything else in the app.
     */
    private fun loadEntry(className: String): FSAMiniAppNativeEntry {
        // Load without initializing, so nothing runs before the contract check
        val type = Class.forName(className, false, classLoader)
        require(FSAMiniAppNativeEntry::class.java.isAssignableFrom(type)) {
            "$className does not implement FSAMiniAppNativeEntry"
        }
        val instance = type.getField("INSTANCE").get(null)
        return instance as FSAMiniAppNativeEntry
    }

    private companion object {
        const val NATIVE_LAUNCHER_CHANNEL = "com.example.mobile_super_app/native_launcher"
    }
}
