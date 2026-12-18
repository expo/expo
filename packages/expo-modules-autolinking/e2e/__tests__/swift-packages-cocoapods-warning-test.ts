import { execFileSync } from 'child_process';
import { join } from 'path';

const swiftPackagesWarningPath = join(__dirname, '../../scripts/ios/swift_packages_warning.rb');

const warnScript = `
require 'json'

module Pod
  module UI
    @warnings = []
    class << self
      attr_reader :warnings
    end
    def self.warn(message, *args); @warnings << message.to_s; end
  end
end

class String
  %w[blue yellow green red cyan magenta].each do |color|
    define_method(color) { self } unless method_defined?(color)
  end
end

require ARGV.fetch(0)
Expo::SwiftPackagesWarning.warn_if_ignored(JSON.parse(STDIN.read))
puts JSON.generate(Pod::UI.warnings)
`;

function warningsFor(podfileProperties: Record<string, string>): string[] {
  try {
    const stdout = execFileSync('ruby', ['-e', warnScript, swiftPackagesWarningPath], {
      input: JSON.stringify(podfileProperties),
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

(rubyAvailable() ? describe : describe.skip)('ios.swiftPackages warning under CocoaPods', () => {
  it('warns once and names every product when Swift packages are configured', () => {
    const warnings = warningsFor({
      'apple.swiftPackages': JSON.stringify([
        {
          url: 'https://github.com/apple/swift-collections',
          version: '1.1.0',
          products: ['Collections'],
        },
        {
          url: 'https://github.com/apple/swift-algorithms',
          version: '1.2.0',
          products: ['Algorithms', 'Numerics'],
        },
      ]),
    });

    expect(warnings).toHaveLength(1);
    const [warning] = warnings;
    expect(warning).toContain('ios.swiftPackages');
    expect(warning).toContain('ios.extraPods');
    for (const product of ['Collections', 'Algorithms', 'Numerics']) {
      expect(warning).toContain(product);
    }
  });

  it('does not warn when apple.swiftPackages is missing', () => {
    expect(warningsFor({})).toEqual([]);
  });

  it('does not warn when apple.swiftPackages is an empty array', () => {
    expect(warningsFor({ 'apple.swiftPackages': '[]' })).toEqual([]);
  });

  it('does not warn or raise when apple.swiftPackages is not valid JSON', () => {
    expect(warningsFor({ 'apple.swiftPackages': '[{' })).toEqual([]);
  });
});
