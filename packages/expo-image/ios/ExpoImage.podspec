require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))
podfile_properties = JSON.parse(File.read("#{Pod::Config.instance.installation_root}/Podfile.properties.json")) rescue {}
property_override = podfile_properties['expo-image.enable-libdav1d']
env_override = ENV['EXPO_IMAGE_ENABLE_LIBDAV1D']
enable_libdav1d =
  if property_override.nil?
    env_override == '1' || env_override == 'true'
  else
    property_override == 'true'
  end

Pod::Spec.new do |s|
  s.name           = 'ExpoImage'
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
  s.dependency 'SDWebImage', '~> 5.21.0'
  s.dependency 'SDWebImageSVGCoder', '~> 1.7.0'
  s.dependency 'SDWebImageWebPCoder', '~> 0.14.6'
  s.dependency 'libwebp', '>= 1.3.2'
  if enable_libdav1d
    if defined?(Expo::PrecompiledModules) && Expo::PrecompiledModules.has_prebuilt_xcframework?('ExpoImage')
      unless $expo_image_prebuilt_libdav1d_warned
        $expo_image_prebuilt_libdav1d_warned = true
        Pod::UI.warn(
          '[ExpoImage] enableLibdav1d has no effect when ExpoImage is linked as a prebuilt module. ' \
          'Add "expo-image" to expo.autolinking.ios.buildFromSource in package.json to build ExpoImage from source with libdav1d.'
        )
      end
    else
      s.dependency 'SDWebImageAVIFCoder', '~> 0.11.0'
      s.dependency 'libavif/libdav1d'
    end
  end

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "ExpoImage/**/*.{h,m,swift}"

  s.test_spec 'Tests' do |test_spec|
    test_spec.dependency 'ExpoModulesTestCore'

    test_spec.source_files = 'ExpoImageTests/**/*.{m,swift}'
  end
end
