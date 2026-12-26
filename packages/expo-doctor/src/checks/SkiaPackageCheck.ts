import { DoctorCheck, DoctorCheckParams, DoctorCheckResult } from './checks.types';

const OLD_NAME = '@shopify/react-native-skia';
const NEW_NAME = 'react-native-skia';

export class SkiaPackageCheck implements DoctorCheck {
  description = `Check that the project uses ${NEW_NAME} and not ${OLD_NAME}`;

  sdkVersionRange = '>=59.0.0';

  async runAsync({ pkg }: DoctorCheckParams): Promise<DoctorCheckResult> {
    const usesOldName = !!(pkg.dependencies?.[OLD_NAME] ?? pkg.devDependencies?.[OLD_NAME]);
    return {
      isSuccessful: !usesOldName,
      issues: usesOldName
        ? [
            `The package "${OLD_NAME}" moved to "${NEW_NAME}". New versions are published only as "${NEW_NAME}".`,
          ]
        : [],
      advice: usesOldName
        ? [
            `Uninstall "${OLD_NAME}", run \`npx expo install ${NEW_NAME}\`, and replace "${OLD_NAME}" with "${NEW_NAME}" in your imports. Do not install both packages, because they contain the same native code.`,
          ]
        : [],
    };
  }
}
