import { unstable_createElement as createElement } from 'react-native-web';

import type { ViewProps } from '../primitives/View';

export function HR(props: ViewProps) {
  return createElement('hr', props);
}
