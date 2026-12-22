import * as nox from 'noxcturnal';

import { createReactNativeWebPlugin } from '../../noxcturnal/plugins/react-native-web';

it('preserves string export names when redirecting React Native exports', () => {
  const result = nox.transform(
    'export { View as "view-name", Text as "default" } from "react-native";',
    'exports.js',
    nox.defineNativePipeline({
      phases: [{ name: 'web', plugins: [createReactNativeWebPlugin(nox)] }],
    })
  );
  expect(result.status).toBe('complete');
  if (result.status !== 'complete') throw new Error('Unexpected bailout');
  expect(result.code).toContain('default as "view-name"');
  expect(result.code).toContain('react-native-web/dist/exports/View');
});
