#!/usr/bin/env bash

CURRENT_ENV=${NODE_ENV:-"development"}
ANDROID_SDK_ROOT=${ANDROID_SDK_ROOT:-$ANDROID_HOME}

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"

has_device=false
test_mode=

for arg in "$@"; do
    case "$arg" in
        --device|-d) has_device=true ;;
        --build|--test)
            if [[ "$CURRENT_ENV" == "test" && -n "$test_mode" ]]; then
                echo "Choose either --build or --test, or omit both to build if needed and run tests." >&2
                exit 2
            fi
            test_mode="$arg"
            ;;
    esac
done

echo " ☛  Bootstrapping Expo in ${CURRENT_ENV} mode"

"$DIR/setup-android-project.sh" || exit $?

if [[ "$CURRENT_ENV" == "test" ]]; then
    if [[ "$test_mode" == "--build" ]]; then
        exec "$DIR/start-android-e2e-test.ts" --build
    fi
    if [[ -z "$test_mode" && ! -f "android/app/build/outputs/apk/release/app-release.apk" ]]; then
        "$DIR/start-android-e2e-test.ts" --build || exit $?
    fi
fi

if ! $has_device; then
    if ! "$ANDROID_SDK_ROOT/emulator/emulator" -list-avds | grep -qx bare-expo; then
        echo " ⚠️  No emulator for bare Expo found, creating one..."
        "$DIR/create-emulator.sh" 36
    fi

    if "$ANDROID_SDK_ROOT/platform-tools/adb" devices -l | grep -q emulator; then
        echo " ✅ Emulator is already running"
    else
        echo " ⚠️  Starting emulator..."
        echo "no" | "$ANDROID_SDK_ROOT/emulator/emulator" "-avd" "bare-expo" "-no-audio" "-no-boot-anim" "-port" "5554" "-no-snapshot" "-partition-size" "1024" &

        "$DIR/wait-for-emulator.sh"
        sleep 30

        "$ANDROID_SDK_ROOT/platform-tools/adb" wait-for-device
        "$ANDROID_SDK_ROOT/platform-tools/adb" shell settings put global window_animation_scale 0
        "$ANDROID_SDK_ROOT/platform-tools/adb" shell settings put global transition_animation_scale 0
        "$ANDROID_SDK_ROOT/platform-tools/adb" shell settings put global animator_duration_scale 0
        "$ANDROID_SDK_ROOT/platform-tools/adb" shell am broadcast -a android.intent.action.BOOT_COMPLETED &

        sleep 5
        echo " ✅ Emulator is running"
    fi
fi

if [ "${CURRENT_ENV}" = "test" ]; then
    echo " ☛  Starting E2E tests"
    exec "$DIR/start-android-e2e-test.ts" --test
else
    echo " ☛  Running the Android project..."
    npx expo run:android --port 8081 "$@"
fi
