require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

reactNativeVersion = begin `node --print "require('react-native/package.json').version"`.strip rescue '0.0.0' end
expoSdkVersion = begin `node --print "require('expo/package.json').version"`.strip rescue '0.0.0' end
easBuildId = ENV.has_key?('EAS_BUILD_ID') ? ENV['EAS_BUILD_ID'] : nil

Pod::Spec.new do |s|
  s.name           = 'ExpoObserve'
  s.version        = package['version']
  s.summary        = package['description']
  s.description    = package['description']
  s.license        = package['license']
  s.author         = package['author']
  s.homepage       = package['homepage']
  s.platforms      = {
    :ios => '16.4',
    :tvos => '16.4'
  }
  s.swift_version  = '6.0'
  s.source         = { git: 'https://github.com/expo/expo.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.dependency 'React-Core'
  s.dependency 'EXUpdatesInterface'
  s.dependency 'EASClient'
  s.dependency 'ExpoObserveInterface'

  s.libraries = 'sqlite3', 'z'

  s.resource_bundles = {'ExpoObserve_privacy' => ['ExpoObserve/PrivacyInfo.xcprivacy']}

  # C-family only: keeping them out of GCC_PREPROCESSOR_DEFINITIONS keeps them away from the Swift Clang importer.
  # Set before `install_modules_dependencies`, which appends its flags to these.
  s.compiler_flags = [
    "-DEXPO_OBSERVE_VERSION=#{package['version']}",
    "-DREACT_NATIVE_VERSION=#{reactNativeVersion}",
    "-DEXPO_SDK_VERSION=#{expoSdkVersion}",
    easBuildId ? "-DEXPO_EAS_BUILD_ID=\"#{easBuildId}\"" : nil
  ].compact.join(' ')

  install_modules_dependencies(s)

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule',
  }

  s.source_files = '**/*.{h,m,mm,swift}'
  s.exclude_files = 'ExpoObserveTests'

  s.test_spec 'Tests' do |test_spec|
    test_spec.source_files = 'ExpoObserveTests'
    test_spec.exclude_files = 'ExpoObserveTests/ColdStart'
    test_spec.pod_target_xcconfig = {
      'OTHER_LDFLAGS' => '-lc++'
    }
  end

  # Run in a fresh test process so other tests cannot initialize the consent gate.
  s.test_spec 'ColdStartTests' do |test_spec|
    test_spec.source_files = 'ExpoObserveTests/ColdStart'
    test_spec.pod_target_xcconfig = {
      'OTHER_LDFLAGS' => '-lc++'
    }
  end
end
