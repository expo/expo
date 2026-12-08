package expo.modules.v2demo

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.util.TypedValue
import io.github.expo.modules.v2.ExpoView
import io.github.expo.modules.v2.ViewProps
import io.github.expo.modules.v2.react.views.ExpoNativeView
import io.github.expo.modules.v2.views.PropsDiff

@ViewProps
class DemoViewProps {
  val title: String = ""
  val color: Int = Color.LTGRAY
}

@ExpoView
class DemoView(context: Context) : ExpoNativeView<DemoViewProps>(context) {
  private val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    color = Color.BLACK
    textAlign = Paint.Align.CENTER
    textSize = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, 18f, resources.displayMetrics)
  }

  init {
    // `DemoView` is a `ViewGroup`, which skips `onDraw` by default.
    setWillNotDraw(false)
  }

  override fun didUpdateProps(diff: PropsDiff<DemoViewProps>) {
    if (diff.changed { color }) {
      setBackgroundColor(diff.newProps.color)
    }

    if (diff.changed { title }) {
      invalidate()
    }
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val title = props?.title ?: return
    val baseline = height / 2f - (textPaint.descent() + textPaint.ascent()) / 2f
    canvas.drawText(title, width / 2f, baseline, textPaint)
  }
}
