# Evaluates EXUpdates.podspec against a minimal CocoaPods stand-in and reports its build settings.
#
# Usage: ruby evaluate-podspec.rb <podspec> <installation root> <unset|true|false>

require 'json'
require 'fileutils'
require 'pathname'

podspec_path, INSTALLATION_ROOT, create_updates_resources = ARGV

# vendor_bsdiff_src! copies bspatch.c into the package's ios folder; keep the evaluation read-only.
FileUtils.singleton_class.prepend(Module.new do
  def rm_rf(*); end
  def mkdir_p(*); end
  def cp(*); end
end)

class SpecRecorder
  attr_reader :attributes

  def initialize
    @attributes = {}
  end

  def method_missing(name, *args, &block)
    @attributes[name] = args
    block&.call(SpecRecorder.new)
  end

  def respond_to_missing?(*)
    true
  end
end

module Pod
  VERSION = '1.16.2'

  class Config
    Instance = Struct.new(:installation_root)

    def self.instance
      @instance ||= Instance.new(Pathname.new(INSTALLATION_ROOT))
    end
  end

  class Spec < SpecRecorder
    class << self
      attr_accessor :last
    end

    def initialize
      super
      Spec.last = self
      yield self
    end
  end
end

def install_modules_dependencies(_spec); end

# Skips the `node --print` lookup of expo-dev-client.
ENV['EX_UPDATES_NATIVE_DEBUG'] = '1'

case create_updates_resources
when 'true' then $expo_updates_create_updates_resources = true
when 'false' then $expo_updates_create_updates_resources = false
end

Dir.chdir(INSTALLATION_ROOT) { load podspec_path }

script_phase = Pod::Spec.last.attributes[:script_phase=]&.first
xcconfig = Pod::Spec.last.attributes[:pod_target_xcconfig=].first
puts JSON.generate({
  scriptPhase: script_phase && script_phase[:name],
  definitions: xcconfig['GCC_PREPROCESSOR_DEFINITIONS'] || ''
})
