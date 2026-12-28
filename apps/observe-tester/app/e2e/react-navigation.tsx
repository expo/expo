import { NavigationIndependentTree } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ObserveInteractiveMarker } from 'expo-observe';
import { ObserveNavigationContainer } from 'expo-observe/integrations/react-navigation';
import { Redirect } from 'expo-router';
import { Text } from 'react-native';

import { Button } from '@/components/Button';
import { e2eNavigation } from '@/utils/observeConfig';

const NativeStack = createNativeStackNavigator();

function Destination() {
  return (
    <>
      <ObserveInteractiveMarker />
      <Text testID="react-navigation-destination">Destination</Text>
    </>
  );
}

// React Navigation without Expo Router. No other screen uses it, and it needs a build with
// `OBSERVE_E2E_NAVIGATION=react-navigation`.
export default function ReactNavigation() {
  if (e2eNavigation !== 'react-navigation') return <Redirect href="/" />;

  return (
    <NavigationIndependentTree>
      <ObserveNavigationContainer>
        <NativeStack.Navigator>
          <NativeStack.Screen name="ObserveE2EStart">
            {({ navigation }) => (
              <Button
                title="Open native stack screen"
                testID="react-navigation-open"
                onPress={() =>
                  navigation.navigate('ObserveE2EDestination', {
                    accountId: 'acct-123',
                    tab: 'posts',
                  })
                }
              />
            )}
          </NativeStack.Screen>
          <NativeStack.Screen name="ObserveE2EDestination" component={Destination} />
        </NativeStack.Navigator>
      </ObserveNavigationContainer>
    </NavigationIndependentTree>
  );
}
