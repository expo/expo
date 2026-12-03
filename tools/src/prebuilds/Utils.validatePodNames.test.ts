import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';

import { SPMPackageSource } from './ExternalPackage';
import { SPMProduct } from './SPMConfig.types';
import { validatePodNamesAsync } from './Utils';

describe('validatePodNamesAsync', () => {
  const packagePath = fs.mkdtempSync(path.join(os.tmpdir(), 'spm-validate-pod-names-'));

  after(() => {
    fs.rmSync(packagePath, { recursive: true, force: true });
  });

  const packageWith = (product: Partial<SPMProduct>): SPMPackageSource => ({
    path: packagePath,
    buildPath: path.join(packagePath, '.build'),
    packageName: 'fixture-package',
    packageVersion: '1.0.0',
    getSwiftPMConfiguration: () => ({
      products: [{ name: 'Fixture', podName: 'Fixture', platforms: [], targets: [], ...product }],
    }),
  });

  it('skips a manifestOnly product, which has no podspec', async () => {
    const errors = await validatePodNamesAsync(
      packageWith({ sourceOnly: true, manifestOnly: true })
    );
    assert.deepEqual(errors, []);
  });

  it('reports a sourceOnly product whose podName matches no podspec', async () => {
    const errors = await validatePodNamesAsync(packageWith({ sourceOnly: true }));
    assert.deepEqual(
      errors.map((error) => error.productName),
      ['Fixture']
    );
  });
});
