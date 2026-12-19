// Declares macro signatures whose implementations are provided by the `ExpoModulesMacros` compiler
// plugin shipped in the `expo-modules-macros` package. Keep the `#externalMacro`
// module/type names below in sync with the macro implementations in that package.

// MARK: - Macro declarations

/// An attached macro that generates an optimized synchronous function descriptor.
/// Creates a peer function that returns `OptimizedFunctionDescriptor`, for use with
/// the `Function("name", descriptor)` overload in ModuleDefinition result builders.
///
/// Usage:
///
///     @OptimizedFunction
///     private func addNumbers(a: Double, b: Double) -> Double {
///         return a + b
///     }
///
///     // In definition():
///     Function("addNumbers", addNumbers())
///
/// The generated peer function uses the optimized JSI bridge path with
/// @convention(block) closures for maximum performance.
@attached(peer, names: arbitrary)
public macro OptimizedFunction() =
  #externalMacro(module: "ExpoModulesMacros", type: "OptimizedFunctionAttachedMacro")

/// Options passed to `@JS` after the optional JS name, e.g. `@JS(.concurrent)` or
/// `@JS("doWork", .concurrent)`. The macro reads them from the source, so spell them as `.option`
/// literals rather than constants.
public enum JSOptions {
  /// Runs the body of an `async` function on the concurrent thread pool instead of the JavaScript
  /// thread. Arguments are still decoded and the result encoded on the JavaScript thread, so only
  /// the function's own work moves. Use it for work that never touches JavaScript values, such as
  /// hashing or file IO. Only valid on an `async` function.
  ///
  /// The call sends the module or shared object off the JavaScript thread, so in Swift 6 language
  /// mode the enclosing class must be `Sendable`.
  case concurrent

  /// Binds a synchronous function a second time under the given JavaScript name, as a function that
  /// returns a promise and runs the body on the concurrent thread pool, for example
  /// `@JS("textSync", .withAsync("text"))`. The body must be safe to run on any thread, since the
  /// variant isn't isolated to the JavaScript thread. Only valid on a synchronous function that isn't
  /// isolated to a global actor, and the name must be a string literal.
  ///
  /// The variant sends the module or shared object off the JavaScript thread, so in Swift 6 language
  /// mode the enclosing class must be `Sendable`.
  case withAsync(String)

  /// Caches the value of a getter-only computed property on the JavaScript object. On the first read,
  /// the getter runs and its value is stored as a read-only data property on the object, so later
  /// reads don't call into native code. Each instance of a shared object stores its own value, and the
  /// constructor stores the value of a `static` property. Each runtime runs the getter once.
  ///
  /// Use it instead of a `lazy var` for a property that more than one runtime can read, such as the
  /// main runtime and a worklet runtime: two runtimes on different threads can read a `lazy var` for
  /// the first time at once, which is a data race on its storage. Only valid on a getter-only computed
  /// property.
  case cached
}

/// Marker macro applied to module, shared object and `@JSClass` class members that should be exposed to
/// JavaScript. The accompanying `@ExpoModule`, `@SharedObject` and `@JSClass` macros discover `@JS`-marked
/// declarations and generate the matching `Function` / `AsyncFunction` / `Property` / `Constructor` registrations.
///
/// Usage:
///
///     @JS
///     func greet(name: String) -> String { ... }
///
///     @JS("doWork")
///     func performWork() async throws { ... }
///
///     @JS
///     var status: String { "ok" }
///
///     @JS(.cached)
///     var cacheDirectory: String { ... }
///
///     @JS(.concurrent)
///     func digest(data: Data) async -> Data { ... }
///
///     @JS("doWork", .concurrent)
///     func performHeavyWork() async throws { ... }
///
///     @JS("textSync", .withAsync("text"))
///     func text(path: String) throws -> String { ... }
///
/// Also emits a never-called `_assertTypesConformance_<member>` peer that statically asserts every
/// type crossing the JS boundary conforms to the JS-convertible protocol, so a non-conforming type
/// fails to compile on the user's declaration. The peer name embeds the member name, hence
/// `names: arbitrary`.
///
/// Trailing `JSOptions` tune the binding. The options-only overload exists because `.concurrent`
/// can't fill the unlabeled `jsName` slot.
@attached(peer, names: arbitrary)
public macro JS(_ jsName: String? = nil, _ options: JSOptions...) =
  #externalMacro(module: "ExpoModulesMacros", type: "JSMacro")

@attached(peer, names: arbitrary)
public macro JS(_ options: JSOptions...) =
  #externalMacro(module: "ExpoModulesMacros", type: "JSMacro")

/// Binds the member under a well-known symbol instead of a name, for example `@JS(symbol: .iterator)` binds
/// a function as `[Symbol.iterator]`, and `@JS(symbol: .toStringTag)` binds a property as
/// `[Symbol.toStringTag]`. Applies to a function or property, not to an initializer.
///
///     @JS(symbol: .iterator)
///     func makeIterator() -> JavaScriptObject { ... }
@attached(peer, names: arbitrary)
public macro JS(symbol: JavaScriptSymbol.WellKnown, _ options: JSOptions...) =
  #externalMacro(module: "ExpoModulesMacros", type: "JSMacro")

/// Binds the member under the symbol that the global symbol registry holds for the key, like
/// `Symbol.for(key)` in JavaScript, for example `@JS(symbol: "app.id")`. The key must be a string literal.
/// Applies to a function or property, not to an initializer.
@attached(peer, names: arbitrary)
public macro JS(symbol: String, _ options: JSOptions...) =
  #externalMacro(module: "ExpoModulesMacros", type: "JSMacro")

/// Options passed to `@Event` after the optional JS name, e.g. `@Event(.inline)` or
/// `@Event("tick", .blocking)`. The macro reads them from the source, so spell them as `.option`
/// literals rather than constants. Without an option, the event is scheduled on the JavaScript thread
/// and the listeners run later. An event property is callable from any thread with each option.
public enum EventOptions {
  /// Runs the listeners before the call returns when it is made on the JavaScript thread, for example
  /// from a synchronous function. On any other thread, the event is scheduled, the same as without an
  /// option. It never blocks. The listeners can call back into the module or shared object before the
  /// call returns, so emit after its state is up to date. On the JavaScript thread, the event can reach
  /// the listeners before events emitted earlier without an option. An event emitted before the shared
  /// object is paired with its JavaScript object, for example from its initializer, is dropped.
  case inline

  /// Runs the listeners before the call returns, on any thread. A call from another thread blocks until
  /// the JavaScript thread runs them: from the main thread it freezes the UI while the JavaScript thread
  /// is busy, and it deadlocks when the JavaScript thread is waiting for the calling thread, for example
  /// in `DispatchQueue.main.sync` while the main thread emits. The event can reach the listeners before
  /// events emitted earlier without an option. Don't call the property from an `async` function: it
  /// would block a thread of the cooperative pool, and the compiler doesn't report it. Prefer `.inline`
  /// unless the caller must wait for the listeners.
  case blocking
}

/// Turns a function-typed `var` on a module or shared object into a typed JavaScript event.
/// Calling the property emits the event to JavaScript, with the closure's parameter as the payload.
///
/// The JS event name defaults to the property name with a leading `on` stripped (`onProgress` emits
/// `progress`); pass `@Event("customName")` to set it explicitly. The payload type must be
/// convertible to JavaScript, and a `() -> Void` property is a no-payload event.
///
/// Usage:
///
///     @Event
///     var onProgress: (ProgressEvent) -> Void
///
///     // Emit it from anywhere:
///     onProgress(ProgressEvent(percent: 50))
///
/// Trailing `EventOptions` tune the event. The options-only overload exists because an option can't
/// fill the unlabeled `name` slot.
@attached(accessor)
@attached(peer, names: arbitrary)
public macro Event(_ name: String? = nil, _ options: EventOptions...) =
  #externalMacro(module: "ExpoModulesMacros", type: "EventMacro")

@attached(accessor)
@attached(peer, names: arbitrary)
public macro Event(_ options: EventOptions...) =
  #externalMacro(module: "ExpoModulesMacros", type: "EventMacro")

/// Options passed to `@ExpoModule` after the optional module name, for example `@ExpoModule(.availableInWorklets)` or
/// `@ExpoModule("Math", .availableInWorklets)`. The macro reads them from the source, so spell them as `.option`
/// literals.
public enum ModuleOptions {
  /// Makes the module available in worklet runtimes, such as the UI runtime of `react-native-worklets`. A worklet gets
  /// the module object with the `@JS` members of the module, and these members run on the thread of that runtime. So
  /// the members must be safe to call from more than one thread at once. Without this option, the module is
  /// `undefined` in a worklet runtime.
  case availableInWorklets
}

/// Member macro applied to a `Module` subclass. Scans the class body for declarations
/// marked with `@JS` and binds them directly into the module's JS object by a synthesized
/// `_decorateModule(object:in:)`. The `@SharedObject` and `@JSClass` classes in the `classes:` argument
/// are emitted as a `_classTypes` static, and core adds their JavaScript classes to the module's JS object.
/// The `@ExpoView` classes in the `views:` argument are emitted as a `_viewTypes` static, and core
/// registers them as native components.
///
/// The module's JavaScript name is synthesized into a `_jsName` static and read by core, so there
/// is no `Name(…)` DSL entry. It defaults to the class name; pass `@ExpoModule("CustomName")` to
/// override it.
///
/// The class gets an `@unchecked Sendable` conformance when it isn't `Sendable` yet, because native
/// code calls the module from more than one thread (for example a `.withAsync` variant runs on the
/// concurrent thread pool). Keep mutable state that more than one thread uses behind a lock or an
/// actor.
///
/// Trailing `ModuleOptions`, such as `.availableInWorklets`, tune the module. The options-only overload exists because
/// an option can't fill the unlabeled `name` slot.
///
/// Usage:
///
///     @ExpoModule
///     public final class MyModule: Module {
///       @JS
///       func greet(name: String) -> String { "Hi, \(name)" }
///     }
@attached(
  member,
  names:
    named(_jsName), named(_classTypes), named(_viewTypes), named(_isAvailableInWorklets), named(appContext),
    named(init), named(_decorateModule), named(_assertTypesConformance))
@attached(memberAttribute)
@attached(extension, conformances: AnyModule, Sendable)
public macro ExpoModule(
  _ name: String? = nil,
  _ options: ModuleOptions...,
  classes: [Any.Type] = [],
  views: [Any.Type] = []
) = #externalMacro(module: "ExpoModulesMacros", type: "ExpoModuleMacro")

@attached(
  member,
  names:
    named(_jsName), named(_classTypes), named(_viewTypes), named(_isAvailableInWorklets), named(appContext),
    named(init), named(_decorateModule), named(_assertTypesConformance))
@attached(memberAttribute)
@attached(extension, conformances: AnyModule, Sendable)
public macro ExpoModule(_ options: ModuleOptions..., classes: [Any.Type] = [], views: [Any.Type] = []) =
  #externalMacro(module: "ExpoModulesMacros", type: "ExpoModuleMacro")

/// Options passed to `@SharedObject` after the optional class name, for example `@SharedObject(.availableInWorklets)`.
/// The macro reads them from the source, so spell them as `.option` literals.
public enum SharedObjectOptions {
  /// Binds the `@JS` members of the class on an instance that a worklet gets, for example an instance that a worklet
  /// captures. These members then run on the thread of the worklet runtime, so they must be safe to call from more than
  /// one thread at once. Without it, the instance in a worklet runtime doesn't have the `@JS` members of the class,
  /// also when its superclass has the option. A worklet doesn't get the `@JS` members of a superclass without the
  /// option, also when the class has it.
  case availableInWorklets
}

/// Member macro applied to a `SharedObject` subclass. Scans the class body for declarations
/// marked with `@JS` (including a single `@JS init(...)` for the JS constructor) and
/// binds them through overrides of the `AnyJavaScriptClass` hooks that `SharedObject` implements.
/// The class's JavaScript name is emitted as a `_jsName` override. The companion
/// `@ExpoModule(classes: [Foo.self])` wires the class into the module's exposed surface.
///
/// `@JS` methods and properties are bound directly onto the class prototype by an override of
/// `_decorateClass(prototype:in:)`, `static` and `class` ones onto the class itself by an
/// override of `_decorateClass(constructor:in:)`, and a single `@JS init(...)` becomes an
/// override of `_constructInstance(this:arguments:in:)` that builds the native instance from the
/// JS arguments. Core calls them when building the class. The class must be a `SharedObject`
/// subclass, direct or not, or the `_jsName` override doesn't compile.
///
/// Like `@ExpoModule`, the macro adds an `@unchecked Sendable` conformance when the class isn't
/// `Sendable` yet. Trailing `SharedObjectOptions`, such as `.availableInWorklets`, tune the class.
///
/// Usage:
///
///     @SharedObject
///     final class Cache: SharedObject {
///       @JS
///       init(name: String) { self.name = name }
///
///       @JS
///       func get(_ key: String) -> String? { ... }
///
///       @JS
///       var size: Int { 42 }
///     }
@attached(
  member,
  names:
    named(_jsName), named(_jsClassType), named(_jsSuperclassType), named(_isAvailableInWorklets),
    named(_decorateClass), named(_constructInstance), named(_assertTypesConformance))
@attached(memberAttribute)
@attached(extension, conformances: Sendable)
public macro SharedObject(_ name: String? = nil, _ options: SharedObjectOptions...) =
  #externalMacro(module: "ExpoModulesMacros", type: "SharedObjectMacro")

@attached(
  member,
  names:
    named(_jsName), named(_jsClassType), named(_jsSuperclassType), named(_isAvailableInWorklets),
    named(_decorateClass), named(_constructInstance), named(_assertTypesConformance))
@attached(memberAttribute)
@attached(extension, conformances: Sendable)
public macro SharedObject(_ options: SharedObjectOptions...) =
  #externalMacro(module: "ExpoModulesMacros", type: "SharedObjectMacro")

/// Member + extension macro applied to any class. Gives the class a JavaScript class without making it a
/// shared object: the class needs no superclass, and its instances have no events and no registry ID. Like
/// `@SharedObject`, it binds the `@JS` members and a single `@JS init(...)` through the hooks of
/// `AnyJavaScriptClass`, and the companion `@ExpoModule(classes: [Point.self])` adds the class to the module's
/// JavaScript object. The JavaScript name defaults to the class name; pass `@JSClass("CustomName")` to
/// override it.
///
/// JavaScript gets an instance only from the constructor, which pairs the new JavaScript object with the
/// native instance. The JavaScript object holds the native instance, and native code can't return it to
/// JavaScript, so a `@JS` member can't return the class. A `@JS` function can take an instance as an
/// argument.
///
/// A class whose superclass has no JavaScript class is the root of its chain. The JavaScript class of a
/// subclass of another `@JSClass` class extends the JavaScript class of that class. A `@JSClass` class
/// can't be a shared object. Like `@SharedObject`, the macro adds an `@unchecked Sendable` conformance
/// to a root class that isn't `Sendable` yet.
///
/// Usage:
///
///     @JSClass
///     public final class Point {
///       @JS
///       init(x: Double, y: Double) { ... }
///
///       @JS
///       func distance(to other: Point) -> Double { ... }
///     }
@attached(
  member,
  conformances: AnyJavaScriptClass, AnySharedObject,
  names:
    named(_jsName), named(_jsClassType), named(_jsSuperclassType), named(_decorateClass),
    named(_constructInstance), named(_assertTypesConformance))
@attached(memberAttribute)
@attached(extension, conformances: AnyJavaScriptClass, JavaScriptDecodable, Sendable)
public macro JSClass(_ name: String? = nil) =
  #externalMacro(module: "ExpoModulesMacros", type: "JSClassMacro")

/// Member + extension macro applied to a record `struct` or `class`. Every non-`static`,
/// non-`private`/`fileprivate`, non-`lazy`, non-computed stored property is part of the record — no
/// `@Field` wrapper needed — and the macro synthesizes the whole conversion surface from each
/// property's static type: a memberwise `init`, `from(object:appContext:)`,
/// `toDictionary(appContext:)` / `toObject(appContext:)`, and the `JavaScriptDecodable` /
/// `JavaScriptEncodable` conversions `decode(_:in:)` and `encode(_:in:)`. The type is auto-conformed to
/// `Record`; the synthesized methods override `Record`'s reflection-based defaults, so it stays usable
/// anywhere a `Record` argument is expected.
///
/// A record converts only from and to JavaScript values. The synthesized `from(dictionary:appContext:)`
/// throws `RecordDictionaryConversionException`, so a record can't be created from a native dictionary.
///
/// `decode(_:in:)` and `encode(_:in:)` use the runtime they receive and don't need an app context, so
/// the record converts on any runtime. A class with an inheritance clause doesn't get them, so it
/// converts only on a runtime that an app context prepared.
///
/// Requiredness is inferred from each property: a default value makes it optional, an optional type
/// makes it nullable and optional, and a non-optional property without a default is required (the
/// factories throw `RecordPropertyRequiredException` when the source omits it).
///
/// Usage:
///
///     @Record
///     struct Options {
///       var name: String          // required
///       var count: Int = 0        // optional (has default)
///       var note: String?         // nullable + optional
///     }
@attached(
  member,
  names: named(init), named(from), named(toDictionary), named(toObject), named(decode), named(encode),
  named(_assertTypesConformance), named(_PropNames))
@attached(extension, conformances: Record)
public macro Record() =
  #externalMacro(module: "ExpoModulesMacros", type: "RecordMacro")

/// Member + extension macro applied to an `enum` whose cases each carry one associated value. The enum
/// becomes a typed union of the payload types (`A | B` in TypeScript), the named, N-case counterpart
/// of `Either`. It can be a `@JS` argument or return value, an `@Event` payload, or nested in an
/// optional, array or dictionary. Synthesized members:
///
/// - `decode(_:in:)` tries the cases in declaration order and returns the first whose payload decodes.
///   Overlapping payloads (`Int` and `Double`, records with compatible fields) resolve to the earlier
///   case, so put the more specific case first. Throws `Exceptions.UnionCaseMismatch` when none match.
/// - `encode(_:in:)` encodes the payload of the held case.
/// - `as(_:)`, one overload per payload type: `try source.as(String.self)` unwraps the payload without
///   naming the case and throws `Exceptions.UnionCaseMismatch` when a different case is held.
///
/// The type is conformed to `JavaScriptDecodable` and `JavaScriptEncodable`, and every payload type
/// must conform to both. Generic enums, payload-less cases, multiple associated values, defaults on an
/// associated value and repeated payload types are compile errors.
///
/// Usage:
///
///     @Union
///     enum Source {
///       case text(String)
///       case options(SourceOptions)   // a @Record
///     }
///
///     @JS
///     func load(_ source: Source) {       // JS: string | SourceOptions
///       switch source {
///       case .text(let text): ...
///       case .options(let options): ...
///       }
///     }
@attached(
  member,
  names: named(decode), named(encode), named(decodableKinds), named(`as`), named(_payloadTypeName),
  named(_assertTypesConformance))
@attached(extension, conformances: JavaScriptDecodable, JavaScriptEncodable)
public macro Union() =
  #externalMacro(module: "ExpoModulesMacros", type: "UnionMacro")

/// Member + extension macro applied to a struct with the props of a view of Expo Modules v2. Every stored property
/// is a prop: a function-typed property is an event, and every other property is a value prop that
/// core decodes from the props that React sends. A prop's default is its value in `Self()`, which it has
/// until React sets it and after React removes it. So each value prop needs an initial value or an
/// optional type, unless the struct declares its own `init()`. When needed, the macro generates
/// `init()`, which sets each event prop without an initial value to an empty closure.
///
/// An event prop takes no parameter or one, the payload that JavaScript gets, whose type is
/// `JavaScriptEncodable`. Calling it dispatches the event to the view's event handler in JavaScript.
///
/// Usage:
///
///     @ViewProps
///     struct CardProps {
///       var title = "Untitled"
///       var radius: Double = 0
///       var onTap: () -> Void
///     }
@attached(
  member,
  names: named(PropName), named(PropSet), named(_eventNames), named(Diff), named(init), named(_resetViewProp))
@attached(
  extension, conformances: AnyViewProps, names: named(allProps), named(propSet), named(_decode), named(_bindEvents))
public macro ViewProps() =
  #externalMacro(module: "ExpoModulesMacros", type: "ViewPropsMacro")

/// Gives the struct the props and events of another `@ViewProps` struct, as a subclass of a props class gets them in
/// Expo Modules v1. The macro adds a `base` property that holds the props of `Base`. JavaScript sets the base props by
/// their own names, and the view reads them from `base`, such as `props.base.title`. A diff names a changed base prop
/// with `.base(_:)`, such as `diff.changed(.base(.title))`.
///
/// An own prop hides a base prop with the same name. The struct can't declare its own `base` property, and the own and
/// base value props together can't be more than 64.
///
/// Usage:
///
///     @ViewProps(extending: CardProps.self)
///     struct LinkCardProps {
///       var link = ""
///       var onOpen: () -> Void
///     }
@attached(
  member,
  names:
    named(base), named(PropName), named(PropSet), named(_eventNames), named(Diff), named(init), named(_resetViewProp))
@attached(
  extension, conformances: AnyViewProps, names: named(allProps), named(propSet), named(_decode), named(_bindEvents))
public macro ViewProps<Base: AnyViewProps>(extending: Base.Type) =
  #externalMacro(module: "ExpoModulesMacros", type: "ViewPropsMacro")

/// Member, member attribute and extension macro applied to a view of Expo Modules v2: an `ExpoNativeView` subclass or
/// a SwiftUI view struct. It binds the view to its `@ViewProps` type, which is the generic argument, and conforms it to
/// `AnyNativeUIKitView` or `AnyNativeSwiftUIView`. The module registers the view with `@ExpoModule(views:)`.
///
/// The view's name defaults to the type name; pass `@ExpoView<Props>("CustomName")` to override it.
///
/// Usage:
///
///     @ExpoView<CardProps>
///     final class CardView: ExpoNativeView {
///       let titleLabel = UILabel()
///
///       func didUpdateProps(_ diff: CardProps.Diff) {
///         if diff.changed(.title) {
///           titleLabel.text = props.title
///         }
///       }
///     }
///
/// For a UIKit view that has no `deinit`, the macro adds `isolated deinit {}`, so the view deinitializes on the main
/// actor, as `ExpoNativeView` does. Without it, the module interface of a `public` view is invalid when the package
/// builds with library evolution. A `deinit` that the view declares must be `isolated deinit` too.
///
/// For a SwiftUI view, the macro adds the `props` and `children` constants, the weak `appContext` property and
/// `init(props:children:appContext:)`. Core creates the struct again with the current props and children when either
/// changes:
///
///     @ExpoView<CardProps>
///     struct CardView: View {
///       var body: some View {
///         VStack {
///           Text(props.title)
///           children
///         }
///       }
///     }
///
/// A UIKit view can have `@JS` functions, which JavaScript calls on the ref of the view, for example
/// `ref.current.flip()`. A function returns a promise: the arguments decode on the JavaScript thread, the
/// function runs on the main actor, and the result encodes on the JavaScript thread. So the types of the arguments
/// and the result must be `Sendable`.
///
/// The binding calls a `nonisolated` or `@JavaScriptActor` function from the JavaScript thread instead, as for a
/// function of a module, without the main actor. A synchronous one runs on the JavaScript thread and returns its
/// result. An `async` one returns a promise, and Swift decides where it continues, as for an `async` function of a
/// module. Such a function can use only the state of the view that is safe off the main actor, such as a `nonisolated`
/// stored property. A call to a view that isn't mounted throws, or rejects the promise of an `async` function.
///
///     @ExpoView<CardProps>
///     final class CardView: ExpoNativeView {
///       @JS nonisolated var position = 0.0
///
///       @JS func flip(animated: Bool) {
///         ...
///       }
///
///       @JS nonisolated func currentPosition() -> Double {
///         return position
///       }
///     }
///
/// A UIKit view can also have `@JS` properties, which JavaScript reads and writes synchronously on the JavaScript
/// thread, for example `ref.current.position`, while the view uses them on the main actor:
///
/// - A `nonisolated` stored `var` is shared by the view and JavaScript. The macro keeps its value in a mutex (see
///   `_MutexStored`), so its type must be `Sendable`.
/// - A stored `var` isolated to `@JavaScriptActor` is used only by JavaScript, so it needs no lock.
/// - The macro isolates a computed property or a `let` to `@JavaScriptActor`, unless it's `nonisolated`.
///
/// A stored `var` that is neither `nonisolated` nor `@JavaScriptActor` is an error, with a Fix-It for each.
///
///     @ExpoView<PlayerProps>
///     final class PlayerView: ExpoNativeView {
///       @JS nonisolated var position = 0.0
///
///       func didSeek(to time: Double) {
///         position = time
///       }
///     }
@attached(
  member,
  names: named(Props), named(_jsName), named(props), named(children), named(appContext), named(init),
  named(_hasJSMembers), named(_decorateView), named(_assertTypesConformance), named(deinit))
@attached(memberAttribute)
@attached(extension, conformances: AnyNativeUIKitView, AnyNativeSwiftUIView)
public macro ExpoView<Props: AnyViewProps>(_ name: String? = nil) =
  #externalMacro(module: "ExpoModulesMacros", type: "ExpoViewMacro")

/// Member and extension macro applied to a stateful SwiftUI view struct of Expo Modules v2. In addition to `Props`,
/// `props`, `children`, and `appContext`, it binds a ``ViewState`` subclass through a synthesized `StateType`
/// typealias, `@ObservedObject public var state: StateType`, and `init(props:state:children:appContext:)`.
///
/// Usage:
///
///     @ViewState
///     final class TextFieldState: ViewState<TextFieldProps> {
///       @Published var isFocused = false
///
///       @JS func focus() {
///         isFocused = true
///       }
///     }
///
///     @ExpoView<TextFieldProps, TextFieldState>
///     struct TextFieldView: View {
///       var body: some View { ... }
///     }
@attached(
  member,
  names: named(Props), named(StateType), named(_jsName), named(props), named(state), named(children),
  named(appContext), named(init))
@attached(extension, conformances: AnyNativeSwiftUIView)
public macro ExpoView<Props: AnyViewProps, State: ViewState<Props>>(_ name: String? = nil) =
  #externalMacro(module: "ExpoModulesMacros", type: "ExpoViewMacro")

/// Member and member attribute macro applied to a ``ViewState`` subclass that exposes `@JS` functions or synchronous
/// properties on the SwiftUI view's ref. It overrides `ViewState._hasJSMembers` and
/// `ViewState._decorateView(prototype:in:)` using the same `NativeViewReference` and `@_MutexStored` rules as
/// `@ExpoView` on a UIKit view.
///
/// Usage:
///
///     @ViewState
///     final class PlayerState: ViewState<PlayerProps> {
///       @JS nonisolated var position = 0.0
///
///       @JS func play() {
///         ...
///       }
///     }
@attached(
  member,
  names: named(_hasJSMembers), named(_decorateView), named(_assertTypesConformance))
@attached(memberAttribute)
public macro ViewState() =
  #externalMacro(module: "ExpoModulesMacros", type: "ViewStateMacro")

/// Peer and accessor macro that `@ExpoView` and `@ViewState` add to a `nonisolated` stored `@JS` property. Don't write
/// it. It keeps the value in a private `_Mutex`, named after the property with a `_` prefix, and makes the property
/// computed, with an `init` accessor, a getter and a setter that take the lock. So the view and JavaScript can use the
/// property on different threads. Each read and each write takes the lock once, so `position += 1` isn't atomic.
@attached(peer, names: prefixed(_))
@attached(accessor, names: named(init), named(get), named(set))
public macro _MutexStored() = #externalMacro(module: "ExpoModulesMacros", type: "MutexStoredMacro")

/// The mutex in which `@_MutexStored` keeps the value of a property. The generated code names this typealias, not
/// `Mutex`: the `Mutex` of this module is deprecated from iOS 18, and the name `Mutex` is ambiguous in a file that also
/// imports the Synchronization framework.
public typealias _Mutex<Value: Sendable> = Mutex<Value>
