'use client';

import { useEffect, useState, type PropsWithChildren } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

export function ToastFadeIn({
  children,
  style,
}: PropsWithChildren<{ style: StyleProp<ViewStyle> }>) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  const fadeStyle = {
    opacity: visible ? 1 : 0,
    transitionProperty: 'opacity',
    transitionDuration: '200ms',
  };
  return <View style={[style, fadeStyle]}>{children}</View>;
}
