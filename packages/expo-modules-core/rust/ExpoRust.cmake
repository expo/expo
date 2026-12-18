# Opt in from an Android module after add_library. Cargo tracks sources, build
# scripts and path dependencies, so invoke it even on incremental Ninja builds.
function(expo_link_rust target crate_dir library)
  find_program(EXPO_CARGO cargo HINTS "$ENV{HOME}/.cargo/bin" REQUIRED)
  set(triple_arm64-v8a aarch64-linux-android)
  set(triple_armeabi-v7a armv7-linux-androideabi)
  set(triple_x86 i686-linux-android)
  set(triple_x86_64 x86_64-linux-android)
  set(triple "${triple_${ANDROID_ABI}}")
  if(NOT triple)
    message(FATAL_ERROR "Unsupported Rust Android ABI: ${ANDROID_ABI}")
  endif()
  get_filename_component(root "${crate_dir}" ABSOLUTE BASE_DIR "${CMAKE_CURRENT_SOURCE_DIR}")
  set(output "${CMAKE_CURRENT_BINARY_DIR}/cargo/${target}")
  if(CMAKE_BUILD_TYPE STREQUAL "Debug")
    set(profile dev)
    set(folder debug)
  else()
    set(profile release)
    set(folder release)
  endif()
  set(archive "${output}/${triple}/${folder}/lib${library}.a")
  add_custom_target(${target}_${library}_cargo
    COMMAND "${EXPO_CARGO}" build --locked --lib --profile "${profile}"
      --target "${triple}" --target-dir "${output}"
    BYPRODUCTS "${archive}"
    WORKING_DIRECTORY "${root}"
    VERBATIM
  )
  add_dependencies(${target} ${target}_${library}_cargo)
  target_link_libraries(${target} PRIVATE "${archive}" log dl m)
endfunction()
