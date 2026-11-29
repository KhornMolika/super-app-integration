package com.fsa.qa.nativesdk

import android.app.Activity
import android.content.Intent
import com.fsasuperapp.miniapp.native_sdk.FSAMiniAppNativeEntry

/**
 * Entry point the Super App calls (Bridge class "QaNativeSdk" in the
 * Backoffice). The Super App runs, on the main thread:
 *
 *   QaNativeSdk.initialize(userId, jwtToken)
 *   QaNativeSdk.present(activity) { ... }
 */
object QaNativeSdk : FSAMiniAppNativeEntry {
    internal var userId: String? = null
        private set

    internal var hasToken: Boolean = false
        private set

    private var onClose: (() -> Unit)? = null

    override fun initialize(userId: String, jwtToken: String) {
        this.userId = userId
        this.hasToken = jwtToken.isNotBlank()
    }

    override fun present(activity: Activity, onClose: () -> Unit) {
        // A previous screen that never reported closing is closed now
        finished()
        this.onClose = onClose
        activity.startActivity(Intent(activity, QaNativeActivity::class.java))
    }

    /** Called by QaNativeActivity when it goes away; tells the Super App once. */
    internal fun finished() {
        val callback = onClose ?: return
        onClose = null
        callback()
    }
}
