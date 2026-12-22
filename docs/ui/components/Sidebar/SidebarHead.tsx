import { Link, mergeClasses } from '@expo/styleguide';
import { Stars02DuotoneIcon } from '@expo/styleguide-icons/duotone/Stars02DuotoneIcon';
import { ArrowLeftIcon } from '@expo/styleguide-icons/outline/ArrowLeftIcon';
import { useIntl } from 'react-intl';

import { shouldShowFeaturePreviewLink } from '~/constants/FeatureFlags.cjs';
import { Search } from '~/ui/components/Search';
import { SidebarSingleEntry } from '~/ui/components/Sidebar/SidebarSingleEntry';

import { ApiVersionSelect } from './ApiVersionSelect';
import { MAIN_SECTIONS, localizeSectionHref } from './mainSections';

type SidebarHeadProps = {
  sidebarActiveGroup: string;
};

export const SidebarHead = ({ sidebarActiveGroup }: SidebarHeadProps) => {
  const intl = useIntl();
  const isPreviewVisible = shouldShowFeaturePreviewLink();
  const sections = MAIN_SECTIONS.map(section => ({
    ...section,
    href: localizeSectionHref(section.href, intl.locale),
    label: intl.formatMessage({ id: section.messageId }),
  }));
  const mainSection = sections.find(section => section.group === sidebarActiveGroup)?.label;

  if (sidebarActiveGroup === 'archive') {
    return (
      <div className="flex flex-col gap-0.5 border-b border-default bg-default p-1.5">
        <Link
          unstyled
          href="/"
          className="flex items-center gap-3 rounded-lg p-2.5 text-secondary hocus:bg-element">
          <ArrowLeftIcon aria-hidden="true" className="text-icon-secondary" />
          Back
        </Link>
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-col gap-0.5 border-b border-default bg-default p-4 compact-height:pb-3">
        <Search mainSection={mainSection} />
        <div
          className={mergeClasses(
            'contents',
            'compact-height:grid compact-height:grid-cols-5 compact-height:gap-1',
            isPreviewVisible && 'compact-height:grid-cols-6'
          )}>
          {sections.map(({ group, href, label, Icon }) => (
            <SidebarSingleEntry
              key={group}
              href={href}
              title={label}
              Icon={Icon}
              isActive={sidebarActiveGroup === group}
              allowCompactDisplay
              mainSection={label}
            />
          ))}
          {isPreviewVisible && (
            <SidebarSingleEntry
              href="/feature-preview/"
              title="Feature preview"
              Icon={Stars02DuotoneIcon}
              isActive={sidebarActiveGroup === 'featurePreview' || sidebarActiveGroup === 'preview'}
              allowCompactDisplay
            />
          )}
        </div>
      </div>
      <ApiVersionSelect />
    </>
  );
};
