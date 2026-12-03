import fs from 'fs';

import { getSharedFilesPath } from '../utils';

describe(getSharedFilesPath, () => {
  it('points at the Swift files that the share extension shares with the module', () => {
    const sharedFiles = fs.readdirSync(getSharedFilesPath());

    expect(sharedFiles).toEqual(
      expect.arrayContaining(['Constants.swift', 'ShareIntoFileStore.swift', 'ShareProtocol.swift'])
    );
  });
});
