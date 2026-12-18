import { isInteractive } from '../../../utils/interactive';
import { promptAsync } from '../../../utils/prompts';
import { ApiV2Error } from '../../rest/client';
import { showLoginPromptAsync } from '../actions';
import { retryUsernamePasswordAuthWithOTPAsync } from '../otp';
import { loginAsync, browserLoginAsync } from '../user';

jest.mock('../../../log');
jest.mock('../../../utils/interactive');
jest.mock('../../../utils/prompts');
jest.mock('../../rest/client', () => {
  const { ApiV2Error } = jest.requireActual('../../rest/client');
  return {
    ApiV2Error,
  };
});
jest.mock('../otp');
jest.mock('../user');

const originalCI = process.env.CI;

beforeEach(() => {
  delete process.env.CI;
  jest.mocked(promptAsync).mockClear();
  jest.mocked(promptAsync).mockImplementation(() => {
    throw new Error('Should not be called');
  });

  jest.mocked(loginAsync).mockClear();
  jest.mocked(browserLoginAsync).mockClear();

  // Default to a non-interactive environment so the credential prompt path is
  // exercised unless a test opts into an interactive terminal.
  jest.mocked(isInteractive).mockReturnValue(false);
});

afterAll(() => {
  process.env.CI = originalCI;
});

describe(showLoginPromptAsync, () => {
  it('prompts for OTP when 2FA is enabled', async () => {
    jest
      .mocked(promptAsync)
      .mockImplementationOnce(async () => ({ username: 'hello' }))
      .mockImplementationOnce(async () => ({ password: 'world' }))
      .mockImplementationOnce(async () => ({ otp: '123456' }))
      .mockImplementation(() => {
        throw new Error("shouldn't happen");
      });
    jest
      .mocked(loginAsync)
      .mockImplementationOnce(async () => {
        throw new ApiV2Error({
          message: 'An OTP is required',
          code: 'ONE_TIME_PASSWORD_REQUIRED',
          requestId: '1',
        });
      })
      .mockImplementation(async () => {});

    await showLoginPromptAsync();

    expect(retryUsernamePasswordAuthWithOTPAsync).toHaveBeenCalledWith('hello', 'world');
  });

  it('does not prompt if all required credentials are provided', async () => {
    jest.mocked(promptAsync).mockImplementation(() => {
      throw new Error("shouldn't happen");
    });
    jest.mocked(loginAsync).mockImplementation(async () => {});

    await showLoginPromptAsync({ username: 'hello', password: 'world' });
  });

  it('calls regular login if the sso flag is false', async () => {
    jest.mocked(promptAsync).mockImplementationOnce(async () => ({
      username: 'USERNAME',
      password: 'PASSWORD',
    }));

    await showLoginPromptAsync({ username: 'hello', password: 'world', sso: false });

    expect(loginAsync).toHaveBeenCalledTimes(1);
  });

  it('calls regular login if the sso flag is undefined', async () => {
    jest
      .mocked(promptAsync)
      .mockImplementationOnce(async () => ({ username: 'USERNAME', password: 'PASSWORD' }))
      .mockImplementation(() => {
        throw new Error("shouldn't happen");
      });

    await showLoginPromptAsync({ username: 'hello', password: 'world' });

    expect(loginAsync).toHaveBeenCalledTimes(1);
  });

  it('calls browser login with sso=true if the sso flag is true', async () => {
    jest.mocked(promptAsync);
    await showLoginPromptAsync({ username: 'hello', password: 'world', sso: true });

    expect(browserLoginAsync).toHaveBeenCalledTimes(1);
    expect(browserLoginAsync).toHaveBeenCalledWith({ sso: true });
  });

  it('calls browser login with sso=false if the browser flag is true', async () => {
    jest.mocked(promptAsync);
    await showLoginPromptAsync({ username: 'hello', password: 'world', browser: true });

    expect(browserLoginAsync).toHaveBeenCalledTimes(1);
    expect(browserLoginAsync).toHaveBeenCalledWith({ sso: false });
  });

  it('refuses browser login in CI', async () => {
    process.env.CI = '1';

    await expect(showLoginPromptAsync({ sso: true })).rejects.toThrow(
      "Browser login can't be completed in CI."
    );
    expect(browserLoginAsync).not.toHaveBeenCalled();
  });

  it('defaults to browser login in an interactive terminal when browser is unset', async () => {
    jest.mocked(isInteractive).mockReturnValue(true);

    await showLoginPromptAsync();

    expect(browserLoginAsync).toHaveBeenCalledTimes(1);
    expect(browserLoginAsync).toHaveBeenCalledWith({ sso: false });
    expect(loginAsync).not.toHaveBeenCalled();
  });

  it('falls back to username/password login in a non-interactive environment', async () => {
    jest.mocked(isInteractive).mockReturnValue(false);
    jest
      .mocked(promptAsync)
      .mockReset()
      .mockImplementationOnce(async () => ({ username: 'USERNAME' }))
      .mockImplementationOnce(async () => ({ password: 'PASSWORD' }));
    jest.mocked(loginAsync).mockImplementation(async () => {});

    await showLoginPromptAsync();

    expect(loginAsync).toHaveBeenCalledTimes(1);
    expect(browserLoginAsync).not.toHaveBeenCalled();
  });

  it('uses username/password login when credentials are provided, even in an interactive terminal', async () => {
    jest.mocked(isInteractive).mockReturnValue(true);
    jest.mocked(loginAsync).mockImplementation(async () => {});

    await showLoginPromptAsync({ username: 'hello', password: 'world' });

    expect(loginAsync).toHaveBeenCalledTimes(1);
    expect(browserLoginAsync).not.toHaveBeenCalled();
  });

  it('uses username/password login when browser is explicitly false', async () => {
    jest.mocked(isInteractive).mockReturnValue(true);
    jest
      .mocked(promptAsync)
      .mockReset()
      .mockImplementationOnce(async () => ({ username: 'USERNAME' }))
      .mockImplementationOnce(async () => ({ password: 'PASSWORD' }));
    jest.mocked(loginAsync).mockImplementation(async () => {});

    await showLoginPromptAsync({ browser: false });

    expect(loginAsync).toHaveBeenCalledTimes(1);
    expect(browserLoginAsync).not.toHaveBeenCalled();
  });

  it('asks for the email and the password as separate questions', async () => {
    jest
      .mocked(promptAsync)
      .mockReset()
      .mockResolvedValue({ username: 'hello', password: 'world' });

    await showLoginPromptAsync({ browser: false });

    expect(jest.mocked(promptAsync).mock.calls.map(([question]) => question)).toEqual([
      expect.objectContaining({ message: 'Email or username' }),
      expect.objectContaining({ message: 'Password' }),
    ]);
  });
});
