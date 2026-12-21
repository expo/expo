import { execFileSync } from 'child_process';
import { join } from 'path';

const precompiledModulesPath = join(__dirname, '../../scripts/ios/precompiled_modules.rb');

// Loads precompiled_modules.rb with just enough of the CocoaPods surface stubbed out,
// and resolves every pod to a prebuilt xcframework.
const rubyPrelude = `
require 'json'

module Pod
  module UI
    def self.puts(*args); end
    def self.info(*args); end
    def self.warn(*args); end
  end

  class Specification
    def self.from_json(json); JSON.parse(json); end
  end
end

class String
  %w[blue yellow green red cyan magenta].each do |color|
    define_method(color) { self } unless method_defined?(color)
  end
end

require ARGV.fetch(0)
input = JSON.parse(STDIN.read)

class << Expo::PrecompiledModules
  def enabled?; true; end
  def resolve_prebuilt_status(pod_name, *)
    { available: true, resolved: [{}, pod_name, "/tmp/#{pod_name}-debug.tar.gz"] }
  end
  def log_linking_status(*); end
  def framework_search_paths_for_skipped_deps(*); []; end
  def strip_bundled_deps_from_spec(*); end
  def strip_bundled_deps_from_json(*); end
  def add_script_phases(*); end
  def build_script_phases_json(*); []; end
end
`;

const patchSpecScript = `${rubyPrelude}
FakeSpec = Struct.new(:name, :attributes_hash) do
  def to_pretty_json; JSON.generate(attributes_hash.merge('name' => name)); end
end

spec = FakeSpec.new(input['name'], input['attributes'])
patched = Expo::PrecompiledModules.patch_spec_for_prebuilt(spec)
puts JSON.generate(input['print_keys'] ? patched.slice(*input['print_keys']) : patched['preserve_paths'])
`;

const linkSpecScript = `${rubyPrelude}
class FakeSpec
  attr_reader :name, :attributes_hash
  attr_accessor :source, :vendored_frameworks, :preserve_paths, :pod_target_xcconfig, :prepare_command

  def initialize(name, attributes)
    @name = name
    @attributes_hash = attributes
  end
end

spec = FakeSpec.new(input['name'], input['attributes'])
Expo::PrecompiledModules.try_link_with_prebuilt_xcframework(spec)
puts JSON.generate(spec.preserve_paths)
`;

function runRuby(script: string, input: unknown): string[] {
  try {
    const stdout = execFileSync('ruby', ['-e', script, precompiledModulesPath], {
      input: JSON.stringify(input),
      stdio: 'pipe',
    });
    return JSON.parse(stdout.toString());
  } catch (error: unknown) {
    if (error instanceof Error) {
      const { stderr } = error as Error & { stderr?: Buffer };
      error.message = `${error.message}\n${stderr?.toString() ?? ''}`;
    }
    throw error;
  }
}

function rubyAvailable(): boolean {
  try {
    execFileSync('ruby', ['--version'], { stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

const marker = 'artifacts/.last_build_configuration';

(rubyAvailable() ? describe : describe.skip).each([
  ['patch_spec_for_prebuilt', patchSpecScript],
  ['try_link_with_prebuilt_xcframework', linkSpecScript],
])('%s', (_, script) => {
  // CocoaPods keeps the vendored xcframework when it cleans a pod, so the marker that
  // records its configuration must be kept too, or the next build switches to the wrong one.
  it('preserves the build configuration marker', () => {
    expect(runRuby(script, { name: 'ExpoFoo', attributes: {} })).toEqual([marker]);
  });

  it('keeps the preserve_paths the podspec declares', () => {
    expect(
      runRuby(script, { name: 'ExpoFoo', attributes: { preserve_paths: ['scripts/*.sh'] } })
    ).toEqual(['scripts/*.sh', marker]);
  });
});

(rubyAvailable() ? describe : describe.skip)('patch_spec_for_prebuilt spec groups', () => {
  // The prebuilt pod has no source file groupings, so a default subspec left behind names a
  // subspec that no longer exists and `pod install` fails (expo-dev-menu's `Main`).
  it('drops the subspecs, test specs and default subspecs the podspec declares', () => {
    const attributes = {
      subspecs: [{ name: 'Main' }],
      testspecs: [{ name: 'Tests' }],
      default_subspecs: ['Main'],
    };
    const print_keys = ['subspecs', 'testspecs', 'default_subspecs'];
    expect(runRuby(patchSpecScript, { name: 'ExpoFoo', attributes, print_keys })).toEqual({});
  });

  // expo-dev-menu declares ExpoModulesCore, EXManifests and expo-dev-menu-interface only in `Main`.
  it('keeps the dependencies of the subspecs CocoaPods would install', () => {
    const print_keys = ['dependencies'];
    const subspecs = [
      { name: 'Main', dependencies: { ExpoModulesCore: [], 'ExpoFoo/Extra': [] } },
      { name: 'Extra', dependencies: { EXManifests: [] } },
    ];
    const attributes = { dependencies: { 'React-Core': [] }, subspecs };

    expect(
      runRuby(patchSpecScript, {
        name: 'ExpoFoo',
        attributes: { ...attributes, default_subspecs: ['Main'] },
        print_keys,
      })
    ).toEqual({ dependencies: { 'React-Core': [], ExpoModulesCore: [] } });
    expect(runRuby(patchSpecScript, { name: 'ExpoFoo', attributes, print_keys })).toEqual({
      dependencies: { 'React-Core': [], ExpoModulesCore: [], EXManifests: [] },
    });
  });
});
