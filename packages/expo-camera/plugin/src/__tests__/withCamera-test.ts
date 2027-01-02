import type { AndroidConfig, ExpoConfig } from 'expo/config-plugins';
import { withGradleProperties } from 'expo/config-plugins';

import withCamera from '../withCamera';

jest.mock('expo/config-plugins', () => {
  const plugins = jest.requireActual('expo/config-plugins');
  return {
    ...plugins,
    withGradleProperties: jest.fn(),
    withPodfileProperties: jest.fn().mockImplementation((config) => config),
  };
});

type GradleProperties = AndroidConfig.Properties.PropertiesItem[];

function getGradleProperties(
  props: Parameters<typeof withCamera>[1],
  modResults: GradleProperties = []
): GradleProperties {
  let result: GradleProperties = modResults;
  jest.mocked(withGradleProperties).mockImplementationOnce((config, action) => {
    result = (action({ ...config, modResults } as any) as any).modResults;
    return config;
  });
  withCamera({ name: 'test', slug: 'test' } as ExpoConfig, props);
  return result;
}

describe('withCamera gradle properties', () => {
  it('sets expo.camera.document-scanner-enabled when documentScannerEnabled is false', () => {
    expect(getGradleProperties({ documentScannerEnabled: false })).toContainEqual({
      type: 'property',
      key: 'expo.camera.document-scanner-enabled',
      value: 'false',
    });
  });

  it('removes expo.camera.document-scanner-enabled by default', () => {
    const properties = getGradleProperties(undefined, [
      { type: 'property', key: 'expo.camera.document-scanner-enabled', value: 'false' },
    ]);
    expect(properties).not.toContainEqual(
      expect.objectContaining({ key: 'expo.camera.document-scanner-enabled' })
    );
  });

  it('keeps the barcode scanner property independent', () => {
    const properties = getGradleProperties({
      barcodeScannerEnabled: false,
      documentScannerEnabled: true,
    });
    expect(properties).toContainEqual({
      type: 'property',
      key: 'expo.camera.barcode-scanner-enabled',
      value: 'false',
    });
    expect(properties).not.toContainEqual(
      expect.objectContaining({ key: 'expo.camera.document-scanner-enabled' })
    );
  });
});
