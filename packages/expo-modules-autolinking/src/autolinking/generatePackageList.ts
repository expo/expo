import { getLinkingImplementationForPlatform } from '../platforms';
import type { ModuleDescriptor, ModuleDescriptorIos, SupportedPlatform } from '../types';

interface GenerateModulesProviderParams {
  platform: SupportedPlatform;
  targetPath: string;
  targetName?: string;
  entitlementPath: string | null;
  watchedDirectories: string[];
  inlineModulesTargets: { mainTarget?: string; targets: string[] };
  appRoot: string;
  corePath?: string | null;
  /** The concrete Apple platform the target builds for. */
  targetPlatform?: SupportedPlatform;
}

/** Generates ExpoModulesProvider file listing all packages to link (Apple-only)
 */
export async function generateModulesProviderAsync(
  modules: ModuleDescriptor[],
  params: GenerateModulesProviderParams
) {
  const platformLinking = getLinkingImplementationForPlatform(params.platform);
  if (!('generateModulesProviderAsync' in platformLinking)) {
    throw new Error(
      `Generating modules provider is not available for platform "${params.platform}"`
    );
  }
  await platformLinking.generateModulesProviderAsync(
    modules as ModuleDescriptorIos[],
    params.targetPath,
    params.entitlementPath,
    params
  );
}
