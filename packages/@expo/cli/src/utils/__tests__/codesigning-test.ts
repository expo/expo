import { vol } from 'memfs';

import { getProjectDevelopmentCertificateAsync } from '../../api/getProjectDevelopmentCertificate';
import { getUserAsync } from '../../api/user/user';
import { getCodeSigningInfoAsync, signManifestString } from '../codesigning';
import { isInteractive } from '../interactive';
import { selectAsync } from '../prompts';
import { mockExpoRootChain, mockSelfSigned } from './fixtures/certificates';

jest.mock('../../utils/prompts');
jest.mock('../../utils/interactive', () => ({
  isInteractive: jest.fn(() => true),
}));
jest.mock('../../api/user/user');
jest.mock('../../api/graphql/queries/AppQuery', () => ({
  AppQuery: {
    byIdAsync: jest.fn(async () => ({
      id: 'blah',
      scopeKey: 'scope-key',
      ownerAccount: {
        id: 'blah-account',
      },
    })),
  },
}));
jest.mock('../../log');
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
jest.mock('../../api/getProjectDevelopmentCertificate', () => ({
  getProjectDevelopmentCertificateAsync: jest.fn(() => mockExpoRootChain.developmentCertificate),
}));
jest.mock('../../api/getExpoGoIntermediateCertificate', () => ({
  getExpoGoIntermediateCertificateAsync: jest.fn(
    () => mockExpoRootChain.expoGoIntermediateCertificate
  ),
}));

beforeEach(() => {
  vol.reset();

  jest.mocked(isInteractive).mockReturnValue(true);
  jest.mocked(selectAsync).mockReset();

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
});

describe(getCodeSigningInfoAsync, () => {
  beforeEach(() => {
    delete process.env.EXPO_OFFLINE;
  });
  it('returns null when no expo-expect-signature header is requested', async () => {
    await expect(getCodeSigningInfoAsync({} as any, null, undefined)).resolves.toBeNull();
  });

  it('throws when expo-expect-signature header has invalid format', async () => {
    await expect(getCodeSigningInfoAsync({} as any, 'hello', undefined)).rejects.toThrow(
      'keyid not present in expo-expect-signature header'
    );
    await expect(getCodeSigningInfoAsync({} as any, 'keyid=1', undefined)).rejects.toThrow(
      'Invalid value for keyid in expo-expect-signature header: 1'
    );
    await expect(
      getCodeSigningInfoAsync({} as any, 'keyid="hello", alg=1', undefined)
    ).rejects.toThrow('Invalid value for alg in expo-expect-signature header');
  });

  it('returns null when user is not logged in', async () => {
    jest.mocked(getUserAsync).mockImplementationOnce(async () => undefined);
    jest.mocked(selectAsync).mockResolvedValueOnce(false);

    await expect(
      getCodeSigningInfoAsync(
        { extra: { eas: { projectId: 'testprojectid' } } } as any,
        'keyid="expo-root", alg="rsa-v1_5-sha256"',
        undefined
      )
    ).resolves.toBeNull();

    expect(selectAsync).toHaveBeenCalledTimes(1);
  });

  describe('expo-root keyid requested', () => {
    describe('online', () => {
      beforeEach(() => {
        delete process.env.EXPO_OFFLINE;
      });
      afterAll(() => {
        delete process.env.EXPO_OFFLINE;
      });

      it('normal case gets a development certificate', async () => {
        const result = await getCodeSigningInfoAsync(
          { extra: { eas: { projectId: 'testprojectid' } } } as any,
          'keyid="expo-root", alg="rsa-v1_5-sha256"',
          undefined
        );
        expect(result).toMatchSnapshot();
      });

      it('gets a development certificate when the credential scopes allow RUN but not PUBLISH', async () => {
        jest.mocked(getUserAsync).mockImplementationOnce(async () => ({
          __typename: 'User',
          id: 'userwat',
          username: 'wat',
          primaryAccount: { id: 'blah-account' },
          accounts: [
            {
              id: 'blah-account',
              viewerUserPermission2: {
                permissions: ['RUN', 'VIEW'],
                effectivePermissions: ['RUN', 'VIEW'],
              },
            },
          ],
        }));

        const result = await getCodeSigningInfoAsync(
          { extra: { eas: { projectId: 'testprojectid' } } } as any,
          'keyid="expo-root", alg="rsa-v1_5-sha256"',
          undefined
        );
        expect(result).not.toBeNull();
        expect(getProjectDevelopmentCertificateAsync).toHaveBeenCalled();
      });

      it('does not get a development certificate when the credential scopes remove RUN', async () => {
        jest.mocked(getUserAsync).mockImplementationOnce(async () => ({
          __typename: 'User',
          id: 'userwat',
          username: 'wat',
          primaryAccount: { id: 'blah-account' },
          accounts: [
            {
              id: 'blah-account',
              viewerUserPermission2: {
                permissions: ['OWN', 'ADMIN', 'PUBLISH_PROTECTED', 'PUBLISH', 'RUN', 'VIEW'],
                effectivePermissions: ['VIEW'],
              },
            },
          ],
        }));

        const result = await getCodeSigningInfoAsync(
          { extra: { eas: { projectId: 'testprojectid' } } } as any,
          'keyid="expo-root", alg="rsa-v1_5-sha256"',
          undefined
        );
        expect(result).toBeNull();
        expect(getProjectDevelopmentCertificateAsync).not.toHaveBeenCalled();
      });

      it('requires easProjectId to be configured', async () => {
        const result = await getCodeSigningInfoAsync(
          { extra: { eas: {} } } as any,
          'keyid="expo-root", alg="rsa-v1_5-sha256"',
          undefined
        );
        expect(result).toBeNull();
      });

      it('rejects easProjectId values that contain path segments', async () => {
        await expect(
          getCodeSigningInfoAsync(
            { extra: { eas: { projectId: '../outside-project' } } } as any,
            'keyid="expo-root", alg="rsa-v1_5-sha256"',
            undefined
          )
        ).rejects.toThrow('Invalid EAS project ID for development code signing cache');
      });

      it('falls back to cached when there is a network error', async () => {
        const result = await getCodeSigningInfoAsync(
          { extra: { eas: { projectId: 'testprojectid' } } } as any,
          'keyid="expo-root", alg="rsa-v1_5-sha256"',
          undefined
        );

        jest
          .mocked(getProjectDevelopmentCertificateAsync)
          .mockImplementationOnce(async (): Promise<string> => {
            throw Error('wat');
          });

        const result2 = await getCodeSigningInfoAsync(
          { extra: { eas: { projectId: 'testprojectid' } } } as any,
          'keyid="expo-root", alg="rsa-v1_5-sha256"',
          undefined
        );
        expect(result2).toEqual(result);
      });

      it('throws when it tried to falls back to cached when there is a network error but no cached value exists', async () => {
        jest
          .mocked(getProjectDevelopmentCertificateAsync)
          .mockImplementationOnce(async (): Promise<string> => {
            throw Error('wat');
          });

        await expect(
          getCodeSigningInfoAsync(
            { extra: { eas: { projectId: 'testprojectid' } } } as any,
            'keyid="expo-root", alg="rsa-v1_5-sha256"',
            undefined
          )
        ).rejects.toThrow('wat');
      });

      it('falls back to cached when offline', async () => {
        const result = await getCodeSigningInfoAsync(
          { extra: { eas: { projectId: 'testprojectid' } } } as any,
          'keyid="expo-root", alg="rsa-v1_5-sha256"',
          undefined
        );
        process.env.EXPO_OFFLINE = '1';
        const result2 = await getCodeSigningInfoAsync(
          { extra: { eas: { projectId: 'testprojectid' } } } as any,
          'keyid="expo-root", alg="rsa-v1_5-sha256"',
          undefined
        );
        expect(result2).toEqual(result);
      });

      it('falls back to cached when fetch returns null due to user not being logged in', async () => {
        // First call to get a cached certificate
        const result = await getCodeSigningInfoAsync(
          { extra: { eas: { projectId: 'testprojectid' } } } as any,
          'keyid="expo-root", alg="rsa-v1_5-sha256"',
          undefined
        );

        // Mock user not being logged in
        jest.mocked(getUserAsync).mockImplementationOnce(async () => undefined);

        // Second call should return cached certificate
        const result2 = await getCodeSigningInfoAsync(
          { extra: { eas: { projectId: 'testprojectid' } } } as any,
          'keyid="expo-root", alg="rsa-v1_5-sha256"',
          undefined
        );
        expect(result2).toEqual(result);
      });
    });
  });

  describe('expo-go keyid requested', () => {
    it('throws', async () => {
      await expect(
        getCodeSigningInfoAsync({} as any, 'keyid="expo-go"', undefined)
      ).rejects.toThrow(
        'Invalid certificate requested: cannot sign with embedded keyid=expo-go key'
      );
    });
  });

  describe('non expo-root certificate keyid requested', () => {
    it('returns null when codeSigningCertificate and private key path are not specified', async () => {
      await expect(
        getCodeSigningInfoAsync({} as any, 'keyid="test", alg="rsa-v1_5-sha256"', undefined)
      ).resolves.toBeNull();
    });

    it('throws when private key path is specified without codeSigningCertificate', async () => {
      await expect(
        getCodeSigningInfoAsync(
          {} as any,
          'keyid="test", alg="rsa-v1_5-sha256"',
          'keys/private-key.pem'
        )
      ).rejects.toThrow(
        '--private-key-path was specified, but updates.codeSigningCertificate is not set in the resolved app config'
      );
    });

    it('normal case gets the configured certificate', async () => {
      vol.fromJSON({
        'certs/cert.pem': mockSelfSigned.certificate,
        'keys/private-key.pem': mockSelfSigned.privateKey,
      });

      const result = await getCodeSigningInfoAsync(
        {
          updates: {
            codeSigningCertificate: 'certs/cert.pem',
            codeSigningMetadata: { keyid: 'test', alg: 'rsa-v1_5-sha256' },
          },
        } as any,
        'keyid="test", alg="rsa-v1_5-sha256"',
        'keys/private-key.pem'
      );
      expect(result).toMatchSnapshot();
    });

    it('throws when private key path is not supplied', async () => {
      await expect(
        getCodeSigningInfoAsync(
          {
            updates: { codeSigningCertificate: 'certs/cert.pem' },
          } as any,
          'keyid="test", alg="rsa-v1_5-sha256"',
          undefined
        )
      ).rejects.toThrow(
        'Must specify --private-key-path argument to sign development manifest for requested code signing key'
      );
    });

    it('throws when it cannot generate the requested keyid due to no code signing configuration in app.json', async () => {
      await expect(
        getCodeSigningInfoAsync(
          {
            updates: { codeSigningCertificate: 'certs/cert.pem' },
          } as any,
          'keyid="test", alg="rsa-v1_5-sha256"',
          'keys/private-key.pem'
        )
      ).rejects.toThrow(
        'Must specify "codeSigningMetadata" under the "updates" field of your app config file to use EAS code signing'
      );
    });

    it('throws when it cannot generate the requested keyid due to configured keyid or alg mismatch', async () => {
      await expect(
        getCodeSigningInfoAsync(
          {
            updates: {
              codeSigningCertificate: 'certs/cert.pem',
              codeSigningMetadata: { keyid: 'test2', alg: 'rsa-v1_5-sha256' },
            },
          } as any,
          'keyid="test", alg="rsa-v1_5-sha256"',
          'keys/private-key.pem'
        )
      ).rejects.toThrow('keyid mismatch: client=test, project=test2');

      await expect(
        getCodeSigningInfoAsync(
          {
            updates: {
              codeSigningCertificate: 'certs/cert.pem',
              codeSigningMetadata: { keyid: 'test', alg: 'fake' },
            },
          } as any,
          'keyid="test", alg="fake2"',
          'keys/private-key.pem'
        )
      ).rejects.toThrow('"alg" field mismatch (client=fake2, project=fake)');
    });

    it('throws when the configured algorithm is not one the development server signs with', async () => {
      await expect(
        getCodeSigningInfoAsync(
          {
            updates: {
              codeSigningCertificate: 'certs/cert.pem',
              codeSigningMetadata: { keyid: 'test', alg: 'ml-dsa-87' },
            },
          } as any,
          'keyid="test", alg="ml-dsa-87"',
          'keys/private-key.pem'
        )
      ).rejects.toThrow(
        '"updates.codeSigningMetadata.alg" is "ml-dsa-87" in your app config, but the development server can only sign manifests with "rsa-v1_5-sha256"'
      );
    });

    it('throws when it cannot load configured code signing info', async () => {
      await expect(
        getCodeSigningInfoAsync(
          {
            updates: {
              codeSigningCertificate: 'certs/cert.pem',
              codeSigningMetadata: { keyid: 'test', alg: 'rsa-v1_5-sha256' },
            },
          } as any,
          'keyid="test", alg="rsa-v1_5-sha256"',
          'keys/private-key.pem'
        )
      ).rejects.toThrow('Code signing certificate cannot be read from path: certs/cert.pem');
    });
  });
});

describe(signManifestString, () => {
  beforeEach(() => {
    delete process.env.EXPO_OFFLINE;
  });
  it('generates signature', () => {
    expect(
      signManifestString('hello', {
        keyId: 'test',
        certificateChainForResponse: [],
        certificateForPrivateKey: mockSelfSigned.certificate,
        privateKey: mockSelfSigned.privateKey,
        scopeKey: null,
      })
    ).toMatchSnapshot();
  });
  it('validates generated signature against certificate', () => {
    expect(() =>
      signManifestString('hello', {
        keyId: 'test',
        certificateChainForResponse: [],
        certificateForPrivateKey: '',
        privateKey: mockSelfSigned.privateKey,
        scopeKey: null,
      })
    ).toThrow();
  });
});
