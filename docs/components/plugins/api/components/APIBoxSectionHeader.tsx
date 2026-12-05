import { mergeClasses } from '@expo/styleguide';
import type { ComponentType } from 'react';

import { CALLOUT, createTextComponent, PermalinkedText, SPAN } from '~/ui/components/Text';
import { TextElement } from '~/ui/components/Text/types';

import { DEFAULT_BASE_NESTING_LEVEL } from '../APISectionUtils';

const INHERIT_SPAN = createTextComponent(TextElement.SPAN, 'text-inherit inline-flex items-center');
const LABEL_CLASS_NAME = 'flex flex-row items-center gap-2 text-xs font-medium text-tertiary';

export const APIBoxSectionHeader = ({
  text,
  Icon,
  exposeInSidebar,
  className,
  baseNestingLevel = DEFAULT_BASE_NESTING_LEVEL,
}: {
  text: string;
  Icon?: ComponentType<any>;
  exposeInSidebar?: boolean;
  className?: string;
  baseNestingLevel?: number;
}) => {
  return (
    <CALLOUT
      className={mergeClasses(
        'flex border-y border-palette-gray4 bg-subtle px-4 py-2 text-xs font-medium text-tertiary',
        className
      )}>
      {exposeInSidebar ? (
        <PermalinkedText
          BaseComponent={INHERIT_SPAN}
          options={{ baseNestingLevel }}
          className={LABEL_CLASS_NAME}>
          {Icon && <Icon aria-hidden="true" className="icon-sm text-icon-secondary" />}
          {text}
        </PermalinkedText>
      ) : (
        <SPAN className={LABEL_CLASS_NAME}>
          {Icon && <Icon aria-hidden="true" className="icon-sm text-icon-secondary" />}
          {text}
        </SPAN>
      )}
    </CALLOUT>
  );
};
