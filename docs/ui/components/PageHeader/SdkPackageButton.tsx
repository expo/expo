import { Button, TooltipContent, TooltipRoot, TooltipTrigger } from '@expo/styleguide';
import { ComponentType, HTMLAttributes, ReactNode } from 'react';

import { FOOTNOTE } from '~/ui/components/Text';

export type SdkPackageButtonProps = {
  label: string;
  Icon: ComponentType<HTMLAttributes<SVGSVGElement>>;
  tooltip: ReactNode;
  href: string;
};

export const SdkPackageButton = ({ label, Icon, tooltip, href }: SdkPackageButtonProps) => {
  return (
    <TooltipRoot key={label} delayDuration={500}>
      <TooltipTrigger asChild>
        <Button
          theme="quaternary"
          className="justify-center px-2.5"
          openInNewTab
          href={href}
          aria-label={label}>
          <div className="flex items-center gap-1.5">
            <Icon aria-hidden="true" className="icon-sm text-icon-secondary" />
            <FOOTNOTE crawlable={false} theme="secondary" className="max-md:hidden">
              {label}
            </FOOTNOTE>
          </div>
        </Button>
      </TooltipTrigger>
      <TooltipContent sideOffset={8}>
        <FOOTNOTE>{tooltip}</FOOTNOTE>
      </TooltipContent>
    </TooltipRoot>
  );
};
