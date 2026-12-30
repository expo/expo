import { Link, Logo as LogoIcon, mergeClasses } from '@expo/styleguide';
import { ArrowLeftIcon } from '@expo/styleguide-icons/outline/ArrowLeftIcon';
import { Stars02Icon } from '@expo/styleguide-icons/outline/Stars02Icon';
import { type ReactNode } from 'react';
import { useIntl } from 'react-intl';

import { shouldShowFeaturePreviewLink } from '~/constants/FeatureFlags.cjs';
import { LanguageSwitcher } from '~/ui/components/Header/LanguageSwitcher';
import { Search } from '~/ui/components/Search';
import { SidebarSingleEntry } from '~/ui/components/Sidebar/SidebarSingleEntry';

import { ApiVersionSelect } from './ApiVersionSelect';
import { MAIN_SECTIONS, localizeSectionHref } from './mainSections';

type SidebarHeadProps = {
  sidebarActiveGroup: string;
  sidebarToggle?: ReactNode;
};

function SidebarBrand({
  sidebarToggle,
  subgroup,
}: {
  sidebarToggle?: ReactNode;
  subgroup?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-2 px-2 py-3 max-lg:hidden">
      <div className="flex min-w-0 items-center gap-2 text-base leading-[1.4] font-semibold">
        <Link unstyled href="https://expo.dev" className="flex decoration-0 outline-offset-1">
          <LogoIcon className="size-5 text-default" title="Expo" />
        </Link>
        <span aria-hidden="true" className="text-quaternary select-none">
          /
        </span>
        <Link unstyled href="/" className="text-default decoration-0 outline-offset-1 select-none">
          Docs
        </Link>
        {subgroup && (
          <>
            <span aria-hidden="true" className="text-quaternary select-none">
              /
            </span>
            <span className="truncate text-default select-none">{subgroup}</span>
          </>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <LanguageSwitcher />
        {sidebarToggle}
      </div>
    </div>
  );
}

export const SidebarHead = ({ sidebarActiveGroup, sidebarToggle }: SidebarHeadProps) => {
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
      <div className="flex flex-col gap-0.5 max-lg:border-b max-lg:border-default max-lg:bg-default max-lg:p-1.5">
        <SidebarBrand sidebarToggle={sidebarToggle} subgroup="Archive" />
        <Link
          unstyled
          href="/"
          className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-default hocus:bg-element">
          <ArrowLeftIcon aria-hidden="true" className="icon-sm text-icon-secondary" />
          Back
        </Link>
      </div>
    );
  }

  return (
    <>
      <div
        className={mergeClasses(
          'flex flex-col gap-0.5',
          'compact-height:pb-3 max-lg:border-b max-lg:border-default max-lg:bg-default max-lg:p-4'
        )}>
        <SidebarBrand sidebarToggle={sidebarToggle} />
        <div className="pb-4 lg:pt-2.5">
          <Search mainSection={mainSection} />
        </div>
        <div
          className={mergeClasses(
            'flex flex-col gap-0.5',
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
              Icon={Stars02Icon}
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
