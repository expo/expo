export function redirectSystemPath({ path }: { path: string }) {
  return path === '/old' ? '/' : path;
}
