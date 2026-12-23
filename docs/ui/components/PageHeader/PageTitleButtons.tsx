import { Button } from '@expo/styleguide';
import { GithubIcon } from '@expo/styleguide-icons/custom/GithubIcon';
import { NpmIcon } from '@expo/styleguide-icons/custom/NpmIcon';
import { ClockRefreshIcon } from '@expo/styleguide-icons/outline/ClockRefreshIcon';
import { Edit05Icon } from '@expo/styleguide-icons/outline/Edit05Icon';
import { useIntl } from 'react-intl';

import { usePageMetadata } from '~/providers/page-metadata';
import { githubUrl } from '~/ui/components/Footer/utils';
import { FOOTNOTE } from '~/ui/components/Text';

import { SdkPackageButton } from './SdkPackageButton';

type Props = {
  packageName?: string;
  sourceCodeUrl?: string;
};

export function PageTitleButtons({ packageName, sourceCodeUrl }: Props) {
  const { filePath } = usePageMetadata();
  const intl = useIntl();
  const showEditButton = !sourceCodeUrl && !packageName && filePath;

  return (
    <>
      {showEditButton && (
        <Button
          theme="quaternary"
          className="justify-center pr-2 pl-2.5"
          openInNewTab
          href={githubUrl(filePath)}
          aria-label="Edit content of this page on GitHub">
          <div className="flex flex-row items-center gap-2">
            <Edit05Icon aria-hidden="true" className="icon-sm text-icon-secondary" />
            <FOOTNOTE crawlable={false} theme="secondary">
              {intl.formatMessage({ id: 'editPage' })}
            </FOOTNOTE>
          </div>
        </Button>
      )}
      {(sourceCodeUrl ||
        sourceCodeUrl?.startsWith('https://github.com/expo/expo') ||
        packageName) && (
        <span className="flex items-center gap-1">
          {sourceCodeUrl && (
            <>
              <SdkPackageButton
                label="GitHub"
                Icon={GithubIcon}
                href={sourceCodeUrl}
                tooltip="View source code on GitHub"
              />
            </>
          )}
          {packageName && (
            <>
              <SdkPackageButton
                label="npm"
                Icon={NpmIcon}
                href={`https://www.npmjs.com/package/${packageName}`}
                tooltip="View library in npm registry"
              />
            </>
          )}
          {sourceCodeUrl?.startsWith('https://github.com/expo/expo') && (
            <SdkPackageButton
              label="Changelog"
              Icon={ClockRefreshIcon}
              href={`${sourceCodeUrl}/CHANGELOG.md`}
              tooltip="View library changelog on GitHub"
            />
          )}
        </span>
      )}
    </>
  );
}
