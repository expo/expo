# Migrating Nitro modules to Expo Modules 2.0

Start with one stateless function. Keep the TypeScript API stable, compare the two implementations on the same inputs, and move stateful objects only when their entire lifetime can stay on one backend.

This is a migration plan for library maintainers. The [example app][lab] exercises C++, Rust, Swift, Kotlin and Nitro. **VisionCamera still uses Nitro.** The frame pipeline below is a proposed port, and the example does not measure camera performance. If you consume an unmodified Nitro package, keep its native dependency installed until the package ships an alternative.

## 1. Find the boundary

Inventory each package's `*.nitro.ts` files, `nitro.json`, generated base classes, public exports and native build inputs. Follow return types and callback arguments into other packages. A method that returns a frame, database statement or image is tied to the code that consumes and releases that object.

From the library root, start with these searches and check the consuming app's lockfile as well.

```sh
rg --files -g '*.nitro.ts' -g 'nitro.json'
rg 'createHybridObject|getHostComponent|registerHybridObjectConstructor|NitroModules|nitro-core' -g '!**/nitrogen/generated/**'
```

For each export, record its owner, runtime, execution thread, input and output types, copy behavior, cancellation rules and disposal method. Include optional plugins and peer dependencies.

| Nitro surface                                    | First Expo implementation                                              | What to verify                                                                                                                                |
| ------------------------------------------------ | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Stateless C++ or Rust method                     | [Typed bindings in this draft][bindings]                               | Numbers, booleans or borrowed ArrayBuffers in, number out. Rust accepts up to eight arguments.                                                |
| Swift or Kotlin method, property, record or enum | Expo Modules 2.0 declarations                                          | Preserve nullability, defaults, numeric ranges, errors and generated TypeScript types.                                                        |
| HybridObject factory, instance or nested object  | Platform shared objects, or a custom C++ JSI object with native state  | Preserve identity, explicit disposal and invalidation. The draft factories cache one module per runtime. Create instances inside that module. |
| Promise, callback, stream or event               | Platform async functions and events, or a dedicated native executor    | Settle once, unsubscribe on teardown and deliver only to a live runtime on its owning thread.                                                 |
| HybridView and imperative ref                    | Platform view integration with a compatible React wrapper              | Check commands, prop updates, layout, event ordering and ref invalidation on both platforms.                                                  |
| Boxed objects, worklets or GPU resources         | Keep the existing binding until a runtime and ownership adapter exists | Never transfer a JSI object or raw pointer as a JS value between runtimes.                                                                    |

The [platform feature matrix][features] describes Swift and Kotlin. The C++ and Rust helpers in this draft cover a smaller synchronous API. Use a custom JSI factory or keep the existing binding for strings, structured results, owned binary output and other unsupported signatures.

## 2. Port a small module end to end

Suppose a Nitro object exposes `add(a, b)` and `sum(bytes)`. Extract the arithmetic from the generated base class. Keep the old HybridObject calling that code while introducing the new binding.

- **C++** — bind the functions with `defineSyncFunction` and register the factory with `registerCppModule`. The [demo adapter][adapter] uses the same C++ kernels for Nitro, typed Expo calls and direct JSI.
- **Rust** — put the functions in [`expo_module!`][rust]. The macro emits the method table and C ABI wrappers. Link the crate with the opt-in [CMake and CocoaPods helpers][bindings], then register the table with `registerRustModule`. A C++ module alone needs no Cargo install.

Here is how to check both implementations on the main JS runtime in the [demo app][lab] after Nitro has initialized. Its [Swift][swift] and [Kotlin][kotlin] installers are specific to this app. A different package must supply its own installer.

```ts
import { requireNativeModule } from 'expo';

type MathAPI = {
  add(a: number, b: number): number;
  sum(bytes: ArrayBuffer): number;
};

const problem = requireNativeModule<{ install(): string }>('Lab').install();
if (problem) throw new Error(problem);

const cpp = requireNativeModule<MathAPI>('LabCpp');
const rust = requireNativeModule<MathAPI>('RustMath');
const bytes = new Uint8Array([0, 255, 3]).buffer;
for (const api of [cpp, rust]) {
  if (api.add(2, 3) !== 5 || api.sum(bytes) !== 258) {
    throw new Error('Unexpected native result');
  }
}
```

In the library entry point, keep the existing TypeScript interface. Replace a stateless `NitroModules.createHybridObject<MathAPI>('Math')` with a cached `requireNativeModule<MathAPI>('RustMath')` or the C++ equivalent after installation. If the old factory created independent mutable instances, expose an explicit instance factory instead. Never redirect every caller to a shared singleton.

Choose a backend once when opening a resource. Use distinct names during coexistence because platform registrations take precedence. Roll back by closing the resource and reopening it on the old backend. Never retry a write, recording or network request on another backend after it may have started.

## 3. Port VisionCamera 5 in dependency order

In [VisionCamera 5.2.5][factory], importing the entry point creates a Nitro `CameraFactory`. Its [native registrations][registrations] also include two views, a thread factory and a frame converter. Replacing that first lookup alone would leave the other objects dependent on Nitro.

1. **Separate the camera engine from the bindings.** Keep the platform capture implementations. Put a backend selector behind the existing hooks and imperative exports. Load the selected factory lazily so the Expo path can start without evaluating the Nitro entry point. Port permission queries and device snapshots first.
2. **Move a complete preview session.** Keep devices, inputs, outputs, sessions and controllers on the same backend. Serialize configuration, start and stop on the platform's camera queue. Preserve the controllers returned by `configure`, listener removal, interruption recovery and the preview ref. Detach the surface before releasing the session. Use one active camera session per test.
3. **Add capture and recording.** Port photo and video outputs with their owning photo and recorder objects. Test stop versus cancel, interruptions during finalization and cleanup after failed writes. Add depth, metadata and synchronized outputs only after you can preserve timestamps and ownership.
4. **Move frame processing separately.** [`useFrameOutput`][hook] creates a runtime for the output thread. The [worklets provider][provider] installs the callback there. A factory registered on the React Native JS thread is unavailable there by default. Keep the Nitro frame path until the host can initialize each runtime, install bindings on its thread and remove callbacks before runtime destruction. A native-only analyzer can instead run directly in the capture pipeline and send small results to JS.
5. **Migrate the plugin graph.** Port the barcode scanner, location provider, resizer, Skia renderer and worklets adapter against the same frame and output interfaces. Test third-party plugins that accept Nitro objects. Keep a compatibility release while those consumers still exist.

### Preserve frame ownership

For a synchronous processor, release the frame in `finally`, even when validation fails. Configure the output for YUV and verify the negotiated format before using this example. It assumes a CPU-readable, planar format with one byte per luma pixel. `analyzeLuma` is an illustrative worklet-local binding that a future host must install.

```ts
import type { Frame } from 'react-native-vision-camera';

declare function analyzeLuma(
  bytes: ArrayBuffer,
  width: number,
  height: number,
  stride: number
): number;

function onFrame(frame: Frame) {
  'worklet';
  try {
    if (!frame.isValid || !frame.hasPixelBuffer || !frame.isPlanar) return;
    const y = frame.getPlanes()[0];
    if (!y?.isValid) return;
    analyzeLuma(y.getPixelBuffer(), y.width, y.height, y.bytesPerRow);
  } finally {
    frame.dispose();
  }
}
```

- Validate dimensions and row stride in native code before indexing. Check the last addressed byte with overflow-safe arithmetic. Skip row padding. Use the correct pixel layout for packed RGB and preserve orientation, mirroring and timestamps.
- Borrow bytes only until the synchronous call returns. For async work, copy the required region or transfer a retained native resource with explicit release. Bound the queue. When the [async runner][runner] rejects work, the caller still owns the frame. On successful transfer, the worker releases it on success, error or cancellation.
- GPU-only frames need a native texture path. Follow the [Skia renderer][renderer] and [frame contract][frame] for native buffer acquisition and release. Keep resources alive until GPU use finishes. Releasing a native buffer and disposing a frame are separate obligations.

## 4. Apply the same process to other packages

| Package family                                           | Smallest useful migration                                      | Keep together                                                                     |
| -------------------------------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| MMKV, Nitro SQLite, sensitive storage                    | Read existing fixtures, then write and reopen                  | Storage identity, encryption settings, transactions, statements and subscriptions |
| Nitro Fetch, Nitro Speech and Nitro Sound                | One request or playback session with cancellation              | Streaming, backpressure, callbacks, audio focus and teardown                      |
| Nitro Image, Nitro Web Image, Compressor and Fast TFLite | One decode, transform or inference with known output           | Cache ownership, image handles, model buffers and any GPU work                    |
| Rive and other native rendering views                    | Mount, update one property and unmount repeatedly              | View refs, renderer thread, native resources and event delivery                   |
| Binary codecs and Quick Crypto                           | Compare fixed test vectors, including empty and sliced buffers | Exact byte ranges, owned results, errors and native library behavior              |

## 5. Decide when to remove Nitro

- Run the same conformance tests on both backends. Include invalid arguments, duplicate registration, repeated disposal, reload during pending work and calls after close. Confirm no resources survive teardown.
- Compare release builds on the same physical phones. Hold resolution, frame rate, format, lighting and processing constant. Record frame drops, callback p50/p95, capture latency, memory growth, copies and thermal state. Test camera switching, backgrounding and permission loss. The [microbenchmarks][lab] measure calls and byte sums only.
- Search the resolved dependency graph for `react-native-nitro-modules`, `nitro-core` and `nitrogen`. Remove the migrated package's generated specs, autolinking, pod and CMake entries only after its last consumer has moved. Regenerate native projects in a clean example app and build both platforms without Nitro. Keep the dependency in apps where unrelated packages still need it.

## Native capability roadmap

**Use Nitro as a performance reference. API parity is optional.** Coding agents can write package-specific adapters, TypeScript declarations, build files and tests. That makes it practical to keep Expo's shared API small. The runtime still needs to enforce which thread can call JS, how long a buffer stays valid and what happens when a runtime shuts down.

The test for this proposal is whether a library as demanding as VisionCamera can run on iOS and Android without Nitro while preserving behavior and competitive frame times. That requires a real camera port and device measurements. The synchronous benchmarks in this draft cover only the first step.

### Runtime and ownership

- [ ] Support strings, records, arrays, optional values and owned binary results.
- [ ] Add native instances with stable identity, explicit disposal and predictable errors after disposal.
- [ ] Add async functions and promises with cancellation and exactly-once settlement.
- [ ] Support callbacks and events with listener removal and delivery on the owning runtime.
- [ ] Verify that reloads, failed calls and teardown release buffers, listeners and pending work.

### Camera and rendering

- [ ] Install bindings in worklet runtimes and define safe transfer rules for native resources.
- [ ] Support Fabric views, imperative refs, prop updates and view events.
- [ ] Support GPU-backed buffers with explicit ownership and release after GPU completion.

### Validate real migrations

- [ ] Port a frame analyzer first. Compare output, frame drops, p95 latency, copies and memory use against Nitro on both platforms.
- [ ] Port VisionCamera preview, capture, recording, frame processing and plugins in stages. Verify clean iOS and Android builds without Nitro.

### Optional tooling

- [ ] Add scaffolding, discovery and automatic registration for C++ and Rust if repeated manual setup causes problems across packages.
- [ ] Generate TypeScript declarations where useful. Check that declarations match native signatures in CI, however they were authored.

[bindings]: ../rust/README.md
[rust]: ../rust/example/src/lib.rs
[features]: https://docs.expo.dev/modules/v2/feature-support/
[lab]: https://github.com/Jonatthu/expo/tree/codex/cpp-module-lab
[adapter]: https://github.com/Jonatthu/expo/blob/codex/cpp-module-lab/modules/lab/cpp/Lab.cpp
[swift]: https://github.com/Jonatthu/expo/blob/codex/cpp-module-lab/modules/lab/ios/LabModule.swift
[kotlin]: https://github.com/Jonatthu/expo/blob/codex/cpp-module-lab/modules/lab/android/src/main/java/dev/expolab/LabModule.kt
[factory]: https://github.com/margelo/react-native-vision-camera/blob/v5.2.5/packages/react-native-vision-camera/src/VisionCamera.ts
[registrations]: https://github.com/margelo/react-native-vision-camera/blob/v5.2.5/packages/react-native-vision-camera/nitro.json
[hook]: https://github.com/margelo/react-native-vision-camera/blob/v5.2.5/packages/react-native-vision-camera/src/hooks/useFrameOutput.ts
[provider]: https://github.com/margelo/react-native-vision-camera/blob/v5.2.5/packages/react-native-vision-camera-worklets/src/createRuntimeThreadProvider.ts
[runner]: https://github.com/margelo/react-native-vision-camera/blob/v5.2.5/packages/react-native-vision-camera-worklets/src/createAsyncRunner.ts
[renderer]: https://github.com/margelo/react-native-vision-camera/blob/v5.2.5/packages/react-native-vision-camera-skia/src/render.ts
[frame]: https://github.com/margelo/react-native-vision-camera/blob/v5.2.5/packages/react-native-vision-camera/src/specs/instances/Frame.nitro.ts
