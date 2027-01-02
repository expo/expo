# Attach an opt-in Cargo build to a local CocoaPods module. The crate path is
# relative to the podspec. Only the selected platform and architectures build.
def expo_link_rust(spec, crate_dir:, library:)
  raise 'Use a Cargo library identifier' unless library.match?(/\A[a-zA-Z_][a-zA-Z_0-9]*\z/)
  archive = "$(PODS_CONFIGURATION_BUILD_DIR)/lib#{library}.a"
  flags = %($(inherited) "#{archive}")
  spec.preserve_paths = [File.join(crate_dir, '**/*')]
  spec.pod_target_xcconfig = (spec.attributes_hash['pod_target_xcconfig'] || {}).merge(
    'EXPO_RUST_MANIFEST' => "$(PODS_TARGET_SRCROOT)/#{crate_dir}/Cargo.toml",
    'EXPO_RUST_LIBRARY' => library,
    'OTHER_LDFLAGS' => flags
  )
  spec.user_target_xcconfig = { 'OTHER_LDFLAGS' => flags }
  spec.script_phase = {
    :name => "Build Rust #{library}",
    :execution_position => :before_compile,
    :always_out_of_date => '1',
    :script => <<~'BASH'
      set -eu
      export PATH="$HOME/.cargo/bin:$PATH"
      profile=release
      folder=release
      if [ "$CONFIGURATION" = Debug ]; then
        profile=dev
        folder=debug
      fi
      set --
      for arch in $ARCHS; do
        case "$PLATFORM_NAME-$arch" in
          iphoneos-arm64) target=aarch64-apple-ios ;;
          iphonesimulator-arm64) target=aarch64-apple-ios-sim ;;
          iphonesimulator-x86_64) target=x86_64-apple-ios ;;
          *) echo "error: Unsupported Rust target $PLATFORM_NAME-$arch"; exit 1 ;;
        esac
        cargo build --locked --lib --manifest-path "$EXPO_RUST_MANIFEST" \
          --profile "$profile" --target "$target" --target-dir "$TARGET_TEMP_DIR/cargo"
        set -- "$@" "$TARGET_TEMP_DIR/cargo/$target/$folder/lib$EXPO_RUST_LIBRARY.a"
      done
      xcrun lipo -create "$@" -output "$PODS_CONFIGURATION_BUILD_DIR/lib$EXPO_RUST_LIBRARY.a"
    BASH
  }
end
