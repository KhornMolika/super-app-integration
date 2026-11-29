package com.fsa.qa.nativesdk

import android.app.Activity
import android.graphics.Color
import android.graphics.Typeface
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/**
 * The QA screen, opened by QaNativeSdk.present. Shows which SDK version is
 * running and what the Super App handed over, so a tester can confirm an
 * update or a rollback on the phone. Built in code: no resources needed.
 */
class QaNativeActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val pad = dp(24)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(pad, pad, pad, pad)
            setBackgroundColor(Color.parseColor("#F8FAFC"))

            addView(text("QA Native SDK", 22f, "#0F172A", bold = true))
            addView(text("Version ${BuildConfig.SDK_VERSION}", 28f, "#0369A1", bold = true).apply {
                setPadding(0, dp(12), 0, dp(12))
            })
            addView(text("Signed in as ${QaNativeSdk.userId ?: "unknown user"}", 14f, "#334155"))
            addView(text(
                if (QaNativeSdk.hasToken) "Sign-in token received" else "No sign-in token",
                14f,
                if (QaNativeSdk.hasToken) "#047857" else "#B91C1C",
            ))
            addView(
                Button(this@QaNativeActivity).apply {
                    text = "Back to the Super App"
                    setOnClickListener { finish() }
                },
                LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(32) },
            )
        }
        setContentView(root)
    }

    override fun onDestroy() {
        super.onDestroy()
        // Rotation recreates the screen; only a real close tells the Super App
        if (isFinishing) QaNativeSdk.finished()
    }

    private fun text(value: String, size: Float, color: String, bold: Boolean = false) =
        TextView(this).apply {
            text = value
            textSize = size
            setTextColor(Color.parseColor(color))
            gravity = Gravity.CENTER
            if (bold) setTypeface(typeface, Typeface.BOLD)
        }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
}
