import type { ExpoConfig } from 'expo/config';

export const ML_DSA_87_PODFILE_PROPERTY = 'expo.updates.useMLDSA87';

export function usesMLDSA87CodeSigning(config: Pick<ExpoConfig, 'updates'>): boolean {
  // The app config types of an older `expo` package may not list this algorithm.
  const alg: string | undefined = config.updates?.codeSigningMetadata?.alg;
  return alg === 'ml-dsa-87';
}

// Leave the deployment target check to the build system. Other mods can still change it.
export function setMLDSA87CodeSigningPodfileProperty(
  config: Pick<ExpoConfig, 'updates'>,
  properties: Record<string, string>
): Record<string, string> {
  if (usesMLDSA87CodeSigning(config)) {
    properties[ML_DSA_87_PODFILE_PROPERTY] = 'true';
  } else {
    delete properties[ML_DSA_87_PODFILE_PROPERTY];
  }
  return properties;
}
