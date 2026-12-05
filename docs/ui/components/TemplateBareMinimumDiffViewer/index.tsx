import { mergeClasses } from '@expo/styleguide';
import { useRouter } from 'next/compat/router';
import { useEffect } from 'react';

import versions from '~/public/static/constants/versions.json' with { type: 'json' };
import diffInfo from '~/public/static/diffs/template-bare-minimum/diffInfo.json' with { type: 'json' };
import { DiffBlock } from '~/ui/components/Snippet';
import { PermalinkedSnippetHeader } from '~/ui/components/Snippet/PermalinkedSnippetHeader';
import { P, RawH3, RawH4 } from '~/ui/components/Text';

import { NativeUpgradePromptCallout } from './NativeUpgradePromptCallout';
import { VersionSelector, BETA_MAJOR_VERSION } from './VersionSelector';

// versions used by SDK selector. This has "unversioned" removed on production versions. The diff selectors will match that.
const { VERSIONS } = versions;

export const TemplateBareMinimumDiffViewer = () => {
  const router = useRouter();

  let bareDiffVersions = diffInfo.versions.slice();

  // default to from: last SDK, to: current SDK
  const lastTwoProductionVersions = bareDiffVersions
    .filter((d: string) => d !== 'unversioned' && d !== BETA_MAJOR_VERSION)
    .slice(-2);

  const fromVersion = router?.query.fromSdk ?? lastTwoProductionVersions[0];
  const toVersion = router?.query.toSdk ?? lastTwoProductionVersions[1];

  // Ensure that URL always contains from and to SDK version, even on first load
  // to avoid copying links that would change with new SDK versions.
  useEffect(() => {
    if (router?.isReady && (!router?.query.fromSdk || !router?.query.toSdk)) {
      void router?.push({ query: { fromSdk: fromVersion, toSdk: toVersion } });
    }
  }, [router?.query.fromSdk, router?.query.toSdk, router?.isReady]);

  // remove unversioned if this environment doesn't show it in the SDK reference
  if (!VERSIONS.includes('unversioned')) {
    bareDiffVersions = bareDiffVersions.filter((version: string) => version !== 'unversioned');
  }

  const maxVersion = bareDiffVersions.reduce((a: string, b: string) =>
    a === 'unversioned' ? 'unversioned' : a > b ? a : b
  );

  const diffName = `${fromVersion}..${toVersion}`;
  const diff = diffInfo.diffs[diffName as keyof typeof diffInfo.diffs];

  return (
    <>
      <div className={mergeClasses('grid grid-cols-2 gap-4', 'max-sm:grid-cols-1')}>
        <div>
          <RawH4 className="mt-2 max-sm:my-0!">From SDK version:</RawH4>
          <VersionSelector
            version={fromVersion as string}
            setVersion={newFromVersion =>
              router?.push({ query: { fromSdk: newFromVersion, toSdk: toVersion } })
            }
            availableVersions={bareDiffVersions.filter((version: string) => version !== maxVersion)}
          />
        </div>
        <div>
          <RawH4 className="mt-2 max-sm:my-0!">To SDK version:</RawH4>
          <VersionSelector
            version={toVersion as string}
            setVersion={newToVersion =>
              router?.push({ query: { fromSdk: fromVersion, toSdk: newToVersion } })
            }
            availableVersions={bareDiffVersions.filter((version: string) => version > fromVersion)}
          />
        </div>
      </div>
      {fromVersion !== toVersion ? (
        <>
          <RawH3>
            Native code changes from SDK {fromVersion} to {toVersion}
          </RawH3>
          {diff === '' ? (
            <P>
              No native code changes from SDK {fromVersion} to {toVersion}.
            </P>
          ) : null}
          <NativeUpgradePromptCallout
            fromVersion={fromVersion as string}
            toVersion={toVersion as string}
            diff={diff}
          />
          <DiffBlock
            key={diffName /* force re-mount on raw diff change */}
            raw={diff}
            filenameModifier={str => str.replace('templates/expo-template-bare-minimum/', '')}
            showOperation
            collapseDeletedFiles
            SnippetHeaderComponent={PermalinkedSnippetHeader}
            filenameToLinkUrl={filename =>
              `https://github.com/expo/expo/tree/sdk-${toVersion}/${filename}`
            }
          />
        </>
      ) : null}
    </>
  );
};
