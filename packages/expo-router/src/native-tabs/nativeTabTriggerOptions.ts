import {
  isValidElement,
  type JSXElementConstructor,
  type ReactElement,
  type ReactNode,
} from 'react';

import type { NativeTabOptions, NativeTabTriggerProps } from './types';

export const nativeTabTriggerOptions = Symbol('expo.router.nativeTabTriggerOptions');

type NativeTabTriggerElement = ReactElement<
  NativeTabTriggerProps & { name: string },
  JSXElementConstructor<NativeTabTriggerProps> & {
    [nativeTabTriggerOptions]: (props: NativeTabTriggerProps) => NativeTabOptions;
  }
>;

export function isNativeTabTrigger(
  child: ReactNode,
  contextKey?: string
): child is NativeTabTriggerElement {
  if (
    isValidElement<NativeTabTriggerProps>(child) &&
    typeof child.type === 'function' &&
    nativeTabTriggerOptions in child.type
  ) {
    if ('name' in child.props && !child.props.name) {
      throw new Error(
        `<Trigger /> component in \`default export\` at \`app${contextKey}/_layout\` must have a \`name\` prop when used as a child of a Layout Route.`
      );
    }

    if (process.env.NODE_ENV !== 'production') {
      if ((['component', 'getComponent'] as const).some((key) => key in child.props)) {
        throw new Error(
          `<Trigger /> component in \`default export\` at \`app${contextKey}/_layout\` must not have a \`component\` or \`getComponent\` prop when used as a child of a Layout Route`
        );
      }
    }

    return true;
  }

  return false;
}
