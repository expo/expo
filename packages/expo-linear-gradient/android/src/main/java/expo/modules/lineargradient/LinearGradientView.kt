package expo.modules.lineargradient

import android.content.Context
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Shader
import android.util.TypedValue
import io.github.expo.modules.v2.ExpoView
import io.github.expo.modules.v2.ViewProps
import io.github.expo.modules.v2.react.views.ExpoNativeView
import io.github.expo.modules.v2.views.PropsDiff

@ViewProps
class LinearGradientProps {
  val colors: IntArray? = null
  val locations: FloatArray? = null
  val startPoint: Pair<Float, Float>? = null
  val endPoint: Pair<Float, Float>? = null

  /** Eight radii in dp, two for each corner, in the order of `Path.addRoundRect`. */
  val borderRadii: FloatArray? = null
  val dither: Boolean? = null
}

@ExpoView
class LinearGradientView(context: Context) : ExpoNativeView<LinearGradientProps>(context) {
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.DITHER_FLAG)
  private val path = Path()
  private val rect = RectF()
  private var borderRadii = FloatArray(8)

  init {
    // `ExpoNativeView` is a `ViewGroup`, which skips `onDraw` by default.
    setWillNotDraw(false)
  }

  override fun didUpdateProps(diff: PropsDiff<LinearGradientProps>) {
    val props = diff.newProps
    if (diff.changed(LinearGradientProps::borderRadii)) {
      borderRadii = props.borderRadii?.map(::toPixelFromDIP)?.toFloatArray() ?: FloatArray(8)
      updatePath()
    }
    paint.isDither = props.dither ?: true
    drawGradient()
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    updatePath()
    drawGradient()
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    canvas.drawPath(path, paint)
  }

  private fun drawGradient() {
    val props = props ?: return
    val colors = props.colors ?: return
    val locations = props.locations
    // A shader needs two colors, and as many locations as colors.
    if (colors.size < 2 || (locations != null && locations.size != colors.size)) {
      return
    }
    val (startX, startY) = props.startPoint ?: (0.5f to 0f)
    val (endX, endY) = props.endPoint ?: (0.5f to 1f)
    paint.shader = LinearGradient(
      startX * width,
      startY * height,
      endX * width,
      endY * height,
      colors,
      locations,
      Shader.TileMode.CLAMP
    )
    invalidate()
  }

  private fun updatePath() {
    path.reset()
    rect.set(0f, 0f, width.toFloat(), height.toFloat())
    path.addRoundRect(rect, borderRadii, Path.Direction.CW)
  }

  private fun toPixelFromDIP(value: Float): Float =
    TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value, resources.displayMetrics)
}
