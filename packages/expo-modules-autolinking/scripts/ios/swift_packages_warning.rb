require 'json'

module Expo
  # `ios.swiftPackages` from expo-build-properties is only read by Swift Package Manager builds.
  module SwiftPackagesWarning
    PROPERTY_KEY = 'apple.swiftPackages'

    def self.warn_if_ignored(podfile_properties)
      packages = JSON.parse(podfile_properties[PROPERTY_KEY]) rescue nil
      return unless packages.is_a?(Array) && !packages.empty?

      products = packages.grep(Hash).flat_map { |package| Array(package['products']) }.grep(String).uniq
      Pod::UI.warn "[Expo] ".blue << "The Swift packages in `ios.swiftPackages` (#{products.join(', ')}) were not linked, " \
        "because this app builds with CocoaPods (`ios.useCocoaPods` is `true`) and CocoaPods does not read `ios.swiftPackages`. " \
        "Add the CocoaPods pods that provide the same code to `ios.extraPods`, " \
        "or build the app with Swift Package Manager by removing `ios.useCocoaPods` from the app config.".yellow
    end
  end
end
