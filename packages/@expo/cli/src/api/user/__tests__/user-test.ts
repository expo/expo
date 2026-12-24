import { fs, vol } from 'memfs';
import nock from 'nock';

import {
  DevelopmentCodeSigningInfoFile,
  getDevelopmentCodeSigningDirectory,
} from '../../../utils/codesigning';
import { getExpoApiBaseUrl } from '../../endpoint';
import { getSession, getSettingsFilePath } from '../UserSettings';
import { getSessionUsingBrowserAuthFlowAsync } from '../expoSsoLauncher';
import type { Actor } from '../user';
import {
  getActorDisplayName,
  getUserAsync,
  loginAsync,
  logoutAsync,
  browserLoginAsync,
} from '../user';

jest.mock('../expoSsoLauncher', () => ({
  getSessionUsingBrowserAuthFlowAsync: jest.fn(),
}));

jest.mock('../../../log');
jest.mock('../../../utils/interactive', () => ({
  isInteractive: () => true,
}));
jest.unmock('../UserSettings');
jest.mock('../../graphql/client', () => ({ graphql: (x: string) => `${x}` }));
jest.mock('../../graphql/queries/UserQuery', () => ({
  UserQuery: {
    currentUserAsync: async () => ({ __typename: 'User', username: 'USERNAME', id: 'USER_ID' }),
    meUserActorAsync: async () => ({ id: 'USER_ID', username: 'USERNAME' }),
  },
}));

beforeEach(() => {
  vol.reset();
});

const userStub: Actor = {
  __typename: 'User',
  id: 'userId',
  username: 'username',
  accounts: [],
  primaryAccount: { id: 'stub' },
};

const ssoUserStub: Actor = {
  __typename: 'SSOUser',
  id: 'userId',
  username: 'username',
  accounts: [],
  primaryAccount: { id: 'stub' },
};

const robotStub: Actor = {
  __typename: 'Robot',
  id: 'userId',
  firstName: 'GLaDOS',
  accounts: [],
};

const partnerActorStub: Actor = {
  __typename: 'PartnerActor',
  id: 'userId',
  username: 'partner-username',
  accounts: [],
};

function mockLoginRequest() {
  nock(getExpoApiBaseUrl())
    .post('/v2/auth/loginAsync')
    .reply(200, { data: { sessionSecret: 'SESSION_SECRET' } });
}

function resetEnv() {
  beforeEach(() => {
    delete process.env.EXPO_OFFLINE;
    delete process.env.EXPO_TOKEN;
  });
  afterAll(() => {
    delete process.env.EXPO_OFFLINE;
    delete process.env.EXPO_TOKEN;
  });
}

resetEnv();

describe(getUserAsync, () => {
  resetEnv();
  it('skips fetching user without access token or session secret', async () => {
    expect(await getUserAsync()).toBeUndefined();
  });

  it('fetches user when access token is defined', async () => {
    process.env.EXPO_TOKEN = 'accesstoken';
    expect(await getUserAsync()).toMatchObject({ __typename: 'User' });
  });

  it('fetches user when session secret is defined', async () => {
    mockLoginRequest();

    await loginAsync({ username: 'USERNAME', password: 'PASSWORD' });
    expect(await getUserAsync()).toMatchObject({ __typename: 'User' });
  });

  it('skips fetching user when running in offline mode', async () => {
    jest.resetModules();
    process.env.EXPO_OFFLINE = '1';
    const { getUserAsync } = require('../user');

    process.env.EXPO_TOKEN = 'accesstoken';
    await expect(getUserAsync()).resolves.toBeUndefined();
  });
});

describe(loginAsync, () => {
  resetEnv();
  it('saves user data to ~/.expo/state.json', async () => {
    mockLoginRequest();
    await loginAsync({ username: 'USERNAME', password: 'PASSWORD' });

    expect(await fs.promises.readFile(getSettingsFilePath(), 'utf8')).toMatchInlineSnapshot(`
      "{
        "auth": {
          "sessionSecret": "SESSION_SECRET",
          "userId": "USER_ID",
          "username": "USERNAME",
          "currentConnection": "Username-Password-Authentication"
        }
      }
      "
    `);
  });
});

describe(browserLoginAsync, () => {
  let write: jest.SpyInstance;

  beforeEach(() => {
    write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    write.mockRestore();
  });

  it('saves user data to ~/.expo/state.json', async () => {
    jest.mocked(getSessionUsingBrowserAuthFlowAsync).mockResolvedValue('SESSION_SECRET');

    await browserLoginAsync({ sso: false });

    expect(await fs.promises.readFile(getSettingsFilePath(), 'utf8')).toMatchInlineSnapshot(`
      "{
        "auth": {
          "sessionSecret": "SESSION_SECRET",
          "userId": "USER_ID",
          "username": "USERNAME",
          "currentConnection": "Browser-Flow-Authentication"
        }
      }
      "
    `);
  });

  it('passes sso parameter to getSessionUsingBrowserAuthFlowAsync', async () => {
    jest.mocked(getSessionUsingBrowserAuthFlowAsync).mockResolvedValue('SESSION_SECRET');

    await browserLoginAsync({ sso: true });

    expect(getSessionUsingBrowserAuthFlowAsync).toHaveBeenCalledWith(
      expect.objectContaining({ sso: true })
    );
  });

  it('reports blocked while waiting for the browser login', async () => {
    let writesWhileWaiting: unknown[][] = [];
    jest.mocked(getSessionUsingBrowserAuthFlowAsync).mockImplementation(async () => {
      writesWhileWaiting = [...write.mock.calls];
      return 'SESSION_SECRET';
    });

    await browserLoginAsync({ sso: false });

    const id = /:id=(\d+)/.exec(String(write.mock.calls[0]?.[0]))?.[1];
    expect(writesWhileWaiting).toEqual([
      [
        `\x1b]7501;state=blocked:app=expo:kind=auth:msg=V2FpdGluZyBmb3IgYnJvd3NlciBsb2dpbg==:id=${id}\x1b\\`,
      ],
    ]);
  });
});

describe(logoutAsync, () => {
  resetEnv();
  it('removes the session secret', async () => {
    mockLoginRequest();
    nock(getExpoApiBaseUrl()).post('/v2/auth/logout').reply(200, { data: {} });

    await loginAsync({ username: 'USERNAME', password: 'PASSWORD' });
    expect(getSession()?.sessionSecret).toBe('SESSION_SECRET');

    await logoutAsync();
    expect(getSession()?.sessionSecret).toBeUndefined();
  });

  it('removes code signing data', async () => {
    mockLoginRequest();
    nock(getExpoApiBaseUrl()).post('/v2/auth/logout').reply(200, { data: {} });

    await loginAsync({ username: 'USERNAME', password: 'PASSWORD' });

    await DevelopmentCodeSigningInfoFile.setAsync('test', {});
    expect(fs.existsSync(getDevelopmentCodeSigningDirectory())).toBe(true);

    await logoutAsync();
    expect(fs.existsSync(getDevelopmentCodeSigningDirectory())).toBe(false);
  });

  it('calls the server logout endpoint when session secret exists', async () => {
    mockLoginRequest();
    const logoutScope = nock(getExpoApiBaseUrl())
      .post('/v2/auth/logout')
      .matchHeader('expo-session', 'SESSION_SECRET')
      .reply(200, { data: {} });

    await loginAsync({ username: 'USERNAME', password: 'PASSWORD' });
    await logoutAsync();

    expect(logoutScope.isDone()).toBe(true);
  });

  it('clears the local session even if the server logout call fails', async () => {
    mockLoginRequest();
    nock(getExpoApiBaseUrl()).post('/v2/auth/logout').reply(500, 'Internal Server Error');

    await loginAsync({ username: 'USERNAME', password: 'PASSWORD' });
    expect(getSession()?.sessionSecret).toBe('SESSION_SECRET');

    await logoutAsync();
    expect(getSession()?.sessionSecret).toBeUndefined();
  });

  it('skips the server logout call when there is no session secret', async () => {
    const logoutScope = nock(getExpoApiBaseUrl()).post('/v2/auth/logout').reply(200, { data: {} });

    await logoutAsync();

    expect(logoutScope.isDone()).toBe(false);
    nock.cleanAll();
  });
});

describe(getActorDisplayName, () => {
  resetEnv();
  it('returns anonymous for unauthenticated users', () => {
    expect(getActorDisplayName()).toBe('anonymous');
  });

  it('returns username for user actors', () => {
    expect(getActorDisplayName(userStub)).toBe(userStub.username);
  });

  it('returns username for SSO user actors', () => {
    expect(getActorDisplayName(userStub)).toBe(ssoUserStub.username);
  });

  it('returns firstName with robot prefix for robot actors', () => {
    expect(getActorDisplayName(robotStub)).toBe(`${robotStub.firstName} (robot)`);
  });

  it('returns robot prefix only for robot actors without firstName', () => {
    expect(getActorDisplayName({ ...robotStub, firstName: undefined })).toBe('robot');
  });

  it('returns username for partner provisioned actors', () => {
    expect(getActorDisplayName(partnerActorStub)).toBe('partner-username');
  });
});
