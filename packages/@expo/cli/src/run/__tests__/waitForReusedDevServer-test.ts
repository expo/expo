import * as Log from '../../log';
import { waitForActionAsync } from '../../utils/delay';
import { isPortListeningAsync } from '../../utils/freeport';
import { waitForReusedDevServerAsync } from '../waitForReusedDevServer';

jest.mock('../../log');

jest.mock('../../utils/freeport', () => ({
  isPortListeningAsync: jest.fn(async () => true),
}));

jest.mock('../../utils/delay', () => {
  const actual = jest.requireActual('../../utils/delay');
  return {
    ...actual,
    waitForActionAsync: jest.fn(actual.waitForActionAsync),
  };
});

describe(waitForReusedDevServerAsync, () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it(`waits until the dev server accepts connections`, async () => {
    jest
      .mocked(isPortListeningAsync)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);

    await waitForReusedDevServerAsync(3000);

    expect(isPortListeningAsync).toHaveBeenCalledTimes(3);
    expect(isPortListeningAsync).toHaveBeenCalledWith(3000);
    expect(Log.log).toHaveBeenCalledWith(
      expect.stringContaining('Waiting for the dev server on port 3000')
    );
    expect(Log.warn).not.toHaveBeenCalled();
  });

  it(`does not wait when the dev server accepts connections`, async () => {
    await waitForReusedDevServerAsync(3000);

    expect(isPortListeningAsync).toHaveBeenCalledTimes(1);
    expect(waitForActionAsync).not.toHaveBeenCalled();
    expect(Log.log).not.toHaveBeenCalled();
  });

  it(`warns when the dev server never accepts connections`, async () => {
    jest.mocked(isPortListeningAsync).mockResolvedValueOnce(false);
    jest.mocked(waitForActionAsync).mockResolvedValueOnce(false);

    await waitForReusedDevServerAsync(3000);

    expect(Log.warn).toHaveBeenCalledWith(expect.stringContaining('port 3000'));
  });
});
