import { Button, mergeClasses } from '@expo/styleguide';
import { SearchMdIcon } from '@expo/styleguide-icons/outline/SearchMdIcon';
import type { SharedAskAiEntry } from '@expo/styleguide-search-ui';
import { CommandMenuTrigger, useCommandMenuShortcut } from '@expo/styleguide-search-ui/trigger';
import { lazy, ReactNode, Suspense, useEffect, useState } from 'react';

import { usePageApiVersion } from '~/providers/page-api-version';
import versions from '~/public/static/constants/versions.json' with { type: 'json' };

import { entries } from './expoEntries';

const CommandMenu = lazy(() =>
  import('@expo/styleguide-search-ui').then(m => ({ default: m.CommandMenu }))
);

type SearchProps = {
  mainSection?: string;
  // Shows an icon button in place of the search field, for the collapsed sidebar.
  isCompact?: boolean;
};

const { LATEST_VERSION } = versions;
const isDev = process.env.NODE_ENV === 'development';

export const Search = ({ mainSection, isCompact = false }: SearchProps) => {
  const { version } = usePageApiVersion();
  const [open, setOpen] = useState(false);
  const [expoDashboardItems, setExpoDashboardItems] = useState<ReactNode[]>([]);
  const [sharedAiEntry, setSharedAiEntry] = useState<SharedAskAiEntry | null>(null);
  const [hasOpened, setHasOpened] = useState(false);

  if (open && !hasOpened) {
    setHasOpened(true);
  }

  useCommandMenuShortcut(setOpen, { enabled: !hasOpened });

  useEffect(() => {
    // Cheap literal pre-check so anchor hashes never trigger loading the search bundle.
    if (!window.location.hash.startsWith('#ask-share=')) {
      return;
    }
    let cancelled = false;
    void import('@expo/styleguide-search-ui').then(
      async ({ decodeAskAiShare, parseAskAiShareHash }) => {
        const encoded = parseAskAiShareHash(window.location.hash);
        const entry = encoded ? await decodeAskAiShare(encoded) : null;
        if (entry && !cancelled) {
          setSharedAiEntry(entry);
          setOpen(true);
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, []);

  async function getExpoItemsAsync(query: string) {
    const filteredEntries = entries.filter(entry =>
      entry.label.toLowerCase().includes(query.toLowerCase())
    );
    const { ExpoDashboardItem } = await import('./ExpoDashboardItem');
    setExpoDashboardItems(
      filteredEntries.map(item => <ExpoDashboardItem item={item} query={query} key={item.url} />)
    );
  }

  return (
    <>
      {hasOpened && (
        <Suspense>
          <CommandMenu
            open={open}
            setOpen={setOpen}
            sharedAiEntry={sharedAiEntry}
            config={{
              docsVersion: version,
              docsTransformUrl: transformDocsUrl,
              ...(mainSection && { docsSectionContext: { mainSection } }),
            }}
            customSections={[
              {
                heading: 'Expo dashboard',
                items: expoDashboardItems,
                getItemsAsync: getExpoItemsAsync,
                sectionIndex: Number.MAX_SAFE_INTEGER,
              },
            ]}
          />
        </Suspense>
      )}
      {isCompact ? (
        <Button
          type="button"
          theme="quaternary"
          size="xs"
          className={mergeClasses(
            'inline-flex size-8 items-center justify-center rounded-lg p-0! text-icon-secondary',
            'hover:bg-element focus-visible:ring-2 focus-visible:ring-palette-blue9 focus-visible:outline-none'
          )}
          aria-label="Search"
          title="Search"
          onClick={() => {
            setOpen(true);
          }}>
          <SearchMdIcon aria-hidden="true" className="icon-sm" />
        </Button>
      ) : (
        <CommandMenuTrigger
          setOpen={setOpen}
          className="w-full rounded-full hocus:bg-element hocus:dark:bg-subtle"
        />
      )}
    </>
  );
};

function transformDocsUrl(url: string) {
  if (url.includes(LATEST_VERSION)) {
    url = url.replace(LATEST_VERSION, 'latest');
  }
  if (isDev) {
    url = url.replace('https://docs.expo.dev/', 'http://localhost:3002/');
  }

  return url;
}
