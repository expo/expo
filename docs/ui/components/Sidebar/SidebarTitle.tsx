import type { ComponentType, HTMLAttributes, PropsWithChildren } from 'react';

import { NavigationRoute } from '~/types/common';

import { SidebarBadges } from './SidebarBadges';

type SidebarTitleProps = {
  Icon?: ComponentType<HTMLAttributes<SVGSVGElement>>;
  sectionName?: string;
  info?: NavigationRoute;
} & PropsWithChildren;

export const SidebarTitle = ({ children, sectionName, info }: SidebarTitleProps) => (
  <div
    className="relative flex items-center px-3 py-2"
    {...(sectionName && { 'data-section-name': sectionName })}>
    <span
      className="font-mono text-xs leading-none font-medium tracking-[-0.5px] text-tertiary uppercase"
      data-nosnippet>
      {children}
    </span>
    {info && <SidebarBadges info={info} className="ml-2" />}
  </div>
);
