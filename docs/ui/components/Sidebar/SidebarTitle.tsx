import type { ComponentType, HTMLAttributes, PropsWithChildren } from 'react';

type SidebarTitleProps = {
  Icon?: ComponentType<HTMLAttributes<SVGSVGElement>>;
  sectionName?: string;
} & PropsWithChildren;

export const SidebarTitle = ({ children, sectionName }: SidebarTitleProps) => (
  <div
    className="relative flex items-center px-3 py-2"
    {...(sectionName && { 'data-section-name': sectionName })}>
    <span
      className="font-mono text-xs leading-none font-medium tracking-[-0.5px] text-tertiary uppercase"
      data-nosnippet>
      {children}
    </span>
  </div>
);
