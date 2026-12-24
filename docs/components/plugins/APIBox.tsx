import { mergeClasses } from '@expo/styleguide';
import type { PropsWithChildren } from 'react';

import { CodeHeading } from '~/components/plugins/api/APISectionUtils';
import { APISectionPlatformTags } from '~/components/plugins/api/components/APISectionPlatformTags';
import {
  STYLES_APIBOX,
  STYLES_APIBOX_NESTED,
  STYLES_APIBOX_WRAPPER,
} from '~/components/plugins/api/styles';
import { PlatformName } from '~/types/common';
import { MONOSPACE } from '~/ui/components/Text';

export type APIBoxProps = PropsWithChildren<{
  header?: string;
  platforms?: PlatformName[];
  className?: string;
  headerNestingLevel?: number;
}>;

export const APIBox = ({
  header,
  platforms,
  children,
  className,
  headerNestingLevel = 3,
}: APIBoxProps) => {
  return (
    <div
      className={mergeClasses(
        STYLES_APIBOX,
        STYLES_APIBOX_WRAPPER,
        headerNestingLevel > 3 && STYLES_APIBOX_NESTED,
        headerNestingLevel > 3 && 'rounded-lg',
        className,
        'pb-4! [&>*:last-child]:mb-1!'
      )}>
      {header && (
        <CodeHeading baseNestingLevel={headerNestingLevel} tags={platforms}>
          <MONOSPACE weight="medium" className="wrap-anywhere">
            {header}
          </MONOSPACE>
        </CodeHeading>
      )}
      {platforms && <APISectionPlatformTags prefix="Only for:" userProvidedPlatforms={platforms} />}
      {children}
    </div>
  );
};
