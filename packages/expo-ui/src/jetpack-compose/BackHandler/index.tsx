import { requireNativeView } from 'expo';

import type { ViewEvent } from '../../types';

export type BackHandlerProps = {
  /**
   * Whether this handler can receive system Back events.
   * @default true
   */
  enabled?: boolean;
  /**
   * Runs when this handler receives a Back event.
   */
  onBack: () => void;
};

type NativeBackHandlerProps = Omit<BackHandlerProps, 'onBack'> & ViewEvent<'onBack', void>;

const BackHandlerNativeView: React.ComponentType<NativeBackHandlerProps> = requireNativeView(
  'ExpoUI',
  'BackHandlerView'
);

/**
 * Handles system Back without rendering any UI. The last enabled handler in composition order
 * takes precedence. Keep the component mounted and use `enabled` to control when it runs.
 */
export function BackHandler({ enabled = true, onBack }: BackHandlerProps) {
  return <BackHandlerNativeView enabled={enabled} onBack={() => onBack()} />;
}
