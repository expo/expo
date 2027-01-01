package expo.modules.kotlin.modules

/**
 * Marks a [Module] whose definition can be built on first use instead of at app launch.
 *
 * It takes effect only when the module is registered with a name,
 * for example `{ "class": "...", "name": "..." }` in `expo-module.config.json`.
 * Otherwise, the registry needs the definition to know the name of the module.
 *
 * Only implement it when the definition has no lifecycle listeners (`OnCreate`, `OnDestroy`, `OnActivity*`, `OnNewIntent`, `OnUserLeavesActivity`),
 * no `RegisterActivityContracts`, no views and no classes, and when building it has no side effects.
 * The registry doesn't build the definition to post lifecycle events, register activity contracts or look up views and classes.
 * Building a definition that breaks these rules throws an exception.
 */
interface LazyModuleDefinition
