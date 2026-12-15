import { mergeClasses } from '@expo/styleguide';
import { type ReactNode } from 'react';

import { A } from '~/ui/components/Text';

type Props = {
  href: string;
  title: string;
  description?: string;
  icon?: ReactNode;
  children?: ReactNode;
  openInNewTab?: boolean;
  // A short label, such as "New", at the top right of the card.
  badge?: string;
  className?: string;
};

export function HomeCard({
  href,
  title,
  description,
  icon,
  children,
  openInNewTab,
  badge,
  className,
}: Props) {
  return (
    <A
      href={href}
      openInNewTab={openInNewTab}
      isStyled
      className={mergeClasses(
        'flex flex-col gap-11 overflow-hidden rounded-lg border-[0.5px] border-default bg-default p-6 transition',
        'hocus:bg-subtle hocus:opacity-100',
        className
      )}>
      {badge ? (
        <div className="flex items-start justify-between gap-2">
          {icon}
          <span className="rounded-full bg-[var(--expo-theme-button-primary-background)] px-2 py-0.5 text-[var(--expo-theme-button-primary-text)] text-xs leading-[1.4] font-medium">
            {badge}
          </span>
        </div>
      ) : (
        icon
      )}
      <div className="flex flex-col gap-2">
        <span className="heading-base text-default">{title}</span>
        {description && (
          <span className="text-sm leading-[1.4] font-medium text-wrap text-secondary">
            {description}
          </span>
        )}
      </div>
      {children}
    </A>
  );
}
