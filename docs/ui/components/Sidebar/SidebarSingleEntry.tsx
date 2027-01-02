import { Link, mergeClasses, TooltipContent, TooltipRoot, TooltipTrigger } from '@expo/styleguide';
import { ArrowUpRightIcon } from '@expo/styleguide-icons/outline/ArrowUpRightIcon';
import type { ComponentType, HTMLAttributes } from 'react';

type SidebarSingleEntryProps = {
  href: string;
  title: string;
  Icon: ComponentType<HTMLAttributes<SVGSVGElement>>;
  isActive?: boolean;
  isExternal?: boolean;
  secondary?: boolean;
  shouldLeakReferrer?: boolean;
  allowCompactDisplay?: boolean;
  mainSection?: string;
};

export const SidebarSingleEntry = ({
  href,
  title,
  Icon,
  isActive = false,
  isExternal = false,
  secondary = false,
  shouldLeakReferrer = false,
  allowCompactDisplay = false,
  mainSection,
}: SidebarSingleEntryProps) => {
  return (
    <TooltipRoot delayDuration={500} disableHoverableContent>
      <TooltipTrigger asChild>
        <Link
          unstyled
          href={href}
          className={mergeClasses(
            'flex min-h-9 items-center gap-2 rounded-lg px-3 py-2 text-sm leading-[1.4]! font-medium text-default',
            'hocus:bg-element',
            'focus-visible:relative focus-visible:z-10',
            allowCompactDisplay && 'compact-height:justify-center compact-height:bg-subtle',
            secondary && 'text-sm',
            isActive && 'bg-selected! text-default hocus:bg-selected! hocus:text-default'
          )}
          {...(shouldLeakReferrer && {
            target: '_blank',
            referrerPolicy: 'origin',
          })}
          {...(isActive && mainSection && { 'data-main-section': mainSection })}>
          <Icon
            aria-hidden="true"
            className={mergeClasses(
              'shrink-0',
              secondary ? 'icon-xs' : 'icon-sm',
              isActive ? 'text-icon-default' : 'text-icon-secondary'
            )}
          />
          <span className={mergeClasses(allowCompactDisplay && 'compact-height:hidden')}>
            {title}
          </span>
          {isExternal && (
            <ArrowUpRightIcon aria-hidden="true" className="ml-auto icon-sm text-icon-secondary" />
          )}
        </Link>
      </TooltipTrigger>
      <TooltipContent
        side="bottom"
        className={mergeClasses('hidden', allowCompactDisplay && 'compact-height:block')}>
        <span className="text-xs text-secondary">{title}</span>
      </TooltipContent>
    </TooltipRoot>
  );
};
