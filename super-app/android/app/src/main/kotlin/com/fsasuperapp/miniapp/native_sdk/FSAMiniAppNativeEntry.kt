// Provided by the Super App at runtime for Native SDK mini apps, which compile
// against it with compileOnly. Keep identical to
// packages/fsa-superapp-miniapp-native-sdk/android/src/main/kotlin/com/fsasuperapp/miniapp/native_sdk/FSAMiniAppNativeEntry.kt
package com.fsasuperapp.miniapp.native_sdk

import android.app.Activity

/**
 * The contract every Android Native SDK mini app implements.
 *
 * Implement it on a Kotlin `object` (not a class): when a Super Admin approves
 * the mini app, the platform generates this call into the Super App's
 * MainActivity, using the object name entered in the Backoffice:
 *
 * ```kotlin
 * SpaBookingSdk.initialize(userId, jwtToken)
 * SpaBookingSdk.present(activity) { /* the mini app closed */ }
 * ```
 *
 * Both run on the main thread. Call `onClose` exactly once, when your screen
 * finishes (finish(), back press, or an error), so the Super App knows the
 * mini app is no longer open.
 */
interface FSAMiniAppNativeEntry {
    /**
     * Called right before [present], each time the user opens the mini app.
     *
     * @param userId the signed-in Super App user's id
     * @param jwtToken a short-lived token for this mini app; verify it on your
     *   server against the Super App JWKS (`/api/auth/jwks`) before trusting it
     */
    fun initialize(userId: String, jwtToken: String)

    /**
     * Shows the mini app, usually by starting your own Activity from [activity].
     *
     * @param activity the Super App activity to start from
     * @param onClose call once when the mini app is closed
     */
    fun present(activity: Activity, onClose: () -> Unit)
}
