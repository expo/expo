import type { PluginConfigType } from '../pluginConfig';
import { validateConfig, resolveConfigValue } from '../pluginConfig';

describe(validateConfig, () => {
  it('should throw error from invalid config type', () => {
    expect(() => {
      validateConfig(undefined);
    }).toThrow();
    expect(() => {
      validateConfig(null);
    }).toThrow();
    expect(() => {
      validateConfig('foo');
    }).toThrow();
    expect(() => {
      validateConfig({ android: { compileSdkVersion: 'aString' } });
    }).toThrow();
  });

  it('should throw error from unsupported android versions', () => {
    expect(() =>
      validateConfig({ android: { minSdkVersion: 14 } })
    ).toThrowErrorMatchingInlineSnapshot(
      `"\`android.minSdkVersion\` needs to be at least version 21."`
    );
    expect(() =>
      validateConfig({ android: { compileSdkVersion: 14 } })
    ).toThrowErrorMatchingInlineSnapshot(
      `"\`android.compileSdkVersion\` needs to be at least version 31."`
    );
    expect(() =>
      validateConfig({ android: { targetSdkVersion: 14 } })
    ).toThrowErrorMatchingInlineSnapshot(
      `"\`android.targetSdkVersion\` needs to be at least version 31."`
    );
    expect(() =>
      validateConfig({ android: { kotlinVersion: '2.3.20' } })
    ).toThrowErrorMatchingInlineSnapshot(
      `"\`android.kotlinVersion\` needs to be at least version 2.3.21."`
    );
    expect(() =>
      validateConfig({ ios: { deploymentTarget: '9.0' } })
    ).toThrowErrorMatchingInlineSnapshot(
      `"\`ios.deploymentTarget\` needs to be at least version 16.4."`
    );
  });

  it('should use `enableShrinkResourcesInReleaseBuilds` with `enableProguardInReleaseBuilds`', () => {
    expect(() =>
      validateConfig({ android: { enableShrinkResourcesInReleaseBuilds: true } })
    ).toThrow();

    expect(() =>
      validateConfig({
        android: {
          enableShrinkResourcesInReleaseBuilds: true,
          enableProguardInReleaseBuilds: true,
        },
      })
    ).not.toThrow();

    expect(() =>
      validateConfig({
        android: {
          enableShrinkResourcesInReleaseBuilds: true,
          enableProguardInReleaseBuilds: false,
        },
      })
    ).toThrow();
  });

  it('should use `enableShrinkResourcesInReleaseBuilds` with `enableMinifyInReleaseBuilds`', () => {
    expect(() =>
      validateConfig({ android: { enableShrinkResourcesInReleaseBuilds: true } })
    ).toThrow();

    expect(() =>
      validateConfig({
        android: {
          enableShrinkResourcesInReleaseBuilds: true,
          enableMinifyInReleaseBuilds: true,
        },
      })
    ).not.toThrow();

    expect(() =>
      validateConfig({
        android: {
          enableShrinkResourcesInReleaseBuilds: true,
          enableMinifyInReleaseBuilds: false,
        },
      })
    ).toThrow();
  });

  it('should validate android.enablePngCrunchInReleaseBuilds', () => {
    expect(() =>
      validateConfig({
        android: {
          enablePngCrunchInReleaseBuilds: true,
        },
      })
    ).not.toThrow();

    expect(() =>
      validateConfig({
        android: {
          enablePngCrunchInReleaseBuilds: false,
        },
      })
    ).not.toThrow();
  });

  it('should validate Android image format support properties', () => {
    expect(() =>
      validateConfig({
        android: {
          gifEnabled: false,
          webpEnabled: false,
          webpAnimated: true,
        },
      })
    ).not.toThrow();

    expect(() => validateConfig({ android: { gifEnabled: 'yes' as any } })).toThrow();
    expect(() => validateConfig({ android: { webpEnabled: 'yes' as any } })).toThrow();
    expect(() => validateConfig({ android: { webpAnimated: 'yes' as any } })).toThrow();
  });

  it('should validate ios.extraPods', () => {
    expect(() => {
      validateConfig({ ios: { extraPods: [{ name: 'Protobuf' }] } });
    }).not.toThrow();

    expect(() => {
      validateConfig({ ios: { extraPods: [{ name: 'Protobuf', version: '~> 0.1.2' }] } });
    }).not.toThrow();

    expect(() => {
      validateConfig({ ios: { extraPods: [{}] } });
    }).toThrow();
  });

  it('should validate ios.swiftPackages', () => {
    const swiftPackage = {
      url: 'https://github.com/apple/swift-collections.git',
      version: '1.1.4',
      products: ['Collections', 'DequeModule'],
    };
    expect(() => {
      validateConfig({ ios: { swiftPackages: [swiftPackage] } });
    }).not.toThrow();
    expect(() => {
      validateConfig({ ios: { swiftPackages: [{ ...swiftPackage, version: '2.0.0-beta.1+42' }] } });
    }).not.toThrow();

    for (const version of ['^1.2.0', '~> 1.2.0', '1.2', 'main']) {
      expect(() => {
        validateConfig({ ios: { swiftPackages: [{ ...swiftPackage, version }] } });
      }).toThrow(
        `\`ios.swiftPackages[0].version\` is "${version}", which is not an exact version. React Native pins each Swift package to one exact version. Use an exact version such as "1.2.3".`
      );
    }
    const { products: _, ...withoutProducts } = swiftPackage;
    expect(() => {
      validateConfig({ ios: { swiftPackages: [withoutProducts] } });
    }).toThrow();
    expect(() => {
      validateConfig({ ios: { swiftPackages: [{ ...swiftPackage, products: [] }] } });
    }).toThrow(
      '`ios.swiftPackages[0].products` is empty. React Native links only the listed products into the app, so the package would add nothing. List at least one product the package declares, such as "Collections".'
    );
    expect(() => {
      validateConfig({ ios: { swiftPackages: [{ ...swiftPackage, products: [''] }] } });
    }).toThrow(
      '`ios.swiftPackages[0].products[0]` is empty or contains a double quote, a backslash or a control character.'
    );
    expect(() => {
      validateConfig({ ios: { swiftPackages: [{ ...swiftPackage, url: '' }] } });
    }).toThrow();
    expect(() => {
      validateConfig({ ios: { swiftPackages: [{ ...swiftPackage, branch: 'main' }] } });
    }).toThrow();
  });

  it('should accept only an exact SemVer version in ios.swiftPackages', () => {
    const withVersion = (version: string) => ({
      ios: {
        swiftPackages: [
          { url: 'https://github.com/apple/swift-collections.git', version, products: ['A'] },
        ],
      },
    });
    for (const version of ['1.2.3', '1.2.3-beta.1', '1.2.3+build.5', '0.0.0-0a.b-c']) {
      expect(() => validateConfig(withVersion(version))).not.toThrow();
    }
    for (const version of ['01.2.3', '1.02.3', '1.2.3-01', '1.2.3-beta..1', '1.2.3-', '1.2.3+']) {
      expect(() => validateConfig(withVersion(version))).toThrow();
    }
  });

  it('should explain a missing or non-string version in ios.swiftPackages', () => {
    for (const version of [undefined, 1.2]) {
      expect(() =>
        validateConfig({
          ios: {
            swiftPackages: [
              { url: 'https://github.com/apple/swift-collections.git', version, products: ['A'] },
            ],
          },
        })
      ).toThrow(
        '`ios.swiftPackages[0].version` is missing or is not a string. React Native pins each Swift package to one exact version. Use an exact version such as "1.2.3".'
      );
    }
  });

  it('should accept only a URL or a Git SSH address as the url in ios.swiftPackages', () => {
    const withUrl = (url: string) => ({
      ios: { swiftPackages: [{ url, version: '1.2.3', products: ['Kit'] }] },
    });
    for (const url of [
      'https://github.com/acme/Kit.git',
      'ssh://git@github.com/acme/Kit.git',
      'git@github.com:acme/Kit.git',
    ]) {
      expect(() => validateConfig(withUrl(url))).not.toThrow();
    }
    for (const url of ['https://[broken/Kit.git', 'github.com/acme/Kit.git']) {
      expect(() => validateConfig(withUrl(url))).toThrow(
        `\`ios.swiftPackages[0].url\` is "${url}", which is neither a URL nor a Git SSH address. Swift Package Manager fetches each package from its URL. Use a URL such as "https://github.com/owner/repo.git" or a Git SSH address such as "git@github.com:owner/repo.git".`
      );
    }
  });

  it('should accept a Git SSH address without a user as the url in ios.swiftPackages, but not a local path', () => {
    const withUrl = (url: string) => ({
      ios: { swiftPackages: [{ url, version: '1.2.3', products: ['Kit'] }] },
    });
    for (const url of ['192.0.2.1:org/Kit.git', 'host:org/Kit.git']) {
      expect(() => validateConfig(withUrl(url))).not.toThrow();
    }
    for (const url of ['/vendor/Kit.git', '/vendor/a:b/Kit.git']) {
      expect(() => validateConfig(withUrl(url))).toThrow(
        `\`ios.swiftPackages[0].url\` is "${url}", which is neither a URL nor a Git SSH address.`
      );
    }
  });

  it.each([
    [
      'https://127.0.0.1/Kit With Spaces.git',
      'which contains whitespace. Swift Package Manager fetches each package from its URL, and a URL cannot contain whitespace. Remove the whitespace, or encode each space as "%20".',
    ],
    [
      'https://example.com//',
      'which ends without a package name. Swift Package Manager names each package by the last component of its URL. End the URL with the repository name, such as "https://github.com/owner/repo.git".',
    ],
    ['https://github.com/acme/.git', 'which ends without a package name.'],
  ])('should reject the url %s in ios.swiftPackages', (url, problem) => {
    expect(() =>
      validateConfig({ ios: { swiftPackages: [{ url, version: '1.2.3', products: ['Kit'] }] } })
    ).toThrow(`\`ios.swiftPackages[0].url\` is "${url}", ${problem}`);
  });

  it('should reject characters in ios.swiftPackages that Package.swift cannot hold unescaped', () => {
    const withPackage = (url: string, product: string) => ({
      ios: { swiftPackages: [{ url, version: '1.2.3', products: [product] }] },
    });
    const url = 'https://github.com/apple/swift-collections.git';
    for (const unsafe of ['"', '\\', '\n', '\u0000', '\u007f']) {
      expect(() => validateConfig(withPackage(`${url}${unsafe}`, 'Collections'))).toThrow(
        '`ios.swiftPackages[0].url` contains a double quote, a backslash or a control character. React Native writes the URL into Package.swift without escaping it. Use a URL without these characters.'
      );
      expect(() => validateConfig(withPackage(url, `Collections${unsafe}`))).toThrow(
        '`ios.swiftPackages[0].products[0]` is empty or contains a double quote, a backslash or a control character. React Native writes each product name into Package.swift without escaping it. Use the name of a product the package declares, such as "Collections".'
      );
    }
  });

  it('should validate ios.enableSceneSupport', () => {
    expect(() => {
      validateConfig({ ios: { enableSceneSupport: true } });
    }).not.toThrow();
    expect(() => {
      validateConfig({ ios: { enableSceneSupport: false } });
    }).not.toThrow();
    expect(() => {
      validateConfig({ ios: { enableSceneSupport: 'yes' } });
    }).toThrow();
  });

  it('should validate ios.forceStaticLinking', () => {
    expect(() => {
      validateConfig({ ios: {} });
    }).not.toThrow();

    expect(() => {
      validateConfig({ ios: { forceStaticLinking: ['SomePod'] } });
    }).not.toThrow();

    expect(() => {
      validateConfig({ ios: { forceStaticLinking: [] } });
    }).not.toThrow();

    expect(() => {
      validateConfig({ ios: { forceStaticLinking: ['SomePod', 'AnotherPod'] } });
    }).not.toThrow();

    expect(() => {
      validateConfig({ ios: { forceStaticLinking: [123] as any } });
    }).toThrow();

    expect(() => {
      validateConfig({ ios: { forceStaticLinking: 'SomePod' as any } });
    }).toThrow();
  });

  it('should validate android.extraMavenRepos', () => {
    expect(() => {
      validateConfig({
        android: {
          extraMavenRepos: [
            {
              url: 'https://foo.com/maven-repos',
              credentials: { username: 'user', password: 'password' },
              authentication: 'basic',
            },
          ],
        },
      });
    }).not.toThrow();

    expect(() => {
      validateConfig({
        android: {
          extraMavenRepos: [
            {
              url: 'https://foo.com/maven-repos',
              credentials: { username: 'user', password: 'password' },
              authentication: 'basic',
            },
            {
              url: 'https://bar.com/maven-repos',
              credentials: { username: 'user', password: 'password' },
              authentication: 'basic',
            },
          ],
        },
      });
    }).not.toThrow();

    expect(() => {
      validateConfig({
        android: {
          extraMavenRepos: [
            {
              url: 'https://foo.com/maven-repos',
              credentials: { username: 'user' },
              authentication: 'basic',
            },
          ],
        },
      });
    }).toThrow();

    // Maintain backwards compatibility
    expect(() => {
      validateConfig({
        android: {
          extraMavenRepos: ['https://foo.com/maven-repos'],
        },
      });
    }).not.toThrow();

    // Allow mix and match of old and new format
    expect(() => {
      validateConfig({
        android: {
          extraMavenRepos: ['https://foo.com/maven-repos', { url: 'https://bar.com/maven-repos' }],
        },
      });
    }).not.toThrow();

    // Empty array is allowed
    expect(() => {
      validateConfig({
        android: {
          extraMavenRepos: [],
        },
      });
    }).not.toThrow();
  });
});

describe('shared config resolution', () => {
  it('should validate top-level buildReactNativeFromSource', () => {
    expect(() => validateConfig({ buildReactNativeFromSource: true })).not.toThrow();
  });

  it('should validate top-level reactNativeReleaseLevel', () => {
    expect(() => validateConfig({ reactNativeReleaseLevel: 'canary' })).not.toThrow();
  });

  it('should validate combined top-level and platform-specific config', () => {
    expect(() =>
      validateConfig({
        buildReactNativeFromSource: true,
        reactNativeReleaseLevel: 'experimental',
        android: {
          minSdkVersion: 24,
        },
        ios: {
          deploymentTarget: '16.4',
        },
      })
    ).not.toThrow();
  });
});

describe(resolveConfigValue, () => {
  describe('buildReactNativeFromSource resolution', () => {
    it('returns top-level value when platform-specific not set', () => {
      const config: PluginConfigType = { buildReactNativeFromSource: true };
      expect(resolveConfigValue(config, 'android', 'buildReactNativeFromSource')).toBe(true);
      expect(resolveConfigValue(config, 'ios', 'buildReactNativeFromSource')).toBe(true);
    });

    it('allows per-platform override', () => {
      const config: PluginConfigType = {
        buildReactNativeFromSource: true,
        ios: { buildReactNativeFromSource: false },
      };
      expect(resolveConfigValue(config, 'android', 'buildReactNativeFromSource')).toBe(true);
      expect(resolveConfigValue(config, 'ios', 'buildReactNativeFromSource')).toBe(false);
    });
  });

  describe('reactNativeReleaseLevel resolution', () => {
    it('returns top-level value when platform-specific not set', () => {
      const config: PluginConfigType = { reactNativeReleaseLevel: 'canary' };
      expect(resolveConfigValue(config, 'android', 'reactNativeReleaseLevel')).toBe('canary');
      expect(resolveConfigValue(config, 'ios', 'reactNativeReleaseLevel')).toBe('canary');
    });

    it('allows per-platform override', () => {
      const config: PluginConfigType = {
        reactNativeReleaseLevel: 'stable',
        android: { reactNativeReleaseLevel: 'experimental' },
      };
      expect(resolveConfigValue(config, 'android', 'reactNativeReleaseLevel')).toBe('experimental');
      expect(resolveConfigValue(config, 'ios', 'reactNativeReleaseLevel')).toBe('stable');
    });
  });
});
