import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import { join } from 'path';

jest.unmock('fs');

const precompiledModulesPath = join(__dirname, '../../scripts/ios/precompiled_modules.rb');

// Runs a pod install's precompiled-modules steps for one app against a fake monorepo.
const installScript = `
require 'json'

module Pod
  module UI
    def self.puts(*args); end
    def self.info(*args); end
    def self.warn(*args); end
  end

  class Config
    def self.instance; @instance ||= new; end
    def installation_root; Dir.pwd; end
  end
end

class String
  %w[blue yellow green red cyan magenta].each do |color|
    define_method(color) { self } unless method_defined?(color)
  end
end

ENV['EXPO_USE_PRECOMPILED_MODULES'] = '1'
%w[RCT_USE_PREBUILT_RNCORE EXPO_PRECOMPILED_FLAVOR EXPO_PRECOMPILED_MODULES_PATH].each { |name| ENV.delete(name) }

require ARGV.fetch(0)
input = JSON.parse(STDIN.read)

modules = Expo::PrecompiledModules
# No third-party packages are installed in the fake app.
modules.define_singleton_method(:react_native_config) { { 'dependencies' => {} } }

Target = Struct.new(:name)
Sandbox = Struct.new(:root)
Installer = Struct.new(:pod_targets, :sandbox)

Dir.chdir(input['iosDir']) do
  info = modules.send(:pod_lookup_map).fetch('ExpoImage')
  result = {
    'frameworks' => info[:spm_dependency_frameworks],
    'variants' => (info[:spm_dependency_variants] || {}).transform_values { |v| v['name'] },
    'vendoredPaths' => modules.send(:build_vendored_paths, 'ExpoImage', info, 'ExpoImage'),
    'libavifSourceBase' => modules.send(:shared_spm_dep_source_base, 'libavif', info),
    'switchArgs' => modules.send(:shared_dep_switch_args, 'ExpoImage', info),
  }
  begin
    modules.ensure_shared_spm_deps(Installer.new([Target.new('ExpoImage')], Sandbox.new(input['podsDir'])))
    owner_dir = File.join(input['podsDir'], 'ExpoImage')
    result['staged'] = Dir.children(owner_dir).sort.map { |name| [name, File.readlink(File.join(owner_dir, name))] }.to_h
  rescue => error
    result['error'] = error.message
  end
  puts JSON.generate(result)
end
`;

const expoImageLikeConfig = {
  products: [
    {
      name: 'ExpoImage',
      podName: 'ExpoImage',
      spmPackages: [
        { productName: 'SDWebImage', version: { exact: '5.21.6' } },
        {
          productName: 'libavif',
          version: { exact: '1.0.0' },
          variants: [
            {
              name: 'core',
              when: { podfileProperty: 'expo-image.disable-libdav1d', equals: 'true' },
            },
          ],
        },
        {
          productName: 'libdav1d',
          version: { exact: '1.2.0' },
          autolinkWhen: { podfileProperty: 'expo-image.disable-libdav1d', disabledValue: 'true' },
        },
      ],
    },
  ],
};

type InstallResult = {
  frameworks: string[];
  variants: Record<string, string> | null;
  vendoredPaths: string[];
  libavifSourceBase: string | null;
  switchArgs: string[];
  staged?: Record<string, string>;
  error?: string;
};

function writeJson(file: string, value: unknown) {
  fs.mkdirSync(join(file, '..'), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value));
}

/** Installs a fake app whose expo-image ships the given `prebuilds/spm-deps` directories. */
function install({
  podfileProperties,
  spmDepDirs,
}: {
  podfileProperties: Record<string, string>;
  spmDepDirs: Record<string, string>;
}): InstallResult & { spmDepsDir: string } {
  const repoRoot = fs.mkdtempSync(join(fs.realpathSync(os.tmpdir()), 'spm-package-gate-'));
  const packageDir = join(repoRoot, 'packages/expo-image');
  const spmDepsDir = join(packageDir, 'prebuilds/spm-deps');
  const iosDir = join(repoRoot, 'apps/app/ios');
  const podsDir = join(iosDir, 'Pods');

  writeJson(join(repoRoot, 'packages/expo-modules-core/spm.config.json'), { products: [] });
  writeJson(join(packageDir, 'package.json'), { name: 'expo-image' });
  writeJson(join(packageDir, 'spm.config.json'), expoImageLikeConfig);
  fs.mkdirSync(join(packageDir, 'prebuilds/output/debug/xcframeworks'), { recursive: true });
  fs.writeFileSync(join(packageDir, 'prebuilds/output/debug/xcframeworks/ExpoImage.tar.gz'), '');
  for (const [dir, product] of Object.entries(spmDepDirs)) {
    fs.mkdirSync(join(spmDepsDir, dir, 'debug', `${product}.xcframework`), { recursive: true });
  }
  writeJson(join(iosDir, 'Podfile.properties.json'), podfileProperties);
  fs.mkdirSync(join(podsDir, 'ExpoImage'), { recursive: true });

  try {
    const stdout = execFileSync('ruby', ['-e', installScript, precompiledModulesPath], {
      input: JSON.stringify({ iosDir, podsDir }),
      stdio: 'pipe',
    });
    return { ...JSON.parse(stdout.toString()), spmDepsDir };
  } catch (error: unknown) {
    if (error instanceof Error) {
      const { stderr } = error as Error & { stderr?: Buffer };
      error.message = `${error.message}\n${stderr?.toString() ?? ''}`;
    }
    throw error;
  } finally {
    fs.rmSync(repoRoot, { recursive: true, force: true });
  }
}

const allDepDirs = {
  SDWebImage: 'SDWebImage',
  libavif: 'libavif',
  'libavif-core': 'libavif',
  libdav1d: 'libdav1d',
};

function rubyAvailable(): boolean {
  try {
    execFileSync('ruby', ['--version'], { stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

(rubyAvailable() ? describe : describe.skip)('precompiled modules spmPackages gate', () => {
  it('drops libdav1d and links the core libavif when expo-image.disable-libdav1d is "true"', () => {
    const result = install({
      podfileProperties: { 'expo-image.disable-libdav1d': 'true' },
      spmDepDirs: allDepDirs,
    });
    const coreBase = join(result.spmDepsDir, 'libavif-core');

    expect(result.frameworks).toEqual(['SDWebImage', 'libavif']);
    expect(result.variants).toEqual({ libavif: 'core' });
    expect(result.vendoredPaths).toEqual([
      'ExpoImage.xcframework',
      'SDWebImage.xcframework',
      'libavif.xcframework',
    ]);
    expect(result.libavifSourceBase).toBe(coreBase);
    expect(result.switchArgs).toContain(`--shared "libavif:${coreBase}"`);
    expect(result.error).toBeUndefined();
    expect(result.staged).toEqual({
      'SDWebImage.xcframework': join(result.spmDepsDir, 'SDWebImage/debug/SDWebImage.xcframework'),
      'libavif.xcframework': join(coreBase, 'debug/libavif.xcframework'),
    });
  });

  it('fails the install when the selected libavif variant was not built', () => {
    const result = install({
      podfileProperties: { 'expo-image.disable-libdav1d': 'true' },
      spmDepDirs: { SDWebImage: 'SDWebImage', libavif: 'libavif', libdav1d: 'libdav1d' },
    });

    expect(result.libavifSourceBase).toBeNull();
    expect(result.staged).toBeUndefined();
    expect(result.error).toMatch(/libavif has no debug XCFramework for its "core" variant/);
    expect(result.error).toContain('"expo-image.disable-libdav1d"');
    expect(result.error).toContain('EXPO_USE_PRECOMPILED_MODULES');
    expect(result.error).toContain(
      'Reinstall your JavaScript dependencies so expo-image ships its prebuilds/spm-deps/libavif-core folder'
    );
    expect(result.error).toContain('`et prebuild expo-image`');
    expect(result.error).toContain(join(result.spmDepsDir, 'libavif-core'));
  });
});
