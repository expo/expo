import { renderHook, cleanup, waitFor } from '@testing-library/react-native';

import * as ScreenCapture from '../ScreenCapture';

jest.mock('../ExpoScreenCapture', () => ({
  // Mock methods used in the hook
  preventScreenCapture: jest.fn().mockResolvedValue(undefined),
  allowScreenCapture: jest.fn().mockResolvedValue(undefined),
}));

const { allowScreenCapture, preventScreenCapture } = jest.requireMock('../ExpoScreenCapture');

describe('hooks', () => {
  afterEach(async () => {
    await cleanUpTags();
    await cleanup();
  });

  it('calls native methods once if mounted & unmounted', async () => {
    const hook = await renderHook(ScreenCapture.usePreventScreenCapture);
    await hook.rerender(undefined);
    expect(preventScreenCapture).toHaveBeenCalledTimes(1);

    await hook.unmount();
    expect(allowScreenCapture).toHaveBeenCalledTimes(1);
  });

  it('calls native methods once if mounted & unmounted', async () => {
    const hook = await renderHook(ScreenCapture.usePreventScreenCapture);
    await hook.rerender(undefined);
    expect(preventScreenCapture).toHaveBeenCalledTimes(1);

    await hook.unmount();
    expect(allowScreenCapture).toHaveBeenCalledTimes(1);
  });

  it('Re runs hook when tag changes', async () => {
    const hook = await renderHook(ScreenCapture.usePreventScreenCapture, { initialProps: 'foo' });

    // Rerender first with the same key
    await hook.rerender('foo');
    // Rerender secondly with a different key
    await hook.rerender('bar');

    expect(preventScreenCapture).toHaveBeenCalledTimes(2);
    expect(allowScreenCapture).toHaveBeenCalledTimes(1);

    await hook.unmount();
    // Unmounting results in final allowScreenCapture native method call
    expect(allowScreenCapture).toHaveBeenCalledTimes(2);
  });

  it('logs instead of leaving an unhandled rejection when the native prevent call fails', async () => {
    preventScreenCapture.mockRejectedValueOnce(new Error('no key window'));
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    await renderHook(ScreenCapture.usePreventScreenCapture);

    await waitFor(() => expect(errorSpy).toHaveBeenCalledTimes(1));
    errorSpy.mockRestore();
  });

  it('Unmounting one hook when two are active does not re-allow screen capturing', async () => {
    const hook1 = await renderHook(ScreenCapture.usePreventScreenCapture, { initialProps: 'foo' });
    const hook2 = await renderHook(ScreenCapture.usePreventScreenCapture, { initialProps: 'bar' });

    // Rerender hook1 with the same 'foo' key
    await hook1.rerender('foo');
    await hook2.unmount();

    expect(preventScreenCapture).toHaveBeenCalledTimes(2);
    expect(allowScreenCapture).toHaveBeenCalledTimes(0);
  });
});

async function cleanUpTags() {
  // Otherwise, these tags would persist between tests
  await ScreenCapture.allowScreenCaptureAsync();
  await ScreenCapture.allowScreenCaptureAsync('foo');
  await ScreenCapture.allowScreenCaptureAsync('bar');
}
