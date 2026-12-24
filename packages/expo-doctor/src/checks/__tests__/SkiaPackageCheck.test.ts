import { SkiaPackageCheck } from '../SkiaPackageCheck';

const params = (dependencies: Record<string, string>) => ({
  projectRoot: '/path/to/project',
  exp: { name: 'name', slug: 'slug', sdkVersion: '59.0.0' },
  pkg: { dependencies },
  hasUnusedStaticConfig: false,
  staticConfigPath: null,
  dynamicConfigPath: null,
});

describe('SkiaPackageCheck', () => {
  it('passes when the project uses react-native-skia', async () => {
    const result = await new SkiaPackageCheck().runAsync(params({ 'react-native-skia': '2.15.7' }));
    expect(result.isSuccessful).toBe(true);
    expect(result.issues).toHaveLength(0);
  });

  it('fails when the project uses @shopify/react-native-skia', async () => {
    const result = await new SkiaPackageCheck().runAsync(
      params({ '@shopify/react-native-skia': '2.14.0' })
    );
    expect(result.isSuccessful).toBe(false);
    expect(result.advice[0]).toContain('npx expo install react-native-skia');
  });
});
