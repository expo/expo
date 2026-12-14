import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { buildMergedScheme } from './IosNativeUnitTests';

function createSchemeXml(targetName: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Scheme LastUpgradeVersion="1500" version="1.3">
   <TestAction>
      <Testables>
         <TestableReference skipped = "NO">
            <BuildableReference BlueprintName = "${targetName}">
            </BuildableReference>
         </TestableReference>
      </Testables>
   </TestAction>
</Scheme>
`;
}

describe('buildMergedScheme', () => {
  it('places heavy test targets first while preserving relative order of remaining targets', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'expotools-ios-scheme-'));
    try {
      const targets = [
        'Expo-Unit-Tests',
        'ExpoAudio-Unit-Tests',
        'EXUpdates-Unit-Tests',
        'ExpoModulesCore-Unit-Tests',
        'ExpoModulesJSI-Unit-Tests',
        'UMAppLoader-Unit-Tests',
      ];
      const schemeFiles = new Map<string, string>();
      for (const target of targets) {
        const filePath = path.join(tmp, `${target}.xcscheme`);
        await fs.writeFile(filePath, createSchemeXml(target));
        schemeFiles.set(target, filePath);
      }

      const xml = buildMergedScheme(schemeFiles);
      const emittedOrder = [...xml.matchAll(/BlueprintName = "([^"]+)"/g)].map((m) => m[1]);

      assert.deepEqual(emittedOrder, [
        'ExpoModulesCore-Unit-Tests',
        'ExpoModulesJSI-Unit-Tests',
        'EXUpdates-Unit-Tests',
        'Expo-Unit-Tests',
        'ExpoAudio-Unit-Tests',
        'UMAppLoader-Unit-Tests',
      ]);
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });
});
