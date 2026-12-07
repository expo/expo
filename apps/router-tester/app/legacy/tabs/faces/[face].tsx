import { Link, Stack, useIsFocused, useIsPreview, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useFaceColors } from '../../../../components/faces';
import { TabBarHiddenToggle } from '../../../../components/tab-bar-hidden-context';

export default function Index() {
  const [shouldPerformHeavyComputation, setShouldPerformHeavyComputation] = useState(false);
  const { face } = useLocalSearchParams();
  const isPreview = useIsPreview();
  useIsFocused();

  const colors = useFaceColors();
  const { color, name } = colors[Number(face) % colors.length];

  if (shouldPerformHeavyComputation) {
    console.log('>> Starting heavy computation');
    heavyComputation();
    console.log('>> Finished heavy computation');
  }
  return (
    <>
      {!isPreview && <Stack.Screen options={{ title: name }} />}
      <ScrollView
        style={{
          flex: 1,
          backgroundColor: color,
        }}
        contentContainerStyle={{
          height: '150%',
        }}>
        <SafeAreaView edges={['left', 'right']}>
          <TabBarHiddenToggle />
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'center',
              alignItems: 'center',
              gap: 8,
            }}>
            <Text style={{ color: '#fff' }}>Heavy Computation</Text>
            <Switch
              value={shouldPerformHeavyComputation}
              onValueChange={setShouldPerformHeavyComputation}
            />
          </View>
          <Text
            testID="face-id"
            style={{
              color: '#fff',
              fontSize: 32,
              fontWeight: 'bold',
              marginTop: 16,
            }}>
            Face {face}
          </Text>
          <Link href="/404" style={{ color: '#fff', fontSize: 18, marginTop: 16 }}>
            Go to 404
          </Link>
        </SafeAreaView>
      </ScrollView>
    </>
  );
}

function heavyComputation() {
  // Simulate a heavy computation
  let x = 0;
  for (let i = 0; i < 1e8; i++) {
    x += i / 10;
  }
  return x;
}
