import type { NativeScope } from 'noxcturnal';

export function isPlatformBinding(scope: NativeScope): boolean {
  const binding = scope.getBinding('Platform');
  if (!binding || binding.global) return true;
  if (binding.importKind !== 'value') return false;
  const owner = binding.path;
  return (
    owner?.is('ImportSpecifier') === true ||
    owner?.is('ImportDefaultSpecifier') === true ||
    owner?.is('ImportNamespaceSpecifier') === true
  );
}
