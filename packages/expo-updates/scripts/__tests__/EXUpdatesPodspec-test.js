const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const podspecPath = path.resolve(__dirname, '../../ios/EXUpdates.podspec');
const harnessPath = path.resolve(__dirname, 'evaluate-podspec.rb');
const RESOURCES_PHASE = 'Generate updates resources for expo-updates';

describe('EXUpdates.podspec resources phase', () => {
  let tmp;

  beforeEach(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'expo-updates-podspec-')));
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const evaluate = ({ createUpdatesResources, globalValue }) => {
    const podfileProperties =
      createUpdatesResources === undefined
        ? {}
        : { 'expo.updates.createUpdatesResources': createUpdatesResources };
    fs.writeFileSync(path.join(tmp, 'Podfile.properties.json'), JSON.stringify(podfileProperties));
    const result = spawnSync('ruby', [harnessPath, podspecPath, tmp, globalValue], {
      encoding: 'utf8',
    });
    if (result.error) {
      throw new Error(`Could not run ruby to evaluate EXUpdates.podspec: ${result.error.message}`);
    }
    if (result.status !== 0) {
      throw new Error(`Evaluating EXUpdates.podspec failed:\n${result.stderr}`);
    }
    return JSON.parse(result.stdout).scriptPhase;
  };

  it('leaves the phase out when Podfile.properties.json turns it off', () => {
    expect(evaluate({ createUpdatesResources: 'false', globalValue: 'unset' })).toBeNull();
  });

  it('lets Podfile.properties.json turn the phase on over the Podfile global', () => {
    expect(evaluate({ createUpdatesResources: 'true', globalValue: 'false' })).toBe(
      RESOURCES_PHASE
    );
  });

  it('falls back to the Podfile global when the key is absent', () => {
    expect(evaluate({ globalValue: 'false' })).toBeNull();
  });

  it('adds the phase by default', () => {
    expect(evaluate({ globalValue: 'unset' })).toBe(RESOURCES_PHASE);
  });
});
