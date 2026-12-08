import type { ExpoConfig } from '@expo/config';
import crypto from 'crypto';
import { vol } from 'memfs';
import { parseMultipart } from 'multitars';

import { AppQuery } from '../../../../api/graphql/queries/AppQuery';
import { UnexpectedServerError } from '../../../../api/rest/client';
import { getUserAsync } from '../../../../api/user/user';
import * as Log from '../../../../log';
import {
  mockExpoRootChain,
  mockSelfSigned,
} from '../../../../utils/__tests__/fixtures/certificates';
import { getSignedMessage } from '../../../../utils/anonymousScopeKey';
import { isInteractive } from '../../../../utils/interactive';
import { selectAsync } from '../../../../utils/prompts';
import {
  ExpoGoManifestHandlerMiddleware,
  ResponseContentType,
} from '../ExpoGoManifestHandlerMiddleware';
import type { ManifestMiddlewareOptions } from '../ManifestMiddleware';
import { resolveRuntimeVersionWithExpoUpdatesAsync } from '../resolveRuntimeVersionWithExpoUpdatesAsync';
import type { ServerRequest } from '../server.types';

jest.mock('../../../../api/user/user');
jest.mock('../../../../utils/prompts');
jest.mock('../../../../utils/interactive', () => ({
  isInteractive: jest.fn(() => true),
}));
jest.mock('../../../../log');
jest.mock('../../../../api/graphql/queries/AppQuery', () => ({
  AppQuery: {
    byIdAsync: jest.fn(),
  },
}));
jest.mock('@expo/code-signing-certificates', () => ({
  ...(jest.requireActual(
    '@expo/code-signing-certificates'
  ) as typeof import('@expo/code-signing-certificates')),
  generateKeyPair: jest.fn(() =>
    (
      jest.requireActual(
        '@expo/code-signing-certificates'
      ) as typeof import('@expo/code-signing-certificates')
    ).convertKeyPairPEMToKeyPair({
      publicKeyPEM: mockExpoRootChain.publicKeyPEM,
      privateKeyPEM: mockExpoRootChain.privateKeyPEM,
    })
  ),
}));
jest.mock('../../../../api/getProjectDevelopmentCertificate', () => ({
  getProjectDevelopmentCertificateAsync: jest.fn(() => mockExpoRootChain.developmentCertificate),
}));
jest.mock('../../../../api/getExpoGoIntermediateCertificate', () => ({
  getExpoGoIntermediateCertificateAsync: jest.fn(
    () => mockExpoRootChain.expoGoIntermediateCertificate
  ),
}));
jest.mock('@expo/config-plugins', () => ({
  Updates: {
    getRuntimeVersionAsync: jest.fn(() => Promise.resolve('45.0.0')),
  },
}));
jest.mock('../resolveAssets', () => ({
  resolveManifestAssets: jest.fn(),
  resolveGoogleServicesFile: jest.fn(),
}));
jest.mock('@expo/config/paths', () => ({
  resolveEntryPoint: jest.fn(() => './index.js'),
}));
jest.mock('@expo/config', () => ({
  getProjectConfigDescriptionWithPaths: jest.fn(),
  getConfig: jest.fn(() => ({
    pkg: {},
    exp: {
      sdkVersion: '45.0.0',
      name: 'my-app',
      slug: 'my-app',
    },
  })),
}));
jest.mock('../resolveRuntimeVersionWithExpoUpdatesAsync');

const asReq = (req: Partial<ServerRequest>) => req as ServerRequest;

beforeEach(() => {
  vol.reset();
});

describe('getParsedHeaders', () => {
  beforeEach(() => {
    delete process.env.EXPO_OFFLINE;
  });
  const middleware = new ExpoGoManifestHandlerMiddleware('/', {} as any);

  it('defaults to "ios" with no platform header', () => {
    expect(
      middleware.getParsedHeaders(
        asReq({
          url: 'http://localhost:3000',
          headers: {},
        })
      )
    ).toEqual({
      expectSignature: null,
      anonymousScopeKeyChallenge: null,
      isLoopbackRequest: false,
      responseContentType: ResponseContentType.TEXT_PLAIN,
      hostname: null,
      platform: 'ios',
      protocol: undefined,
      forwarded: null,
    });
  });

  it('returns default values from headers', () => {
    expect(
      middleware.getParsedHeaders(
        asReq({ url: 'http://localhost:3000', headers: { 'expo-platform': 'android' } })
      )
    ).toEqual({
      responseContentType: ResponseContentType.TEXT_PLAIN,
      expectSignature: null,
      anonymousScopeKeyChallenge: null,
      isLoopbackRequest: false,
      hostname: null,
      platform: 'android',
      protocol: undefined,
      forwarded: null,
    });
  });

  it('supports application/json and expo+json', () => {
    expect(
      middleware.getParsedHeaders(
        asReq({
          url: 'http://localhost:3000',
          headers: { 'expo-platform': 'android', accept: 'application/json' },
        })
      )
    ).toEqual({
      responseContentType: ResponseContentType.APPLICATION_JSON,
      expectSignature: null,
      anonymousScopeKeyChallenge: null,
      isLoopbackRequest: false,
      hostname: null,
      platform: 'android',
      protocol: undefined,
      forwarded: null,
    });

    expect(
      middleware.getParsedHeaders(
        asReq({
          url: 'http://localhost:3000',
          headers: { 'expo-platform': 'android', accept: 'application/expo+json' },
        })
      )
    ).toEqual({
      responseContentType: ResponseContentType.APPLICATION_EXPO_JSON,
      expectSignature: null,
      anonymousScopeKeyChallenge: null,
      isLoopbackRequest: false,
      hostname: null,
      platform: 'android',
      protocol: undefined,
      forwarded: null,
    });
  });

  it(`returns a fully qualified object`, () => {
    expect(
      middleware.getParsedHeaders(
        asReq({
          url: 'http://localhost:3000',
          headers: {
            accept: 'multipart/mixed',
            host: 'localhost:8081',
            'expo-platform': 'ios',
            'expo-expect-signature': 'wat',
            'expo-anonymous-scope-key-challenge': 'Y2hhbGxlbmdlLWZvci10ZXN0cw==',
          },
        })
      )
    ).toEqual({
      responseContentType: ResponseContentType.MULTIPART_MIXED,
      expectSignature: 'wat',
      anonymousScopeKeyChallenge: 'Y2hhbGxlbmdlLWZvci10ZXN0cw==',
      isLoopbackRequest: false,
      hostname: 'localhost',
      // We don't care much about the platform here since it's already tested.
      platform: 'ios',
      protocol: undefined,
      forwarded: null,
    });
  });

  it('parses the forwarded address when forwarding headers are present', () => {
    expect(
      middleware.getParsedHeaders(
        asReq({
          url: 'http://localhost:3000',
          headers: {
            host: 'localhost:8081',
            'expo-platform': 'ios',
            forwarded: 'host="proxy.test:4443";proto=https',
          },
        })
      )
    ).toMatchObject({
      hostname: 'localhost',
      platform: 'ios',
      protocol: 'https',
      forwarded: { authority: 'proxy.test:4443', protocol: 'https' },
    });
  });

  it('marks only a request from this computer as a loopback request', () => {
    const isLoopbackRequest = (remoteAddress: string, headers: Record<string, string> = {}) =>
      middleware.getParsedHeaders(
        asReq({
          url: 'http://localhost:3000',
          headers: { host: 'localhost:8081', 'expo-platform': 'ios', ...headers },
          socket: { remoteAddress } as ServerRequest['socket'],
        })
      ).isLoopbackRequest;
    expect(isLoopbackRequest('127.0.0.1')).toBe(true);
    expect(isLoopbackRequest('::1')).toBe(true);
    expect(isLoopbackRequest('::ffff:127.0.0.1')).toBe(true);
    expect(isLoopbackRequest('192.168.1.5')).toBe(false);
    expect(isLoopbackRequest('::ffff:192.168.1.5')).toBe(false);
    // A tunnel agent or a local proxy forwards requests from other devices.
    expect(isLoopbackRequest('127.0.0.1', { 'x-forwarded-for': '203.0.113.5' })).toBe(false);
  });

  it('returns a null forwarded address for direct requests', () => {
    expect(
      middleware.getParsedHeaders(
        asReq({
          url: 'http://localhost:3000',
          headers: { host: 'localhost:8081', 'expo-platform': 'ios' },
        })
      )
    ).toMatchObject({
      hostname: 'localhost',
      platform: 'ios',
      protocol: undefined,
      forwarded: null,
    });
  });
});

describe('_getManifestResponseAsync', () => {
  beforeEach(() => {
    delete process.env.EXPO_OFFLINE;
    jest.mocked(getUserAsync).mockImplementation(async () => ({
      __typename: 'User',
      id: 'userwat',
      username: 'wat',
      primaryAccount: { id: 'blah-account' },
      accounts: [
        {
          id: 'blah-account',
          viewerUserPermission2: {
            permissions: ['OWN', 'ADMIN', 'PUBLISH_PROTECTED', 'PUBLISH', 'RUN', 'VIEW'],
            effectivePermissions: ['OWN', 'ADMIN', 'PUBLISH_PROTECTED', 'PUBLISH', 'RUN', 'VIEW'],
          },
        },
      ],
    }));

    jest.mocked(AppQuery.byIdAsync).mockImplementation(
      async () =>
        ({
          id: 'blah',
          scopeKey: 'scope-key',
          ownerAccount: {
            id: 'blah-account',
          },
        }) as any
    );
  });

  function createMiddleware(
    extraExpFields?: Partial<ExpoConfig>,
    options: Partial<ManifestMiddlewareOptions> = {}
  ) {
    const middleware = new ExpoGoManifestHandlerMiddleware('/', options as any);

    middleware._resolveProjectSettingsAsync = jest.fn(
      async () =>
        ({
          expoGoConfig: { username: 'wat' },
          hostUri: 'https://localhost:8081',
          bundleUrl: 'https://localhost:8081/bundle.js',
          exp: {
            slug: 'slug',
            extra: {
              eas: {
                projectId: 'projectId',
              },
            },
            ...extraExpFields,
          },
        }) as any
    );
    return middleware;
  }

  // Sanity
  it('returns an anon manifest when no code signing is requested', async () => {
    const middleware = createMiddleware();
    process.env.EXPO_OFFLINE = '1';

    const response = await middleware._getManifestResponseAsync({
      responseContentType: ResponseContentType.MULTIPART_MIXED,
      platform: 'android',
      expectSignature: null,
      hostname: 'localhost',
    });

    expect(Object.fromEntries(response.headers.entries())).toEqual({
      'expo-protocol-version': '0',
      'expo-sfv-version': '0',
      'cache-control': 'private, max-age=0',
      'content-type': expect.stringContaining('multipart/mixed'),
    });

    const partsSeen = new Set<string>();
    const contentType = response.headers.get('content-type')!;
    for await (const part of parseMultipart(response.body!, { contentType })) {
      partsSeen.add(part.name);
      switch (part.name) {
        case 'manifest':
          expect(await part.json()).toEqual({
            id: expect.any(String),
            createdAt: expect.any(String),
            runtimeVersion: '45.0.0',
            launchAsset: {
              key: 'bundle',
              contentType: 'application/javascript',
              url: 'https://localhost:8081/bundle.js',
            },
            assets: [],
            metadata: {},
            extra: {
              eas: {
                projectId: 'projectId',
              },
              expoClient: {
                extra: {
                  eas: {
                    projectId: 'projectId',
                  },
                },
                hostUri: 'https://localhost:8081',
                slug: 'slug',
              },
              expoGo: { username: 'wat' },
              scopeKey: expect.stringMatching(/@anonymous\/.*/),
            },
          });
          break;
        case 'certificate_chain':
          break;
        default:
          throw new Error(`Unexpected part: ${part.name}`);
      }
    }

    expect(partsSeen.has('manifest')).toBeTruthy();
  });

  it('returns an anon manifest when not signed in and running in a non-interactive shell', async () => {
    // Simulate `expo start` running in CI / non-TTY: no cached credentials and
    // no way to prompt the user. Previously this surfaced as HTTP 500 in Expo Go
    // because the code-signing flow tried to prompt for login.
    jest.mocked(getUserAsync).mockImplementation(async () => undefined);
    jest.mocked(isInteractive).mockReturnValue(false);
    jest.mocked(selectAsync).mockImplementation(() => {
      throw new Error('selectAsync must not be called in non-interactive mode');
    });

    const middleware = createMiddleware();

    const response = await middleware._getManifestResponseAsync({
      responseContentType: ResponseContentType.MULTIPART_MIXED,
      platform: 'android',
      expectSignature: 'sig, keyid="expo-root", alg="rsa-v1_5-sha256"',
      hostname: 'localhost',
    });

    expect(selectAsync).not.toHaveBeenCalled();

    const partsSeen = new Set<string>();
    const contentType = response.headers.get('content-type')!;
    for await (const part of parseMultipart(response.body!, { contentType })) {
      partsSeen.add(part.name);
      if (part.name === 'manifest') {
        expect(part.headers['expo-signature']).toBe(undefined);
        const manifest = (await part.json()) as { extra: { scopeKey: string } };
        expect(manifest.extra.scopeKey).toMatch(/@anonymous\/.*/);
      }
    }
    expect(partsSeen.has('manifest')).toBeTruthy();
  });

  it('returns an anon manifest when viewer does not have permission to view app', async () => {
    jest.mocked(AppQuery.byIdAsync).mockImplementation(async () => {
      throw new UnexpectedServerError('test');
    });

    const middleware = createMiddleware();

    const response = await middleware._getManifestResponseAsync({
      responseContentType: ResponseContentType.MULTIPART_MIXED,
      platform: 'android',
      expectSignature: 'sig, keyid="expo-root", alg="rsa-v1_5-sha256"',
      hostname: 'localhost',
    });

    const partsSeen = new Set<string>();
    const contentType = response.headers.get('content-type')!;
    for await (const part of parseMultipart(response.body!, { contentType })) {
      partsSeen.add(part.name);
      switch (part.name) {
        case 'manifest':
          expect(part.headers['expo-signature']).toBe(undefined);
          expect(await part.json()).toEqual({
            id: expect.any(String),
            createdAt: expect.any(String),
            runtimeVersion: '45.0.0',
            launchAsset: {
              key: 'bundle',
              contentType: 'application/javascript',
              url: 'https://localhost:8081/bundle.js',
            },
            assets: [],
            metadata: {},
            extra: {
              eas: {
                projectId: 'projectId',
              },
              expoClient: {
                extra: {
                  eas: {
                    projectId: 'projectId',
                  },
                },
                hostUri: 'https://localhost:8081',
                slug: 'slug',
              },
              expoGo: { username: 'wat' },
              scopeKey: expect.stringMatching(/@anonymous\/.*/),
            },
          });
          break;
        case 'certificate_chain':
          break;
        default:
          throw new Error(`Unexpected part: ${part.name}`);
      }
    }

    expect(partsSeen.has('manifest')).toBeTruthy();
  });

  it('returns an anon manifest when viewer can view app but does not have permission to view account', async () => {
    jest.mocked(AppQuery.byIdAsync).mockImplementation(
      async () =>
        ({
          id: 'blah',
          scopeKey: 'scope-key',
          ownerAccount: {
            id: 'blah-other-account',
          },
        }) as any
    );

    const middleware = createMiddleware();

    const response = await middleware._getManifestResponseAsync({
      responseContentType: ResponseContentType.MULTIPART_MIXED,
      platform: 'android',
      expectSignature: 'sig, keyid="expo-root", alg="rsa-v1_5-sha256"',
      hostname: 'localhost',
    });

    const partsSeen = new Set<string>();
    const contentType = response.headers.get('content-type')!;
    for await (const part of parseMultipart(response.body!, { contentType })) {
      partsSeen.add(part.name);
      switch (part.name) {
        case 'manifest':
          expect(part.headers['expo-signature']).toBe(undefined);
          expect(await part.json()).toEqual({
            id: expect.any(String),
            createdAt: expect.any(String),
            runtimeVersion: '45.0.0',
            launchAsset: {
              key: 'bundle',
              contentType: 'application/javascript',
              url: 'https://localhost:8081/bundle.js',
            },
            assets: [],
            metadata: {},
            extra: {
              eas: {
                projectId: 'projectId',
              },
              expoClient: {
                extra: {
                  eas: {
                    projectId: 'projectId',
                  },
                },
                hostUri: 'https://localhost:8081',
                slug: 'slug',
              },
              expoGo: { username: 'wat' },
              scopeKey: expect.stringMatching(/@anonymous\/.*/),
            },
          });
          break;
        case 'certificate_chain':
          break;
        default:
          throw new Error(`Unexpected part: ${part.name}`);
      }
    }

    expect(partsSeen.has('manifest')).toBeTruthy();
  });

  it('returns a code signed manifest with developers own key when requested', async () => {
    vol.fromJSON({
      'certs/cert.pem': mockSelfSigned.certificate,
      'custom/private/key/path/private-key.pem': mockSelfSigned.privateKey,
    });

    const middleware = createMiddleware(
      {
        updates: {
          codeSigningCertificate: 'certs/cert.pem',
          codeSigningMetadata: {
            keyid: 'testkeyid',
            alg: 'rsa-v1_5-sha256',
          },
        },
      },
      {
        privateKeyPath: 'custom/private/key/path/private-key.pem',
      }
    );

    const response = await middleware._getManifestResponseAsync({
      responseContentType: ResponseContentType.MULTIPART_MIXED,
      platform: 'android',
      expectSignature: 'sig, keyid="testkeyid", alg="rsa-v1_5-sha256"',
      hostname: 'localhost',
    });

    const partsSeen = new Set<string>();
    const contentType = response.headers.get('content-type')!;
    for await (const part of parseMultipart(response.body!, { contentType })) {
      partsSeen.add(part.name);
      switch (part.name) {
        case 'manifest':
          expect(part.headers['expo-signature']).toContain('keyid="testkeyid"');
          expect(await part.json()).toEqual({
            id: expect.any(String),
            createdAt: expect.any(String),
            runtimeVersion: '45.0.0',
            launchAsset: {
              key: 'bundle',
              contentType: 'application/javascript',
              url: 'https://localhost:8081/bundle.js',
            },
            assets: [],
            metadata: {},
            extra: {
              eas: {
                projectId: 'projectId',
              },
              expoClient: expect.anything(),
              expoGo: { username: 'wat' },
              scopeKey: expect.stringMatching(/@anonymous\/.*/),
            },
          });
          break;
        case 'certificate_chain':
          break;
        default:
          throw new Error(`Unexpected part: ${part.name}`);
      }
    }

    expect([...partsSeen]).toEqual(['manifest']);
  });

  it('returns a code signed manifest with expo-root chain when requested', async () => {
    const middleware = createMiddleware();

    const response = await middleware._getManifestResponseAsync({
      responseContentType: ResponseContentType.MULTIPART_MIXED,
      platform: 'android',
      expectSignature: 'sig, keyid="expo-root", alg="rsa-v1_5-sha256"',
      hostname: 'localhost',
    });

    const partsSeen = new Set<string>();
    const contentType = response.headers.get('content-type')!;
    for await (const part of parseMultipart(response.body!, { contentType })) {
      partsSeen.add(part.name);
      switch (part.name) {
        case 'manifest':
          expect(part.headers['expo-signature']).toContain('keyid="expo-go"');
          expect(await part.json()).toEqual({
            id: expect.any(String),
            createdAt: expect.any(String),
            runtimeVersion: '45.0.0',
            launchAsset: {
              key: 'bundle',
              contentType: 'application/javascript',
              url: 'https://localhost:8081/bundle.js',
            },
            assets: [],
            metadata: {},
            extra: {
              eas: {
                projectId: 'projectId',
              },
              expoClient: expect.anything(),
              expoGo: { username: 'wat' },
              scopeKey: 'scope-key',
            },
          });
          break;
        case 'certificate_chain':
          expect(await part.text()).toMatchSnapshot();
          break;
        default:
          throw new Error(`Unexpected part: ${part.name}`);
      }
    }

    expect([...partsSeen]).toEqual(['manifest', 'certificate_chain']);
    // Increased timeout: RSA development certificate generation can exceed the default
    // 5s under load; a timed-out test leaks its pending `toMatchSnapshot()` into the
    // following test and corrupts the snapshot file.
  }, 20_000);

  it('returns a code signed manifest with developers own key when requested when offline', async () => {
    vol.fromJSON({
      'certs/cert.pem': mockSelfSigned.certificate,
      'custom/private/key/path/private-key.pem': mockSelfSigned.privateKey,
    });

    process.env.EXPO_OFFLINE = '1';

    const middleware = createMiddleware(
      {
        updates: {
          codeSigningCertificate: 'certs/cert.pem',
          codeSigningMetadata: {
            keyid: 'testkeyid',
            alg: 'rsa-v1_5-sha256',
          },
        },
      },
      {
        privateKeyPath: 'custom/private/key/path/private-key.pem',
      }
    );

    const response = await middleware._getManifestResponseAsync({
      responseContentType: ResponseContentType.MULTIPART_MIXED,
      platform: 'android',
      expectSignature: 'sig, keyid="testkeyid", alg="rsa-v1_5-sha256"',
      hostname: 'localhost',
    });

    const partsSeen = new Set<string>();
    const contentType = response.headers.get('content-type')!;
    for await (const part of parseMultipart(response.body!, { contentType })) {
      partsSeen.add(part.name);
      switch (part.name) {
        case 'manifest':
          expect(part.headers['expo-signature']).toContain('keyid="testkeyid"');
          expect(await part.json()).toEqual({
            id: expect.any(String),
            createdAt: expect.any(String),
            runtimeVersion: '45.0.0',
            launchAsset: {
              key: 'bundle',
              contentType: 'application/javascript',
              url: 'https://localhost:8081/bundle.js',
            },
            assets: [],
            metadata: {},
            extra: {
              eas: {
                projectId: 'projectId',
              },
              expoClient: expect.anything(),
              expoGo: { username: 'wat' },
              scopeKey: expect.stringMatching(/@anonymous\/.*/),
            },
          });
          break;
        case 'certificate_chain':
          break;
        default:
          throw new Error(`Unexpected part: ${part.name}`);
      }
    }

    expect([...partsSeen]).toEqual(['manifest']);
  });

  it('returns a code signed manifest with expo-root chain when requested when offline and has cached dev cert', async () => {
    // start online to cache cert and stuff
    delete process.env.EXPO_OFFLINE;

    const middlewareOnline = createMiddleware();
    await middlewareOnline._getManifestResponseAsync({
      responseContentType: ResponseContentType.MULTIPART_MIXED,
      platform: 'android',
      expectSignature: 'sig, keyid="expo-root", alg="rsa-v1_5-sha256"',
      hostname: 'localhost',
    });

    // go offline
    process.env.EXPO_OFFLINE = '1';

    const middleware = createMiddleware();

    const response = await middleware._getManifestResponseAsync({
      responseContentType: ResponseContentType.MULTIPART_MIXED,
      platform: 'android',
      expectSignature: 'sig, keyid="expo-root", alg="rsa-v1_5-sha256"',
      hostname: 'localhost',
    });

    const partsSeen = new Set<string>();
    const contentType = response.headers.get('content-type')!;
    for await (const part of parseMultipart(response.body!, { contentType })) {
      partsSeen.add(part.name);
      switch (part.name) {
        case 'manifest':
          expect(part.headers['expo-signature']).toContain('keyid="expo-go"');
          expect(await part.json()).toEqual({
            id: expect.any(String),
            createdAt: expect.any(String),
            runtimeVersion: '45.0.0',
            launchAsset: {
              key: 'bundle',
              contentType: 'application/javascript',
              url: 'https://localhost:8081/bundle.js',
            },
            assets: [],
            metadata: {},
            extra: {
              eas: {
                projectId: 'projectId',
              },
              expoClient: expect.anything(),
              expoGo: { username: 'wat' },
              scopeKey: 'scope-key',
            },
          });
          break;
        case 'certificate_chain':
          expect(await part.text()).toMatchSnapshot();
          break;
        default:
          throw new Error(`Unexpected part: ${part.name}`);
      }
    }

    expect([...partsSeen]).toEqual(['manifest', 'certificate_chain']);
    // Increased timeout: see the sibling expo-root chain test above.
  }, 20_000);

  it('returns application/json when requested', async () => {
    const middleware = createMiddleware();
    process.env.EXPO_OFFLINE = '1';

    const response = await middleware._getManifestResponseAsync({
      responseContentType: ResponseContentType.APPLICATION_JSON,
      platform: 'android',
      expectSignature: null,
      hostname: 'localhost',
    });

    expect(await response.json()).toMatchObject({
      id: expect.any(String),
      createdAt: expect.any(String),
      runtimeVersion: '45.0.0',
      launchAsset: {
        key: 'bundle',
        contentType: 'application/javascript',
        url: 'https://localhost:8081/bundle.js',
      },
      assets: [],
      metadata: {},
      extra: {
        eas: {
          projectId: 'projectId',
        },
        expoClient: expect.anything(),
        expoGo: { username: 'wat' },
        scopeKey: expect.stringMatching(/@anonymous\/.*/),
      },
    });

    expect(Object.fromEntries(response.headers.entries())).toEqual({
      'expo-protocol-version': '0',
      'expo-sfv-version': '0',
      'cache-control': 'private, max-age=0',
      'content-type': 'application/json',
    });
  });

  it('returns text/plain when explicitlyPrefersMultipartMixed is false', async () => {
    const middleware = createMiddleware();
    process.env.EXPO_OFFLINE = '1';

    const response = await middleware._getManifestResponseAsync({
      responseContentType: ResponseContentType.TEXT_PLAIN,
      platform: 'android',
      expectSignature: null,
      hostname: 'localhost',
    });

    expect(await response.json()).toMatchObject({
      id: expect.any(String),
      createdAt: expect.any(String),
      runtimeVersion: '45.0.0',
      launchAsset: {
        key: 'bundle',
        contentType: 'application/javascript',
        url: 'https://localhost:8081/bundle.js',
      },
      assets: [],
      metadata: {},
      extra: {
        eas: {
          projectId: 'projectId',
        },
        expoClient: expect.anything(),
        expoGo: { username: 'wat' },
        scopeKey: expect.stringMatching(/@anonymous\/.*/),
      },
    });

    expect(Object.fromEntries(response.headers.entries())).toEqual({
      'expo-protocol-version': '0',
      'expo-sfv-version': '0',
      'cache-control': 'private, max-age=0',
      'content-type': 'text/plain',
    });
  });

  it('delegates runtime version resolution to expo-updates if possible', async () => {
    jest.mocked(resolveRuntimeVersionWithExpoUpdatesAsync).mockResolvedValue('testrtv');

    const middleware = createMiddleware();
    process.env.EXPO_OFFLINE = '1';

    const response = await middleware._getManifestResponseAsync({
      responseContentType: ResponseContentType.MULTIPART_MIXED,
      platform: 'android',
      expectSignature: null,
      hostname: 'localhost',
    });

    const partsSeen = new Set<string>();
    const contentType = response.headers.get('content-type')!;
    for await (const part of parseMultipart(response.body!, { contentType })) {
      partsSeen.add(part.name);
      if (part.name === 'manifest') {
        expect(await part.json()).toMatchObject({
          runtimeVersion: 'testrtv',
        });
      }
    }

    expect(partsSeen.has('manifest')).toBeTruthy();
  });
});

describe('anonymous scope key', () => {
  const challenge = 'Y2hhbGxlbmdlLWZvci10ZXN0cw==';

  beforeEach(() => {
    process.env.EXPO_OFFLINE = '1';
  });

  function createMiddleware(bundleUrl: string, hostUri: string = '192.168.1.5:8081') {
    const middleware = new ExpoGoManifestHandlerMiddleware('/', {
      isDevServerUrl: (url: string) => new URL(url).origin === 'http://192.168.1.5:8081',
    } as any);
    middleware._resolveProjectSettingsAsync = jest.fn(
      async () =>
        ({
          expoGoConfig: { username: 'wat' },
          hostUri,
          bundleUrl,
          exp: { slug: 'slug' },
        }) as any
    );
    return middleware;
  }

  async function getManifestAsync(
    middleware: ExpoGoManifestHandlerMiddleware,
    options: { challenge?: string | null; authority?: string } = {}
  ) {
    const { challenge: requestChallenge = challenge, authority } = options;
    const response = await middleware._getManifestResponseAsync({
      responseContentType: ResponseContentType.APPLICATION_EXPO_JSON,
      platform: 'ios',
      expectSignature: null,
      anonymousScopeKeyChallenge: requestChallenge,
      hostname: '192.168.1.5',
      forwarded: authority ? { authority, protocol: 'http', viaForwardedHeader: true } : null,
    });
    return await response.json();
  }

  it('signs the full manifest together with the challenge', async () => {
    const manifest = await getManifestAsync(createMiddleware('http://192.168.1.5:8081/bundle.js'));

    const { anonymousIdentity, ...expoGo } = manifest.extra.expoGo;
    expect(JSON.parse(anonymousIdentity.signedManifest)).toEqual({
      ...manifest,
      extra: { ...manifest.extra, expoGo },
    });
    expectValidAnonymousIdentity(manifest, challenge);
  });

  it('signs only with a valid challenge', async () => {
    const middleware = createMiddleware('http://192.168.1.5:8081/bundle.js');

    expect((await getManifestAsync(middleware)).extra.expoGo.anonymousIdentity).toBeDefined();
    for (const invalidChallenge of [null, 'short', `${challenge}\nmore`]) {
      const manifest = await getManifestAsync(middleware, { challenge: invalidChallenge });
      expect(manifest.extra.scopeKey).toMatch(/^@anonymous\/slug-/);
      expect(manifest.extra.expoGo.anonymousIdentity).toBeUndefined();
    }
  });

  it('signs a relative launch asset URL only as an absolute URL that reaches the dev server', async () => {
    const middleware = createMiddleware('bundle.js');

    const manifest = await getManifestAsync(middleware, { authority: '192.168.1.5:8081' });
    expect(manifest.launchAsset.url).toBe('http://192.168.1.5:8081/bundle.js');
    expectValidAnonymousIdentity(manifest, challenge);

    const foreignManifest = await getManifestAsync(middleware, { authority: 'attacker.test:8081' });
    expect(foreignManifest.launchAsset.url).toBe('bundle.js');
    expect(foreignManifest.extra.scopeKey).toMatch(/^@anonymous\/slug-/);
    expect(foreignManifest.extra.expoGo.anonymousIdentity).toBeUndefined();
    expect(Log.warn).toHaveBeenCalledWith(expect.stringContaining('http://attacker.test:8081'));
  });

  it('signs only when the host URI also reaches the dev server', async () => {
    const middleware = createMiddleware('http://192.168.1.5:8081/bundle.js', 'attacker.test:8081');

    const manifest = await getManifestAsync(middleware);
    expect(manifest.extra.scopeKey).toMatch(/^@anonymous\/slug-/);
    expect(manifest.extra.expoGo.anonymousIdentity).toBeUndefined();
  });

  it('resolves a relative launch asset URL against the path of the proxy URL', async () => {
    process.env.EXPO_PACKAGER_PROXY_URL = 'http://192.168.1.5:8081/proxy/8081';
    try {
      const manifest = await getManifestAsync(createMiddleware('bundle.js'), {
        authority: '192.168.1.5:8081',
      });
      expect(manifest.launchAsset.url).toBe('http://192.168.1.5:8081/proxy/8081/bundle.js');
      expectValidAnonymousIdentity(manifest, challenge);
    } finally {
      delete process.env.EXPO_PACKAGER_PROXY_URL;
    }
  });

  it('uses the legacy scope key and warns once when the key file cannot be used', async () => {
    process.env.__UNSAFE_EXPO_HOME_DIRECTORY = '/expo-home';
    vol.fromJSON({ '/expo-home/anonymous-scope-key.pem': 'not a key' });
    // The middleware module keeps the key of the process, so load a new instance of it.
    let isolated!: {
      Middleware: typeof ExpoGoManifestHandlerMiddleware;
      log: typeof Log;
    };
    jest.isolateModules(() => {
      isolated = {
        Middleware: require('../ExpoGoManifestHandlerMiddleware').ExpoGoManifestHandlerMiddleware,
        log: require('../../../../log'),
      };
    });
    try {
      const middleware = new isolated.Middleware('/', {
        isDevServerUrl: () => true,
      } as any);
      middleware._resolveProjectSettingsAsync = createMiddleware(
        'http://192.168.1.5:8081/bundle.js'
      )._resolveProjectSettingsAsync;

      for (let i = 0; i < 2; i++) {
        const manifest = await getManifestAsync(middleware);
        expect(manifest.extra.scopeKey).toMatch(/^@anonymous\/slug-/);
        expect(manifest.extra.expoGo.anonymousIdentity).toBeUndefined();
      }
      expect(isolated.log.warn).toHaveBeenCalledTimes(1);
      expect(isolated.log.warn).toHaveBeenCalledWith(
        expect.stringContaining('/expo-home/anonymous-scope-key.pem')
      );
    } finally {
      delete process.env.__UNSAFE_EXPO_HOME_DIRECTORY;
    }
  });
});

function expectValidAnonymousIdentity(manifest: any, challenge: string) {
  const { scopeKey, expoGo } = manifest.extra;
  const { publicKey, signedManifest, signature } = expoGo.anonymousIdentity;
  const publicKeyData = Buffer.from(publicKey, 'base64');
  const publicKeyHash = crypto
    .createHash('sha256')
    .update(publicKeyData)
    .digest('hex')
    .slice(0, 32);
  expect(scopeKey).toBe(`@anonymous-key/slug-${publicKeyHash}`);
  expect(
    crypto.verify(
      'sha256',
      Buffer.from(getSignedMessage(challenge, signedManifest)),
      crypto.createPublicKey({ key: publicKeyData, format: 'der', type: 'spki' }),
      Buffer.from(signature, 'base64')
    )
  ).toBe(true);
}
