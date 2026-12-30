package expo.modules.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.expandHorizontally
import androidx.compose.animation.expandIn
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.shrinkHorizontally
import androidx.compose.animation.shrinkOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.types.ConverterContext
import expo.modules.kotlin.types.Enumerable
import expo.modules.kotlin.views.ComposeProps
import expo.modules.kotlin.views.FunctionalComposableScope
import expo.modules.kotlin.types.OptimizedRecord
import expo.modules.kotlin.views.OptimizedComposeProps
import expo.modules.ui.convertibles.AlignmentType
import expo.modules.ui.convertibles.parseAnimationSpec
import expo.modules.ui.convertibles.parseFiniteAnimationSpec

// region Transition types

enum class EnterTransitionType(val value: String) : Enumerable {
  FADE_IN("fadeIn"),
  SLIDE_IN_HORIZONTALLY("slideInHorizontally"),
  SLIDE_IN_VERTICALLY("slideInVertically"),
  EXPAND_IN("expandIn"),
  EXPAND_HORIZONTALLY("expandHorizontally"),
  EXPAND_VERTICALLY("expandVertically"),
  SCALE_IN("scaleIn")
}

enum class ExitTransitionType(val value: String) : Enumerable {
  FADE_OUT("fadeOut"),
  SLIDE_OUT_HORIZONTALLY("slideOutHorizontally"),
  SLIDE_OUT_VERTICALLY("slideOutVertically"),
  SHRINK_OUT("shrinkOut"),
  SHRINK_HORIZONTALLY("shrinkHorizontally"),
  SHRINK_VERTICALLY("shrinkVertically"),
  SCALE_OUT("scaleOut")
}

@OptimizedRecord
data class EnterTransitionRecord(
  @Field val type: EnterTransitionType = EnterTransitionType.FADE_IN,
  @Field val initialAlpha: Float? = null,
  @Field val initialOffsetX: Float? = null,
  @Field val initialOffsetY: Float? = null,
  @Field val initialScale: Float? = null,
  @Field val expandFrom: AlignmentType? = null,
  @Field val clip: Boolean? = null,
  @Field val animationSpec: Map<String, Any?>? = null
) : Record

@OptimizedRecord
data class ExitTransitionRecord(
  @Field val type: ExitTransitionType = ExitTransitionType.FADE_OUT,
  @Field val targetAlpha: Float? = null,
  @Field val targetOffsetX: Float? = null,
  @Field val targetOffsetY: Float? = null,
  @Field val targetScale: Float? = null,
  @Field val shrinkTowards: AlignmentType? = null,
  @Field val clip: Boolean? = null,
  @Field val animationSpec: Map<String, Any?>? = null
) : Record

// endregion

// region Transition conversion

// TODO(@ubax): expose initialSize and targetSize parameters for expand and shrink transitions

// Each branch omits animationSpec when JS does not set it, so that Compose keeps its own default spring.
private fun EnterTransitionRecord.toComposeTransition(converterContext: ConverterContext): EnterTransition {
  val clip = clip ?: true
  return when (type) {
    EnterTransitionType.FADE_IN -> {
      val spec = parseAnimationSpec(animationSpec, converterContext)
      val alpha = initialAlpha ?: 0f
      if (spec != null) {
        fadeIn(spec, alpha)
      } else {
        fadeIn(initialAlpha = alpha)
      }
    }
    EnterTransitionType.SLIDE_IN_HORIZONTALLY -> {
      val spec = parseFiniteAnimationSpec<IntOffset>(animationSpec, converterContext)
      val fraction = initialOffsetX
      val offset: (Int) -> Int = { size -> fraction?.let { (size * it).toInt() } ?: (-size / 2) }
      if (spec != null) {
        slideInHorizontally(spec, offset)
      } else {
        slideInHorizontally(initialOffsetX = offset)
      }
    }
    EnterTransitionType.SLIDE_IN_VERTICALLY -> {
      val spec = parseFiniteAnimationSpec<IntOffset>(animationSpec, converterContext)
      val fraction = initialOffsetY
      val offset: (Int) -> Int = { size -> fraction?.let { (size * it).toInt() } ?: (-size / 2) }
      if (spec != null) {
        slideInVertically(spec, offset)
      } else {
        slideInVertically(initialOffsetY = offset)
      }
    }
    EnterTransitionType.EXPAND_IN -> {
      val spec = parseFiniteAnimationSpec<IntSize>(animationSpec, converterContext)
      val from = expandFrom?.toAlignment() ?: Alignment.BottomEnd
      if (spec != null) {
        expandIn(spec, from, clip)
      } else {
        expandIn(expandFrom = from, clip = clip)
      }
    }
    EnterTransitionType.EXPAND_HORIZONTALLY -> {
      val spec = parseFiniteAnimationSpec<IntSize>(animationSpec, converterContext)
      val from = expandFrom?.toHorizontalAlignment() ?: Alignment.End
      if (spec != null) {
        expandHorizontally(spec, from, clip)
      } else {
        expandHorizontally(expandFrom = from, clip = clip)
      }
    }
    EnterTransitionType.EXPAND_VERTICALLY -> {
      val spec = parseFiniteAnimationSpec<IntSize>(animationSpec, converterContext)
      val from = expandFrom?.toVerticalAlignment() ?: Alignment.Bottom
      if (spec != null) {
        expandVertically(spec, from, clip)
      } else {
        expandVertically(expandFrom = from, clip = clip)
      }
    }
    EnterTransitionType.SCALE_IN -> {
      val spec = parseAnimationSpec(animationSpec, converterContext)
      val scale = initialScale ?: 0f
      if (spec != null) {
        scaleIn(spec, scale)
      } else {
        scaleIn(initialScale = scale)
      }
    }
  }
}

private fun ExitTransitionRecord.toComposeTransition(converterContext: ConverterContext): ExitTransition {
  val clip = clip ?: true
  return when (type) {
    ExitTransitionType.FADE_OUT -> {
      val spec = parseAnimationSpec(animationSpec, converterContext)
      val alpha = targetAlpha ?: 0f
      if (spec != null) {
        fadeOut(spec, alpha)
      } else {
        fadeOut(targetAlpha = alpha)
      }
    }
    ExitTransitionType.SLIDE_OUT_HORIZONTALLY -> {
      val spec = parseFiniteAnimationSpec<IntOffset>(animationSpec, converterContext)
      val fraction = targetOffsetX
      val offset: (Int) -> Int = { size -> fraction?.let { (size * it).toInt() } ?: (-size / 2) }
      if (spec != null) {
        slideOutHorizontally(spec, offset)
      } else {
        slideOutHorizontally(targetOffsetX = offset)
      }
    }
    ExitTransitionType.SLIDE_OUT_VERTICALLY -> {
      val spec = parseFiniteAnimationSpec<IntOffset>(animationSpec, converterContext)
      val fraction = targetOffsetY
      val offset: (Int) -> Int = { size -> fraction?.let { (size * it).toInt() } ?: (-size / 2) }
      if (spec != null) {
        slideOutVertically(spec, offset)
      } else {
        slideOutVertically(targetOffsetY = offset)
      }
    }
    ExitTransitionType.SHRINK_OUT -> {
      val spec = parseFiniteAnimationSpec<IntSize>(animationSpec, converterContext)
      val towards = shrinkTowards?.toAlignment() ?: Alignment.BottomEnd
      if (spec != null) {
        shrinkOut(spec, towards, clip)
      } else {
        shrinkOut(shrinkTowards = towards, clip = clip)
      }
    }
    ExitTransitionType.SHRINK_HORIZONTALLY -> {
      val spec = parseFiniteAnimationSpec<IntSize>(animationSpec, converterContext)
      val towards = shrinkTowards?.toHorizontalAlignment() ?: Alignment.End
      if (spec != null) {
        shrinkHorizontally(spec, towards, clip)
      } else {
        shrinkHorizontally(shrinkTowards = towards, clip = clip)
      }
    }
    ExitTransitionType.SHRINK_VERTICALLY -> {
      val spec = parseFiniteAnimationSpec<IntSize>(animationSpec, converterContext)
      val towards = shrinkTowards?.toVerticalAlignment() ?: Alignment.Bottom
      if (spec != null) {
        shrinkVertically(spec, towards, clip)
      } else {
        shrinkVertically(shrinkTowards = towards, clip = clip)
      }
    }
    ExitTransitionType.SCALE_OUT -> {
      val spec = parseAnimationSpec(animationSpec, converterContext)
      val scale = targetScale ?: 0f
      if (spec != null) {
        scaleOut(spec, scale)
      } else {
        scaleOut(targetScale = scale)
      }
    }
  }
}

private fun List<EnterTransitionRecord>.toComposedEnterTransition(converterContext: ConverterContext): EnterTransition? =
  map { it.toComposeTransition(converterContext) }.reduceOrNull { acc, transition -> acc + transition }

private fun List<ExitTransitionRecord>.toComposedExitTransition(converterContext: ConverterContext): ExitTransition? =
  map { it.toComposeTransition(converterContext) }.reduceOrNull { acc, transition -> acc + transition }

// endregion

@OptimizedComposeProps
data class AnimatedVisibilityProps(
  val visible: Boolean = true,
  val enterTransition: List<EnterTransitionRecord>? = null,
  val exitTransition: List<ExitTransitionRecord>? = null,
  val modifiers: ModifierList = emptyList()
) : ComposeProps

@Composable
fun FunctionalComposableScope.AnimatedVisibilityContent(props: AnimatedVisibilityProps) {
  val enter = props.enterTransition?.takeIf { it.isNotEmpty() }?.toComposedEnterTransition(appContext)
  val exit = props.exitTransition?.takeIf { it.isNotEmpty() }?.toComposedExitTransition(appContext)

  AnimatedVisibility(
    visible = props.visible,
    enter = enter ?: (fadeIn() + expandIn()),
    exit = exit ?: (fadeOut() + shrinkOut()),
    modifier = ModifierRegistry
      .applyModifiers(props.modifiers, appContext, composableScope, globalEventDispatcher)
  ) {
    Children(UIComposableScope())
  }
}
