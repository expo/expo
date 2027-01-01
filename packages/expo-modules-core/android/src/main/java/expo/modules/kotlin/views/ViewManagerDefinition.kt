package expo.modules.kotlin.views

import android.content.Context
import android.view.View
import android.view.ViewGroup
import com.facebook.react.bridge.ReactContext
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.BaseAsyncFunctionComponent
import expo.modules.kotlin.getUnimoduleProxy

/**
 * The name and the view type are known up front. The rest may be built on first use, see [lazy].
 */
class ViewManagerDefinition private constructor(
  internal val name: String,
  internal val viewType: Class<out View>,
  private val content: Lazy<Content>,
  private val canHaveStateProps: Boolean
) {
  constructor(
    viewFactory: (Context, AppContext) -> View,
    viewType: Class<out View>,
    props: Map<String, AnyViewProp> = emptyMap(),
    name: String = viewType.name,
    onViewDestroys: ((View) -> Unit)? = null,
    callbacksDefinition: CallbacksDefinition? = null,
    viewGroupDefinition: ViewGroupDefinition? = null,
    onViewDidUpdateProps: ((View) -> Unit)? = null,
    asyncFunctions: List<BaseAsyncFunctionComponent> = emptyList()
  ) : this(
    name,
    viewType,
    lazyOf(
      Content(
        viewFactory,
        props,
        onViewDestroys,
        callbacksDefinition,
        viewGroupDefinition,
        onViewDidUpdateProps,
        asyncFunctions
      )
    ),
    canHaveStateProps = true
  )

  private class Content(
    val viewFactory: (Context, AppContext) -> View,
    val props: Map<String, AnyViewProp>,
    val onViewDestroys: ((View) -> Unit)?,
    val callbacksDefinition: CallbacksDefinition?,
    val viewGroupDefinition: ViewGroupDefinition?,
    val onViewDidUpdateProps: ((View) -> Unit)?,
    val asyncFunctions: List<BaseAsyncFunctionComponent>
  ) {
    val propsNames: List<String> = props.keys.toList()
  }

  /**
   * Whether the full definition was built. Eager definitions are always built.
   */
  internal val isBuilt: Boolean
    get() = content.isInitialized()

  internal val props: Map<String, AnyViewProp>
    get() = content.value.props

  val onViewDestroys: ((View) -> Unit)?
    get() = content.value.onViewDestroys

  val callbacksDefinition: CallbacksDefinition?
    get() = content.value.callbacksDefinition

  val viewGroupDefinition: ViewGroupDefinition?
    get() = content.value.viewGroupDefinition

  val onViewDidUpdateProps: ((View) -> Unit)?
    get() = content.value.onViewDidUpdateProps

  val asyncFunctions: List<BaseAsyncFunctionComponent>
    get() = content.value.asyncFunctions

  val propsNames: List<String>
    get() = content.value.propsNames

  /**
   * Props that Fabric reads from the view state. A lazy definition can't have them, so they're known without building it.
   */
  internal val stateProps: List<AnyViewProp>
    get() = if (canHaveStateProps) {
      props.values.filter { it.isStateProp }
    } else {
      emptyList()
    }

  fun createView(context: Context, appContext: AppContext): View = content.value.viewFactory(context, appContext)

  fun getViewManagerType(): ViewManagerType {
    return if (ViewGroup::class.java.isAssignableFrom(viewType)) {
      ViewManagerType.GROUP
    } else {
      ViewManagerType.SIMPLE
    }
  }

  fun handleException(view: View, exception: CodedException) {
    val reactContext = (view.context as? ReactContext) ?: return
    val nativeModulesProxy = reactContext.getUnimoduleProxy() ?: return
    val appContext = nativeModulesProxy.kotlinInteropModuleRegistry.appContext
    appContext.jsLogger?.error(
      message = exception.message.toString(),
      cause = exception
    )
  }

  companion object {
    /**
     * Creates a definition that calls [build] once, on first use, from any thread.
     * Fabric registers components before any view exists and needs their state props, so the built definition can't have any.
     */
    @PublishedApi
    internal fun lazy(
      name: String,
      viewType: Class<out View>,
      build: () -> ViewManagerDefinition
    ): ViewManagerDefinition = ViewManagerDefinition(
      name,
      viewType,
      kotlin.lazy {
        val definition = build()
        check(definition.name == name && definition.viewType == viewType) {
          "The lazy definition of the view '$name' built the view '${definition.name}' of type '${definition.viewType}'."
        }
        check(definition.stateProps.isEmpty()) {
          "The lazy definition of the view '$name' can't have state props."
        }
        definition.content.value
      },
      canHaveStateProps = false
    )
  }
}
