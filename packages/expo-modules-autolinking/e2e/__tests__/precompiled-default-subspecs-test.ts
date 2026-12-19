import { execFileSync } from 'child_process';
import { join } from 'path';

const precompiledModulesPath = join(__dirname, '../../scripts/ios/precompiled_modules.rb');

// Loads precompiled_modules.rb with just enough of the CocoaPods surface stubbed out,
// resolves every pod to a prebuilt xcframework, and prints the keys of the patched spec.
const patchSpecScript = `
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
  def strip_bundled_deps_from_json(*); end
  def build_script_phases_json(*); []; end
end

FakeSpec = Struct.new(:name, :attributes_hash) do
  def to_pretty_json; JSON.generate(attributes_hash.merge('name' => name)); end
end

spec = FakeSpec.new(input['name'], input['attributes'])
puts JSON.generate(Expo::PrecompiledModules.patch_spec_for_prebuilt(spec).keys)
`;

function patchedSpecKeys(input: unknown): string[] {
  try {
    const stdout = execFileSync('ruby', ['-e', patchSpecScript, precompiledModulesPath], {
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

(rubyAvailable() ? describe : describe.skip)('patch_spec_for_prebuilt', () => {
  // A default subspec names one of the removed subspecs, so CocoaPods can't find it
  // and pod install fails (expo-dev-menu's default subspec is `Main`).
  it('removes the default subspecs with the subspecs', () => {
    const keys = patchedSpecKeys({
      name: 'expo-dev-menu',
      attributes: {
        default_subspecs: ['Main'],
        subspecs: [{ name: 'Main', source_files: 'ios/**/*.swift' }],
      },
    });
    expect(keys).not.toContain('default_subspecs');
  });
});
