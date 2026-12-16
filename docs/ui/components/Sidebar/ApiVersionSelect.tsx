import { mergeClasses } from '@expo/styleguide';
import { Beaker02Icon } from '@expo/styleguide-icons/outline/Beaker02Icon';

import { versionToText } from '~/common/utilities';
import { usePageApiVersion } from '~/providers/page-api-version';
import versions from '~/public/static/constants/versions.json' with { type: 'json' };
import { Select } from '~/ui/components/Select';
import { A, FOOTNOTE } from '~/ui/components/Text';

const { VERSIONS } = versions;

export function ApiVersionSelect() {
  const { version, hasVersion, setVersion } = usePageApiVersion();

  if (!hasVersion) {
    return null;
  }

  return (
    <div
      className={mergeClasses(
        'flex flex-col gap-1 px-4 pt-3 pb-4 max-lg:border-b max-lg:border-b-default max-lg:bg-default',
        'lg:px-0 lg:pb-0',
        'max-lg:sticky max-lg:top-0 max-lg:z-10'
      )}>
      <FOOTNOTE theme="secondary">Reference version</FOOTNOTE>
      <Select
        id="api-version-select"
        className="min-w-full"
        value={version}
        onValueChange={setVersion}
        options={VERSIONS.map(version => ({
          id: version,
          label: versionToText(version),
          Icon: version === 'unversioned' ? Beaker02Icon : undefined,
        }))}
        optionsLabel="Reference version"
        ariaLabel="Reference version selector"
      />
      {/* Changing versions is a JS only mechanism. To help crawlers find other versions, we add hidden links. */}
      {VERSIONS.map(version => (
        <A className="hidden" key={version} href={`/versions/${version}`} />
      ))}
    </div>
  );
}
