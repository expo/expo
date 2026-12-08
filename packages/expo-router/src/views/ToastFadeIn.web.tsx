'use client';

import { useEffect, useState, type PropsWithChildren } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

const transitionStyle = { transitionProperty: 'opacity', transitionDuration: '200ms' } as ViewStyle;

export function ToastFadeIn({
  children,
  style,
}: PropsWithChildren<{ style: StyleProp<ViewStyle> }>) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  return <View style={[style, transitionStyle, { opacity: visible ? 1 : 0 }]}>{children}</View>;
}
