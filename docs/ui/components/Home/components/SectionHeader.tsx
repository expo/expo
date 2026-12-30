import { Button, mergeClasses } from '@expo/styleguide';
import { type ReactElement } from 'react';

type Props = {
  title: string;
  description?: string;
  action?: ReactElement;
  className?: string;
};

export function SectionHeader({ title, description, action, className }: Props) {
  return (
    <div
      className={mergeClasses(
        'flex items-start justify-between gap-4 pt-16 pb-6 max-md:items-center max-md:pt-10 max-md:pb-4',
        className
      )}>
      <div className="flex flex-col gap-1">
        <h2 className="my-0! text-xl leading-[1.4]! font-semibold tracking-[-0.25px] text-default">
          {title}
        </h2>
        {description && (
          <p className="text-sm leading-[1.4] font-medium text-secondary">{description}</p>
        )}
      </div>
      {action}
    </div>
  );
}

type SectionButtonProps = {
  href: string;
  label: string;
  leftSlot?: ReactElement;
  rightSlot?: ReactElement;
};

export function SectionButton({ href, label, leftSlot, rightSlot }: SectionButtonProps) {
  return (
    <Button
      theme="secondary"
      size="2xs"
      href={href}
      leftSlot={leftSlot}
      rightSlot={rightSlot}
      // On mobile, touch targets are at least 44px tall (Apple's guideline).
      className="shrink-0 rounded-full max-md:h-11 max-md:px-4">
      {label}
    </Button>
  );
}
