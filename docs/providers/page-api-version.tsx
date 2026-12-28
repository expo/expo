import { useRouter } from 'next/compat/router';
import { createContext, PropsWithChildren, useCallback, useContext } from 'react';

import { pathStartsWith } from '~/common/utilities';
import navigation from '~/public/static/constants/navigation.json' with { type: 'json' };

export const PageApiVersionContext = createContext<PageApiVersionContextType>({
  /** The version selected in the URL, or the default version */
  version: 'latest',
  /** If the current URL has a version defined */
  hasVersion: false,
  /** Change the URL to the select version  */
  setVersion: newVersion => {
    throw new Error('PageApiVersionContext not found');
  },
});

export type PageApiVersionContextType = {
  version: keyof typeof navigation.reference | 'latest';
  hasVersion: boolean;
  setVersion: (newVersion: string) => void;
};

type Props = PropsWithChildren<object>;

export function PageApiVersionProvider({ children }: Props) {
  const router = useRouter();
  const version = getVersionFromPath(router?.pathname ?? '');
  const hasVersion = version !== null;

  // note(Cedric): if the page doesn't exist, the error page will handle it
  const setVersion = useCallback((newVersion: string) => {
    void router?.push(replaceVersionInPath(router.pathname, newVersion));
  }, []);

  return (
    <PageApiVersionContext.Provider
      value={{ setVersion, hasVersion, version: version ?? 'latest' }}>
      {children}
    </PageApiVersionContext.Provider>
  );
}

export function usePageApiVersion() {
  return useContext(PageApiVersionContext);
}

/**
 * Find the version within the pathname of the URL.
 * This only accepts pathname without hashes or query strings.
 */
export function getVersionFromPath(path: string): PageApiVersionContextType['version'] | null {
  return pathStartsWith('versions', path)
    ? (path.split('/', 3).pop()! as PageApiVersionContextType['version'])
    : null;
}

/**
 * Replace the version in the pathname from the URL.
 * If no version was found, the path is returned as is.
 */
export function replaceVersionInPath(path: string, newVersion: string) {
  const version = getVersionFromPath(path);
  return version ? path.replace(version, newVersion) : path;
}
