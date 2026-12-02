import type { DimensionValue, Role } from 'react-native';

type OverflowValue = 'auto' | 'hidden' | 'scroll' | 'visible';

declare module 'react-native' {
  interface ViewProps {
    dataSet?: Record<string, unknown>;
    dir?: 'ltr' | 'rtl';
    role?: Role | 'label';
  }

  interface PressableStateCallbackType {
    readonly focused: boolean;
    readonly hovered: boolean;
    readonly pressed: boolean;
  }

  interface ViewStyle {
    appearance?: string;
    display?: string;
    height?: DimensionValue | string;
    overflowX?: OverflowValue;
    overflowY?: OverflowValue;
    paddingBottom?: DimensionValue | string;
    paddingLeft?: DimensionValue | string;
    paddingRight?: DimensionValue | string;
    paddingTop?: DimensionValue | string;
    transitionDuration?: string | string[];
    transitionProperty?: string | string[];
    transitionTimingFunction?: string | string[];
    width?: DimensionValue | string;
  }

  interface TextStyle {
    whiteSpace?: string;
  }
}
