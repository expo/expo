@file:SuppressLint("RestrictedApi")

package expo.modules.widgets

import android.annotation.SuppressLint
import android.content.Context
import android.content.res.Configuration
import android.graphics.Color as AndroidColor
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.DpSize
import androidx.glance.Emittable
import androidx.glance.EmittableButton
import androidx.glance.EmittableWithChildren
import androidx.glance.GlanceModifier
import androidx.glance.layout.EmittableBox
import androidx.glance.text.EmittableText
import androidx.glance.unit.ColorProvider
import com.facebook.react.bridge.ReadableMap
import androidx.glance.color.ColorProvider as dayNightColorProvider

internal class WidgetColorPass(private val nightColors: List<Color?>? = null) {
  val recorded = mutableListOf<Color?>()
  private var index = 0

  fun provider(color: Color?): ColorProvider? {
    if (nightColors == null) {
      recorded += color
      return color?.let { ColorProvider(it) }
    }
    val night = nightColors[index++]
    return if (color != null && night != null) dayNightColorProvider(day = color, night = night) else null
  }
}

internal fun toDayNightPeekRoot(
  context: Context,
  light: ReadableMap,
  dark: ReadableMap,
  source: InteractionSource,
  size: DpSize
): Emittable {
  val current = if (context.colorScheme() == "dark") dark else light
  val lightMap = light.toHashMap()
  val darkMap = dark.toHashMap()
  if (lightMap == darkMap || !differsOnlyInColorsAndText(lightMap, darkMap)) {
    return current.toPeekRoot(context, source, size)
  }

  val darkColors = WidgetColorPass()
  val darkRoot = dark.toPeekRoot(context, source, size, darkColors)
  val root = light.toPeekRoot(context, source, size, WidgetColorPass(darkColors.recorded))
  return if (root.overlayChangedTexts(context, darkRoot)) root else current.toPeekRoot(context, source, size)
}

private fun differsOnlyInColorsAndText(light: Any?, dark: Any?, key: String? = null): Boolean {
  return when {
    light == dark -> true
    light is Map<*, *> && dark is Map<*, *> ->
      light.keys == dark.keys && light.keys.all { differsOnlyInColorsAndText(light[it], dark[it], it as? String) }
    light is List<*> && dark is List<*> ->
      light.size == dark.size && light.indices.all { differsOnlyInColorsAndText(light[it], dark[it], key) }
    light is String && dark is String -> key == "text" || (light.isColor() && dark.isColor())
    else -> false
  }
}

private fun String.isColor(): Boolean {
  return runCatching { AndroidColor.parseColor(this) }.isSuccess
}

private fun Emittable.overlayChangedTexts(context: Context, dark: Emittable): Boolean {
  if (this is EmittableButton && dark is EmittableButton) {
    return text == dark.text
  }
  if (this !is EmittableWithChildren || dark !is EmittableWithChildren) {
    return true
  }
  return children.indices.all { index ->
    val child = children[index]
    val darkChild = dark.children[index]
    if (child is EmittableText && darkChild is EmittableText && child.text != darkChild.text) {
      children[index] = child.overlay(context, darkChild)
      true
    } else {
      child.overlayChangedTexts(context, darkChild)
    }
  }
}

private fun EmittableText.overlay(context: Context, dark: EmittableText): Emittable {
  val dayColor = checkNotNull(style).color.getColor(context.withNightMode(false))
  val nightColor = checkNotNull(dark.style).color.getColor(context.withNightMode(true))
  return EmittableBox().also {
    it.modifier = modifier
    it.children += withColor(dayNightColorProvider(day = dayColor, night = Color.Transparent))
    it.children += dark.withColor(dayNightColorProvider(day = Color.Transparent, night = nightColor))
  }
}

private fun EmittableText.withColor(color: ColorProvider): EmittableText {
  return (copy() as EmittableText).also {
    it.modifier = GlanceModifier
    it.style = style?.copy(color = color)
  }
}

private fun Context.withNightMode(night: Boolean): Context {
  val configuration = Configuration(resources.configuration)
  val nightMode = if (night) Configuration.UI_MODE_NIGHT_YES else Configuration.UI_MODE_NIGHT_NO
  configuration.uiMode = (configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or nightMode
  return createConfigurationContext(configuration)
}
