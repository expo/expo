import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import { join } from 'path';

jest.unmock('fs');

const precompiledModulesPath = join(__dirname, '../../scripts/ios/precompiled_modules.rb');

// selectSpmPackages in packages/expo/scripts/spm/autolink-gate.js runs the same cases.
const fixturePath = join(
  __dirname,
  '../../../expo/scripts/spm/__tests__/fixtures/spm-package-selection.json'
);

type AutolinkWhen = { podName?: string; npmPackage?: string };

type SelectionCase = {
  name: string;
  podfileProperties: Record<string, string>;
  spmPackages: { productName: string; autolinkWhen?: AutolinkWhen }[];
  expected: { productName: string; variant: string | null }[];
};

const cases: SelectionCase[] = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
const conditions = cases.flatMap(({ spmPackages }) =>
  spmPackages.flatMap(({ autolinkWhen }) => (autolinkWhen ? [autolinkWhen] : []))
);

// Every pod and npm package a case gates on is installed, so a case that drops one shows that
// the gate does not read installed pods or npm packages, as the SwiftPM copy does not.
const installed = {
  podNames: conditions.flatMap(({ podName }) => (podName ? [podName] : [])),
  npmPackages: conditions.flatMap(({ npmPackage }) => (npmPackage ? [npmPackage] : [])),
};

const selectScript = `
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

require ARGV.fetch(0)
input = JSON.parse(STDIN.read)

modules = Expo::PrecompiledModules
dependencies = input['npmPackages'].each_with_object({}) { |name, deps| deps[name] = {} }
modules.define_singleton_method(:react_native_config) { { 'dependencies' => dependencies } }
modules.instance_variable_set(:@pod_lookup_map, input['podNames'].each_with_object({}) { |name, map| map[name] = {} })

Dir.chdir(input['iosDir']) do
  linked = modules.send(:linked_spm_package_variants, input['spmPackages'])
  puts JSON.generate(linked.map { |product_name, variant| { 'productName' => product_name, 'variant' => variant&.dig('name') } })
end
`;

function select({ podfileProperties, spmPackages }: SelectionCase) {
  const iosDir = fs.mkdtempSync(join(fs.realpathSync(os.tmpdir()), 'spm-package-selection-'));
  fs.writeFileSync(join(iosDir, 'Podfile.properties.json'), JSON.stringify(podfileProperties));
  try {
    const stdout = execFileSync('ruby', ['-e', selectScript, precompiledModulesPath], {
      input: JSON.stringify({ iosDir, spmPackages, ...installed }),
      stdio: 'pipe',
    });
    return JSON.parse(stdout.toString());
  } catch (error: unknown) {
    if (error instanceof Error) {
      const { stderr } = error as Error & { stderr?: Buffer };
      error.message = `${error.message}\n${stderr?.toString() ?? ''}`;
    }
    throw error;
  } finally {
    fs.rmSync(iosDir, { recursive: true, force: true });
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

(rubyAvailable() ? describe : describe.skip)('linked_spm_package_variants', () => {
  it('reads the shared selection cases', () => {
    expect(cases.length).toBeGreaterThan(0);
  });

  it.each(cases)('$name', (selectionCase) => {
    expect(select(selectionCase)).toEqual(selectionCase.expected);
  });
});
