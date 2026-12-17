package expo.modules.ui.convertibles

import androidx.compose.animation.core.AnimationSpec
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.spring
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import com.facebook.react.bridge.Dynamic
import com.facebook.react.bridge.ReadableMap
import expo.modules.kotlin.types.ConverterContext
import expo.modules.kotlin.unwrap

@Composable
fun resolveAnimatable(map: Map<String, Any?>, key: String, default: Float, converterContext: ConverterContext): Float {
  val value = map[key]
  val raw = remember(value) {
    val unwrapped = if (value is Dynamic) value.unwrap() else value
    if (unwrapped is ReadableMap) unwrapped.toHashMap() else unwrapped
  }
  val animatedValue = (raw as? Map<*, *>)?.takeIf { it["\$animated"] == true }
  val targetValue = when {
    raw is Number -> raw.toFloat()
    animatedValue != null -> (animatedValue["targetValue"] as? Number)?.toFloat() ?: default
    else -> default
  }
  val spec: AnimationSpec<Float> = remember(animatedValue, converterContext) {
    if (animatedValue != null) {
      parseAnimationSpec(animatedValue["animationSpec"], converterContext) ?: spring()
    } else {
      snap()
    }
  }
  val animated by animateFloatAsState(targetValue, spec, label = key)
  return animated
}
