import { Link, mergeClasses } from '@expo/styleguide';
import { ArrowRightIcon } from '@expo/styleguide-icons/outline/ArrowRightIcon';
import { ArrowUpRightIcon } from '@expo/styleguide-icons/outline/ArrowUpRightIcon';
import type { AnchorHTMLAttributes, ComponentType, HTMLAttributes, ReactNode } from 'react';

import { DEMI, CALLOUT } from '~/ui/components/Text';

type BoxLinkProps = AnchorHTMLAttributes<HTMLLinkElement> & {
  title: string;
  description?: ReactNode;
  testID?: string;
  Icon?: ComponentType<HTMLAttributes<SVGSVGElement>>;
  imageUrl?: string;
};

export function BoxLink({ title, description, href, testID, Icon, imageUrl }: BoxLinkProps) {
  const isExternal = Boolean(href?.startsWith('http'));
  const ArrowIcon = isExternal ? ArrowUpRightIcon : ArrowRightIcon;
  return (
    <Link
      unstyled
      href={href}
      // Used by scripts/generate-markdown-pages-utils.js to extract card link title/description
      data-md="card-link"
      className={mergeClasses(
        'group mb-3 flex flex-row justify-between rounded-3xl border border-solid border-default px-4 py-3 transition',
        'hocus:bg-subtle hocus:shadow-xs'
      )}
      data-testid={testID}
      openInNewTab={isExternal}>
      <div className="flex flex-row gap-4">
        {Icon && (
          <div className="flex h-9 min-w-9 items-center justify-center self-center rounded-lg bg-element transition group-hover:bg-hover">
            <Icon aria-hidden="true" className="icon-lg text-icon-default" />
          </div>
        )}
        {imageUrl && <img className="size-9! self-center" src={imageUrl} alt="Icon" />}
        <div className="flex flex-col self-center">
          <DEMI>{title}</DEMI>
          {description && <CALLOUT theme="secondary">{description}</CALLOUT>}
        </div>
      </div>
      <ArrowIcon
        aria-hidden="true"
        className="ml-3 min-w-5 content-end self-center text-icon-secondary"
      />
    </Link>
  );
}
