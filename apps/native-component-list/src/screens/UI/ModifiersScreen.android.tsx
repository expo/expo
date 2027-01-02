import { Host, Box, Column, ModalBottomSheet, Text } from '@expo/ui/jetpack-compose';
import {
  imePadding,
  fillMaxWidth,
  fillMaxSize,
  height,
  size,
  background,
  blur,
  BlurRadiusSpec,
  border,
  clip,
  dropShadow,
  innerShadow,
  onGloballyPositioned,
  Shapes,
  statusBarsPadding,
} from '@expo/ui/jetpack-compose/modifiers';
import * as React from 'react';
import { useState } from 'react';
import { ScrollView, Button, StyleSheet, View, TextInput, Text as RNText } from 'react-native';

import { Section } from '../../components/Page';
import useOptionalBottomTabBarHeight from '../../utilities/useOptionalBottomTabBarHeight';

export default function ModifiersScreen() {
  const [showImePadding, setShowImePadding] = useState(false);

  const tabbarHeight = useOptionalBottomTabBarHeight();

  return (
    <>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16 }}>
        <GloballyPositionedSection />
        <Section title="imePadding">
          <Button
            title={showImePadding ? 'Hide' : 'Show'}
            onPress={() => setShowImePadding((v) => !v)}
          />
          {showImePadding && (
            <TextInput
              placeholder="Focus me to see imePadding in action"
              placeholderTextColor="#333333"
              style={{
                marginTop: 20,
                padding: 10,
                borderWidth: 1,
                borderColor: '#CCCCCC',
                borderRadius: 4,
              }}
            />
          )}
        </Section>
        <StatusBarsPaddingSection />
        <Section title="dropShadow">
          <Host style={{ height: 160 }}>
            <Box contentAlignment="center" modifiers={[fillMaxSize()]}>
              <Box
                modifiers={[
                  size(120, 120),
                  dropShadow(Shapes.RoundedCorner(24), {
                    radius: 16,
                    spread: 4,
                    color: '#6200EE',
                    offsetX: 0,
                    offsetY: 8,
                  }),
                  background('#FFFFFF'),
                  clip(Shapes.RoundedCorner(24)),
                ]}
              />
            </Box>
          </Host>
        </Section>
        <Section title="innerShadow">
          <Host style={{ height: 160 }}>
            <Box contentAlignment="center" modifiers={[fillMaxSize()]}>
              <Box
                modifiers={[
                  size(120, 120),
                  clip(Shapes.RoundedCorner(24)),
                  background('#FFFFFF'),
                  innerShadow(Shapes.RoundedCorner(24), {
                    radius: 16,
                    spread: 2,
                    color: '#000000',
                    offsetX: 4,
                    offsetY: 6,
                  }),
                ]}
              />
            </Box>
          </Host>
        </Section>
        <Section title="Neobrutalist shadow">
          <Host style={{ height: 160 }}>
            <Box contentAlignment="center" modifiers={[fillMaxSize()]}>
              <Box
                modifiers={[
                  size(120, 120),
                  dropShadow(Shapes.Rectangle, {
                    radius: 0,
                    spread: 0,
                    offsetX: 8,
                    offsetY: 8,
                    color: '#000000',
                  }),
                  border(4, '#000000'),
                  background('#FFD43B'),
                ]}
              />
            </Box>
          </Host>
        </Section>
        <Section title="Neumorphic shadow">
          <Host style={{ height: 160 }}>
            <Box contentAlignment="center" modifiers={[fillMaxSize(), background('#E0E0E0')]}>
              <Box
                modifiers={[
                  size(120, 120),
                  dropShadow(Shapes.RoundedCorner(24), {
                    radius: 15,
                    offsetX: -10,
                    offsetY: -10,
                    color: '#FFFFFF',
                  }),
                  dropShadow(Shapes.RoundedCorner(24), {
                    radius: 15,
                    offsetX: 10,
                    offsetY: 10,
                    color: '#B1B1B1',
                  }),
                  background('#E0E0E0'),
                  clip(Shapes.RoundedCorner(24)),
                ]}
              />
            </Box>
          </Host>
        </Section>
        <Section title="Progressive blur">
          <BlurSample
            spec={BlurRadiusSpec.verticalGradient([
              { fraction: 0, radius: 16 },
              { fraction: 0.5, radius: 0 },
            ])}
          />
        </Section>
        <Section title="Radial blur">
          <BlurSample spec={BlurRadiusSpec.radialGradient(0, 16)} />
        </Section>
      </ScrollView>
      {showImePadding && (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Host style={{ position: 'absolute', inset: 0, marginBottom: -tabbarHeight }}>
            <Column verticalArrangement="bottom" modifiers={[fillMaxSize()]}>
              <Column
                modifiers={[imePadding(), fillMaxWidth(), height(120), background('#6200EE')]}>
                <Box
                  contentAlignment="center"
                  modifiers={[fillMaxWidth(), height(120 - tabbarHeight)]}>
                  <Text color="#ffffff">Above TabBar</Text>
                </Box>
                <Box
                  contentAlignment="center"
                  modifiers={[fillMaxWidth(), height(tabbarHeight), background('#3700B3')]}>
                  <Text color="#ffffff">Behind TabBar</Text>
                </Box>
              </Column>
            </Column>
          </Host>
        </View>
      )}
    </>
  );
}

function BlurSample({ spec }: { spec: BlurRadiusSpec }) {
  return (
    <Host style={{ height: 180 }}>
      <Column
        verticalArrangement="spaceEvenly"
        horizontalAlignment="center"
        modifiers={[fillMaxSize(), background('#6200EE'), blur(spec)]}>
        {['Jetpack Compose', 'Progressive blur', 'BlurRadiusSpec', 'Android 13+'].map((line) => (
          <Text key={line} color="#ffffff" style={{ typography: 'headlineSmall' }}>
            {line}
          </Text>
        ))}
      </Column>
    </Host>
  );
}

function StatusBarsPaddingSection() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Section title="statusBarsPadding">
      <Button title="Open full-height sheet" onPress={() => setIsOpen(true)} />
      {isOpen && (
        <Host style={StyleSheet.absoluteFill} pointerEvents="none">
          <ModalBottomSheet
            skipPartiallyExpanded
            onDismissRequest={() => setIsOpen(false)}
            modifiers={[statusBarsPadding()]}>
            <Box contentAlignment="center" modifiers={[fillMaxSize()]}>
              <Text>The whole sheet stays below the status bar.</Text>
            </Box>
          </ModalBottomSheet>
        </Host>
      )}
    </Section>
  );
}

function GloballyPositionedSection() {
  const [layout, setLayout] = useState({ x: 0, y: 0, width: 0, height: 0 });
  return (
    <Section title="onGloballyPositioned">
      <Host style={{ height: 120 }}>
        <Box contentAlignment="center" modifiers={[fillMaxSize()]}>
          <Box
            modifiers={[
              size(120, 64),
              background('#6200EE'),
              clip(Shapes.RoundedCorner(12)),
              onGloballyPositioned(setLayout),
            ]}
          />
        </Box>
      </Host>
      <RNText style={{ marginTop: 8, fontVariant: ['tabular-nums'] }}>
        {`window x: ${layout.x.toFixed(0)}  y: ${layout.y.toFixed(0)}  •  size ${layout.width.toFixed(
          0
        )} × ${layout.height.toFixed(0)} (dp)`}
      </RNText>
    </Section>
  );
}

ModifiersScreen.navigationOptions = {
  title: 'Modifiers',
};
