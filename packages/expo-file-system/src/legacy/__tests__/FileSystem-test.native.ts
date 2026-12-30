import { mockProperty, unmockProperty } from 'jest-expo';

import ExponentFileSystem from '../ExponentFileSystem';
import * as FileSystem from '../FileSystem';

describe('FileSystem', () => {
  describe('DownloadResumable', () => {
    const remoteUri = 'http://techslides.com/demos/sample-videos/small.mp4';
    const localUri = FileSystem.documentDirectory + 'small.mp4';
    const options = {};
    const resumeData = '';
    const fakeObject = {
      url: remoteUri,
      fileUri: localUri,
      options,
      resumeData,
    };
    const callback = jest.fn();
    let downloadResumable: FileSystem.DownloadResumable;
    beforeEach(() => {
      downloadResumable = FileSystem.createDownloadResumable(
        remoteUri,
        localUri,
        options,
        callback,
        resumeData
      );
    });

    it(`downloads with the correct props`, async () => {
      await downloadResumable.downloadAsync();

      expect(ExponentFileSystem.downloadResumableStartAsync).toHaveBeenCalledWith(
        remoteUri,
        localUri,
        (downloadResumable as any)._uuid,
        options,
        resumeData
      );
    });

    it(`pauses correctly`, async () => {
      mockProperty(
        ExponentFileSystem,
        'downloadResumablePauseAsync',
        jest.fn(async () => fakeObject)
      );

      const downloadPauseState = await downloadResumable.pauseAsync();

      expect(downloadPauseState).toMatchObject(fakeObject);

      expect(ExponentFileSystem.downloadResumablePauseAsync).toHaveBeenCalledWith(
        (downloadResumable as any)._uuid
      );

      unmockProperty(ExponentFileSystem, 'downloadResumablePauseAsync');
    });

    // Disable test – it doesn't make sense since the pause operation doesn't throw with more accurate mocks.
    // it(`pauses with error`, async () => {
    //   await expect(downloadResumable.pauseAsync()).rejects.toThrow();
    // });

    it(`resumes correctly`, async () => {
      mockProperty(
        ExponentFileSystem,
        'downloadResumableStartAsync',
        jest.fn(async () => fakeObject)
      );

      const downloadPauseState = await downloadResumable.resumeAsync();

      expect(downloadPauseState).toMatchObject(fakeObject);

      expect(ExponentFileSystem.downloadResumableStartAsync).toHaveBeenCalledWith(
        remoteUri,
        localUri,
        (downloadResumable as any)._uuid,
        options,
        resumeData
      );
    });

    it(`has same save state as original input`, async () => {
      const downloadPauseState = await downloadResumable.savable();

      expect(downloadPauseState).toMatchObject(fakeObject);
    });
  });

  describe('deprecation warning', () => {
    // The legacy API will be removed in SDK 60. Apps that still call it must see the warning,
    // but only once, so that it does not flood the logs.
    it(`warns once, on the first legacy call`, async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        let IsolatedFileSystem!: typeof FileSystem;
        jest.isolateModules(() => {
          IsolatedFileSystem = require('../FileSystem');
        });
        const deprecationWarnings = () =>
          warn.mock.calls
            .map(([message]) => String(message))
            .filter((message) => message.includes('is deprecated'));

        expect(deprecationWarnings()).toHaveLength(0);

        await IsolatedFileSystem.getInfoAsync('file:///a');
        expect(deprecationWarnings()).toHaveLength(1);
        expect(deprecationWarnings()[0]).toContain('expo-file-system/legacy');
        expect(deprecationWarnings()[0]).toContain('SDK 60');

        await IsolatedFileSystem.getInfoAsync('file:///a');
        IsolatedFileSystem.createDownloadResumable('http://example.com/a', 'file:///a');
        expect(deprecationWarnings()).toHaveLength(1);
      } finally {
        warn.mockRestore();
      }
    });
  });
});
