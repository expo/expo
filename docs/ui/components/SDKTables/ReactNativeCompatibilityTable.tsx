import { TooltipContent, TooltipRoot, TooltipTrigger } from '@expo/styleguide';
import { InfoCircleDuotoneIcon } from '@expo/styleguide-icons/duotone/InfoCircleDuotoneIcon';
import { useState } from 'react';

import { usePageApiVersion } from '~/providers/page-api-version';
import versions from '~/public/static/constants/versions.json' with { type: 'json' };
import { TableHead, Row, Cell, Table, HeaderCell } from '~/ui/components/Table';
import { FOOTNOTE } from '~/ui/components/Text';

import { getThreeVersions } from './utils';

const { LATEST_VERSION } = versions;

export const ReactNativeCompatibilityTable = () => {
  const { version } = usePageApiVersion();
  const resolvedVersion =
    version === 'latest' || version === 'unversioned' ? LATEST_VERSION : version;
  const versionsToShow = getThreeVersions(resolvedVersion);
  const [isTooltipOpen, setIsTooltipOpen] = useState(false);

  return (
    <Table>
      <TableHead>
        <Row>
          <HeaderCell>Expo SDK version</HeaderCell>
          <HeaderCell>React Native version</HeaderCell>
          <HeaderCell>React version</HeaderCell>
          <HeaderCell>React Native Web version</HeaderCell>
          <HeaderCell>React Native TV version</HeaderCell>
          <HeaderCell>
            <div className="flex items-center gap-1.5">
              <span>Minimum Node.js version</span>
              <TooltipRoot open={isTooltipOpen} onOpenChange={setIsTooltipOpen} delayDuration={100}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label="More information about minimum Node.js version"
                    onClick={() => {
                      setIsTooltipOpen(!isTooltipOpen);
                    }}
                    className="inline-flex items-center justify-center rounded-full p-1 text-icon-secondary hover:text-icon-default focus:ring-2 focus:ring-link focus:ring-offset-1 focus:outline-none active:text-icon-default">
                    <InfoCircleDuotoneIcon aria-hidden="true" className="icon-xs" />
                  </button>
                </TooltipTrigger>
                <TooltipContent
                  side="top"
                  sideOffset={8}
                  collisionPadding={{ left: 16, right: 16 }}>
                  <FOOTNOTE>
                    This is the minimum recommended Node.js version, and it corresponds with the
                    active LTS at the time of the SDK release. The Expo SDK is not strictly
                    compatible only with this version, but you should use the specified version or
                    higher.
                  </FOOTNOTE>
                </TooltipContent>
              </TooltipRoot>
            </div>
          </HeaderCell>
        </Row>
      </TableHead>
      <tbody>
        {versionsToShow.map(version => (
          <Row key={version.sdk}>
            <Cell>{version.sdk}</Cell>
            <Cell>{version['react-native']}</Cell>
            <Cell>{version['react']}</Cell>
            <Cell>{version['react-native-web']}</Cell>
            <Cell>{version['react-native-tvos']}</Cell>
            <Cell>{version['node']}</Cell>
          </Row>
        ))}
      </tbody>
    </Table>
  );
};
