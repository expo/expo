// Copyright 2015-present 650 Industries. All rights reserved.

package expo.modules.devbanner

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.AnimatorSet
import android.animation.ObjectAnimator
import android.app.Activity
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.SystemClock
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.animation.AccelerateInterpolator
import android.view.animation.DecelerateInterpolator
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.PopupWindow
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import expo.core.R

private const val TOP_MARGIN_DP = 16f
private const val TOP_MARGIN_BELOW_INSET_DP = 12f
private const val SIDE_MARGIN_DP = 16f
private const val LABEL_HORIZONTAL_PADDING_DP = 16f
private const val LABEL_VERTICAL_PADDING_DP = 10f
private const val DISMISS_BUTTON_SIZE_DP = 26f
private const val DISMISS_BUTTON_ICON_PADDING_DP = 4f
private const val DISMISS_BUTTON_START_MARGIN_DP = 8f
private const val DISMISS_BUTTON_END_PADDING_DP = 10f
private const val DISMISS_BUTTON_BACKGROUND_ALPHA = 51
private const val MIN_HEIGHT_DP = 44f
private const val CORNER_RADIUS_DP = 1000f
private const val TEXT_SIZE_SP = 13f
private const val LINE_SPACING_DP = 2f
private const val ANIMATION_DURATION_MS = 200L
private const val MIN_PRESENTED_TIME_MS = 600L
private const val HIDDEN_SCALE = 0.85f
private const val HIDDEN_ANCHOR_OFFSET = 0.05f

/**
 * A floating capsule at the top of the screen, in a popup window above the app, for a message shown
 * during development. It follows the design of React Native's dev loading banner (`DevBanner`),
 * without its stacked banners and dimming. UI thread only.
 */
internal class DevBanner {
  private var popup: PopupWindow? = null
  private var pill: LinearLayout? = null
  private var textView: TextView? = null
  private var dismissButton: ImageView? = null
  private var hideAnimator: Animator? = null
  private var showTimeMs = 0L

  fun show(activity: Activity, message: String, textColor: Int, backgroundColor: Int, hasDismissButton: Boolean) {
    hideAnimator?.cancel()
    showTimeMs = SystemClock.uptimeMillis()

    val existingPill = pill
    val existingTextView = textView
    val existingDismissButton = dismissButton
    if (popup?.isShowing == true && existingPill != null && existingTextView != null && existingDismissButton != null) {
      applyContent(existingPill, existingTextView, existingDismissButton, message, textColor, backgroundColor, hasDismissButton)
      return
    }

    val textView = TextView(activity).apply {
      gravity = Gravity.CENTER
      setTextSize(TypedValue.COMPLEX_UNIT_SP, TEXT_SIZE_SP)
      typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
      includeFontPadding = false
      setLineSpacing(dpToPx(LINE_SPACING_DP).toFloat(), 1f)
      setPadding(0, dpToPx(LABEL_VERTICAL_PADDING_DP), 0, dpToPx(LABEL_VERTICAL_PADDING_DP))
    }
    val dismissButton = ImageView(activity).apply {
      setImageResource(R.drawable.expo_dev_banner_dismiss)
      contentDescription = "Dismiss"
      val iconPadding = dpToPx(DISMISS_BUTTON_ICON_PADDING_DP)
      setPadding(iconPadding, iconPadding, iconPadding, iconPadding)
      setOnClickListener { hide() }
    }
    val dismissButtonSize = textView.dpToPx(DISMISS_BUTTON_SIZE_DP)
    val dismissButtonStartMargin = textView.dpToPx(DISMISS_BUTTON_START_MARGIN_DP)
    val pill = LinearLayout(activity).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      minimumHeight = dpToPx(MIN_HEIGHT_DP)
      addView(textView, ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
      addView(
        dismissButton,
        LinearLayout.LayoutParams(dismissButtonSize, dismissButtonSize).apply {
          marginStart = dismissButtonStartMargin
        }
      )
      setOnClickListener { hide() }
    }
    applyContent(pill, textView, dismissButton, message, textColor, backgroundColor, hasDismissButton)

    val decorView = activity.window.decorView
    val insets = ViewCompat.getRootWindowInsets(decorView)
      ?.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
    val topInset = insets?.top ?: 0
    val sideInset = maxOf(insets?.left ?: 0, insets?.right ?: 0) + pill.dpToPx(SIDE_MARGIN_DP)
    val dismissButtonWidth = if (hasDismissButton) {
      dismissButtonSize + dismissButtonStartMargin
    } else {
      0
    }
    textView.maxWidth = decorView.width - 2 * sideInset - pill.paddingStart - pill.paddingEnd - dismissButtonWidth
    val topOffset = if (topInset > 0) {
      topInset + pill.dpToPx(TOP_MARGIN_BELOW_INSET_DP)
    } else {
      pill.dpToPx(TOP_MARGIN_DP)
    }

    val popup = PopupWindow(pill, ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
    popup.windowLayoutType = WindowManager.LayoutParams.TYPE_APPLICATION_SUB_PANEL
    try {
      popup.showAtLocation(decorView, Gravity.TOP or Gravity.CENTER_HORIZONTAL, 0, topOffset)
    } catch (e: WindowManager.BadTokenException) {
      return
    }
    // Without this, the system animates the window's move when a new message resizes it about its center.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      (pill.rootView.layoutParams as? WindowManager.LayoutParams)?.let {
        it.setCanPlayMoveAnimation(false)
        activity.windowManager.updateViewLayout(pill.rootView, it)
      }
    }
    this.popup = popup
    this.pill = pill
    this.textView = textView
    this.dismissButton = dismissButton
    animateIn(pill)
  }

  fun updateMessage(message: String) {
    textView?.text = message
  }

  fun hide() {
    val popup = popup ?: return
    val pill = pill ?: return
    if (!popup.isShowing || hideAnimator != null) {
      return
    }
    setHiddenPivot(pill)
    val animator = AnimatorSet().apply {
      playTogether(
        ObjectAnimator.ofFloat(pill, View.ALPHA, 0f),
        ObjectAnimator.ofFloat(pill, View.SCALE_X, HIDDEN_SCALE),
        ObjectAnimator.ofFloat(pill, View.SCALE_Y, HIDDEN_SCALE)
      )
      startDelay = maxOf(0L, MIN_PRESENTED_TIME_MS - (SystemClock.uptimeMillis() - showTimeMs))
      duration = ANIMATION_DURATION_MS
      interpolator = AccelerateInterpolator()
      addListener(object : AnimatorListenerAdapter() {
        private var canceled = false

        override fun onAnimationCancel(animation: Animator) {
          canceled = true
        }

        override fun onAnimationEnd(animation: Animator) {
          hideAnimator = null
          if (canceled) {
            animateToVisible(pill)
          } else {
            dismissImmediately()
          }
        }
      })
    }
    hideAnimator = animator
    animator.start()
  }

  fun dismissImmediately() {
    val popup = popup
    this.popup = null
    pill = null
    textView = null
    dismissButton = null
    hideAnimator?.cancel()
    if (popup?.isShowing == true) {
      popup.dismiss()
    }
  }

  private fun applyContent(
    pill: View,
    textView: TextView,
    dismissButton: ImageView,
    message: String,
    textColor: Int,
    backgroundColor: Int,
    hasDismissButton: Boolean
  ) {
    pill.background = GradientDrawable().apply {
      setColor(backgroundColor)
      cornerRadius = pill.dpToPx(CORNER_RADIUS_DP).toFloat()
    }
    pill.setPaddingRelative(
      pill.dpToPx(LABEL_HORIZONTAL_PADDING_DP),
      0,
      pill.dpToPx(
        if (hasDismissButton) {
          DISMISS_BUTTON_END_PADDING_DP
        } else {
          LABEL_HORIZONTAL_PADDING_DP
        }
      ),
      0
    )
    textView.text = message
    textView.setTextColor(textColor)
    dismissButton.visibility = if (hasDismissButton) {
      View.VISIBLE
    } else {
      View.GONE
    }
    dismissButton.setColorFilter(textColor)
    dismissButton.background = GradientDrawable().apply {
      shape = GradientDrawable.OVAL
      setColor(
        Color.argb(DISMISS_BUTTON_BACKGROUND_ALPHA, Color.red(textColor), Color.green(textColor), Color.blue(textColor))
      )
    }
  }

  private fun animateIn(pill: View) {
    pill.alpha = 0f
    pill.scaleX = HIDDEN_SCALE
    pill.scaleY = HIDDEN_SCALE
    pill.post {
      setHiddenPivot(pill)
      animateToVisible(pill)
    }
  }

  private fun animateToVisible(pill: View) {
    pill
      .animate()
      .alpha(1f)
      .scaleX(1f)
      .scaleY(1f)
      .setDuration(ANIMATION_DURATION_MS)
      .setInterpolator(DecelerateInterpolator())
      .start()
  }

  private fun setHiddenPivot(pill: View) {
    pill.pivotX = pill.width / 2f
    pill.pivotY = pill.height * (0.5f - HIDDEN_ANCHOR_OFFSET)
  }
}

private fun View.dpToPx(dp: Float): Int =
  TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, dp, resources.displayMetrics).toInt()
