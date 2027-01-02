import type { PropsWithChildren, ComponentType } from 'react';

import { NavigationType, NavigationRoute } from '~/types/common';

import { SidebarGroup } from './SidebarGroup';
import { SidebarSection } from './SidebarSection';
import { SidebarNodeProps } from './types';

type SidebarProps = PropsWithChildren<{
  routes?: NavigationRoute[];
}>;

export const Sidebar = ({ routes = [] }: SidebarProps) => {
  const renderTypes: Record<NavigationType, ComponentType<SidebarNodeProps> | null> = {
    section: SidebarGroup,
    group: SidebarSection,
    page: null, // Pages are rendered inside groups and should not be rendered directly
  };

  return (
    <nav className="relative w-full py-4 max-lg:bg-default max-lg:px-4" data-sidebar>
      {routes.map(route => {
        if (!route) {
          return null;
        }

        const Component = renderTypes[route.type];
        return !!Component && <Component key={`${route.type}-${route.name}`} route={route} />;
      })}
    </nav>
  );
};
