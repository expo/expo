# Experimental C++ and Rust modules

Both paths expose a synchronous object through `requireNativeModule`. Register each factory on the JS thread after Expo installs the runtime. Existing platform modules win name conflicts. A second registration for the same C++ or Rust name returns false. Each runtime creates its own object on first access.

## C++

Include `expo-modules-core/common/cpp/include` in the native target's header search path. This path needs only JSI and C++20.

```cpp
#include <ExpoModulesCore/CppModule.h>
#include <ExpoModulesCore/SyncFunction.h>
#include <numeric>

namespace jsi = facebook::jsi;

double add(double a, double b) { return a + b; }

double sum(expo::BorrowedBytes bytes) {
  if (!bytes.size) return 0;
  return std::accumulate(bytes.data, bytes.data + bytes.size, uint64_t{0});
}

jsi::Object makeMath(jsi::Runtime &rt) {
  jsi::Object module(rt);
  expo::defineSyncFunction(rt, module, "add", add);
  expo::defineSyncFunction(rt, module, "sum", sum);
  return module;
}

void installMath(jsi::Runtime &rt) {
  expo::registerCppModule(rt, "CppMath", makeMath);
}
```

## Rust

Use a Cargo `staticlib` with a path dependency on this directory. See the [manifest](example/Cargo.toml) and [tested example](example/src/lib.rs). In a local app, adjust the dependency path to point to `node_modules/expo-modules-core/rust`. Use a unique identifier for the exported table in each crate.

```rust
use expo_modules::expo_module;

expo_module! {
    math {
        fn add(a: f64, b: f64) -> f64 { a + b }

        fn sum(bytes: &[u8]) -> f64 {
            bytes.iter().map(|&v| v as u64).sum::<u64>() as f64
        }
    }
}
```

The macro exports one table under the C symbol `expo_rust_math`. A shared JSI adapter reads the table and binds the functions. Declare that symbol once in your native installer.

```cpp
#include <ExpoModulesCore/RustModule.h>

extern "C" expo::rust::Module expo_rust_math();

void installRust(facebook::jsi::Runtime &rt) {
  expo::registerRustModule<expo_rust_math>(rt, "RustMath");
}
```

Invoke the installers from a synchronous Expo Modules method on each platform. Installation is explicit. There is no automatic discovery of crates or factories.

```ts
import { requireNativeModule } from 'expo';

type MathModule = {
  add(a: number, b: number): number;
  sum(bytes: ArrayBuffer): number;
};

const cpp = requireNativeModule<MathModule>('CppMath');
const rust = requireNativeModule<MathModule>('RustMath');
cpp.add(2, 3);
rust.sum(new Uint8Array([1, 2, 3]).buffer);
```

### Native builds

Install Rust with 2024 edition support and the targets for your app. For arm64 Android, iOS and the Apple silicon simulator use `rustup target add aarch64-linux-android aarch64-apple-ios aarch64-apple-ios-sim`. Commit the app crate's Cargo.lock. The helpers invoke Cargo with `--locked` for the selected architecture and reuse the build cache. They are opt-in.

For a local module in `modules/lab` with its podspec at the module root, a crate in `rust` and CMakeLists.txt in `android`:

```ruby
require_relative '../../node_modules/expo-modules-core/rust/ExpoRust'

# Inside Pod::Spec.new, after configuring the target
expo_link_rust(s, crate_dir: 'rust', library: 'expo_math')
```

```cmake
# After add_library(lab SHARED ...)
include(../../../node_modules/expo-modules-core/rust/ExpoRust.cmake)
expo_link_rust(lab ../rust expo_math)
```

Use the Cargo library name with underscores. The helpers target one static Rust library per native module. For multiple Rust dependencies, link them through one facade crate. Native dependencies that need extra toolchains or link flags remain the app's responsibility.

### Contract and tests

- The typed helpers accept numbers, booleans and read-only ArrayBuffers, and return numbers. Rust supports up to eight arguments. For other C++ types use a custom JSI factory.
- Use ordinary, non-shared ArrayBuffers. The caller must exclude concurrent mutation and detachment. Never retain pointers, reenter JS while borrowing bytes or send slices to workers. Empty buffers are valid.
- Use the Rust unwinding panic strategy. The adapter translates caught panics to JS errors. A build with `panic = "abort"` terminates the process on panic.
- From this directory run `cargo test --locked` and `cargo test --locked --manifest-path example/Cargo.toml`. The native adapter and the Rust crate share a private ABI. Build both from the same package version.

## Native capability roadmap

Coding agents can write package-specific adapters, TypeScript declarations, build files and tests. Expo can keep its shared API small by focusing on which thread can call JS, how long a buffer stays valid and what happens when a runtime shuts down.

A live camera preview would test these guarantees under sustained load. The current demo measures synchronous calls and buffer reads. Frame processing, rendering and capture still need device testing.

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

### Validate a camera workload

- [ ] Run a frame analyzer on both platforms. Check output, frame drops, p95 latency, copies and memory use against the same workload before the change.
- [ ] Add preview, capture, recording, frame processing and plugins in stages. Verify clean iOS and Android builds at each step.

### Optional tooling

- [ ] Add scaffolding, discovery and automatic registration for C++ and Rust if repeated manual setup causes problems across packages.
- [ ] Generate TypeScript declarations where useful. Check that declarations match native signatures in CI, however they were authored.
