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
  className?: string;
};

export function HomeCard({
  href,
  title,
  description,
  icon,
  children,
  openInNewTab,
  className,
}: Props) {
  return (
    <A
      href={href}
      openInNewTab={openInNewTab}
      isStyled
      className={mergeClasses(
        'flex flex-col gap-12 overflow-hidden rounded-lg border-[0.5px] border-default bg-default p-6 transition',
        'hocus:bg-subtle hocus:opacity-100',
        className
      )}>
      {icon}
      <div className="flex flex-col gap-1">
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
