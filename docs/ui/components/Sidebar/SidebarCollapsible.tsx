import { ButtonBase, mergeClasses } from '@expo/styleguide';
import { ChevronDownIcon } from '@expo/styleguide-icons/outline/ChevronDownIcon';
import { useRouter } from 'next/compat/router';
import type { PropsWithChildren } from 'react';
import { useEffect, useRef, useState } from 'react';

import { stripVersionFromPath } from '~/common/utilities';
import { NavigationRoute } from '~/types/common';

import { CALLOUT } from '../Text';

if (typeof window !== 'undefined' && !window.hasOwnProperty('sidebarState')) {
  window.sidebarState = {};
}

type Props = PropsWithChildren<{
  info: NavigationRoute;
}>;

export function SidebarCollapsible({ info, children }: Props) {
  const router = useRouter();
  const ref = useRef<HTMLButtonElement>(null);

  const isChildRouteActive = () => {
    let result = false;

    const sections = info.children;

    const isSectionActive = (section: NavigationRoute) => {
      const linkUrl = stripVersionFromPath(section.as ?? section.href);
      const pathname = stripVersionFromPath(router?.pathname);
      const asPath = stripVersionFromPath(router?.asPath);

      if (linkUrl === pathname || linkUrl === asPath) {
        result = true;
      }
    };

    const posts: NavigationRoute[] =
      sections
        ?.map(section => (section.type === 'page' ? [section] : (section?.children ?? [])))
        .flat() ?? [];

    posts.forEach(isSectionActive);
    return result;
  };

  const hasCachedState =
    typeof window !== 'undefined' && window.sidebarState[info.name] !== undefined;

  const containsActiveChild = isChildRouteActive();
  const initState = hasCachedState
    ? window.sidebarState[info.name]
    : containsActiveChild || info.expanded;

  const [isOpen, setOpen] = useState(initState);

  useEffect(() => {
    if (containsActiveChild) {
      window.sidebarState[info.name] = true;
    }
  }, []);

  const toggleIsOpen = () => {
    setOpen(prevState => !prevState);
    window.sidebarState[info.name] = !isOpen;
  };

  const customDataAttributes = {
    ...(containsActiveChild && { 'data-collapsible-active': true }),
    ...(info.type === 'group' && { 'data-group-name': info.name }),
  };

  return (
    <>
      <ButtonBase
        ref={ref}
        className={mergeClasses(
          'relative flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 transition duration-150 select-none',
          'hocus:bg-element'
        )}
        aria-expanded={isOpen ? 'true' : 'false'}
        onClick={toggleIsOpen}
        {...customDataAttributes}>
        <CALLOUT crawlable={false} weight="medium" className="text-left leading-[1.4]">
          {info.name}
        </CALLOUT>
        <ChevronDownIcon
          aria-hidden="true"
          className={mergeClasses(
            'icon-sm shrink-0 text-icon-secondary transition-transform duration-150',
            !isOpen && '-rotate-90'
          )}
        />
      </ButtonBase>
      {isOpen && (
        <div aria-hidden={!isOpen ? 'true' : 'false'} className="pl-3">
          {children}
        </div>
      )}
    </>
  );
}
