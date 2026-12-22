import * as Location from 'expo-location';
import { router } from 'expo-router';
import React from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';

import ListButton from '../../components/ListButton';
import SimpleActionDemo from '../../components/SimpleActionDemo';

type SetValueType = (value: any) => any;
type Subscription = { remove: () => any };
type SubscriptionDemoProps = {
  title: string;
  subscribe: (setValue: SetValueType) => Subscription | Promise<Subscription>;
};

function sortMotionActivities(activity: Location.MotionActivityObject) {
  const activities: Record<string, { detected: boolean | 'TRUE'; confidence: number }> = {};
  for (const type of Object.values(Location.MotionActivityType)) {
    const { detected, confidence } = activity.activities[type];
    activities[type] = { detected: detected ? 'TRUE' : false, confidence };
  }
  return { activities, timestamp: activity.timestamp };
}

function SubscriptionDemo(props: SubscriptionDemoProps) {
  const [subscription, setSubscription] = React.useState<Subscription | null>(null);

  const toggle = React.useCallback(
    async (setValue: SetValueType) => {
      if (subscription) {
        setValue(undefined);
        subscription.remove();
        setSubscription(null);
      } else {
        setSubscription(await props.subscribe(setValue));
      }
    },
    [subscription]
  );

  React.useEffect(() => {
    return () => {
      subscription?.remove();
    };
  }, [subscription]);

  return <SimpleActionDemo title={props.title} action={toggle} />;
}

export default function LocationScreen() {
  return (
    <ScrollView style={styles.scrollView}>
      <SimpleActionDemo
        title="requestForegroundPermissionsAsync"
        action={() => Location.requestForegroundPermissionsAsync()}
      />
      <SimpleActionDemo
        title="getForegroundPermissionsAsync"
        action={() => Location.getForegroundPermissionsAsync()}
      />
      <SimpleActionDemo
        title="requestBackgroundPermissionsAsync"
        action={async () => Location.requestBackgroundPermissionsAsync()}
      />
      <SimpleActionDemo
        title="getBackgroundPermissionsAsync"
        action={() => Location.getBackgroundPermissionsAsync()}
      />
      <SimpleActionDemo
        title="hasServicesEnabledAsync"
        action={() => Location.hasServicesEnabledAsync()}
      />
      <SimpleActionDemo
        title="getProviderStatusAsync"
        action={() => Location.getProviderStatusAsync()}
      />
      <SimpleActionDemo
        title="getCurrentPositionAsync – lowest accuracy"
        action={() =>
          Location.getCurrentPositionAsync({ accuracy: Location.LocationAccuracy.Lowest })
        }
      />
      <SimpleActionDemo
        title="getCurrentPositionAsync – balanced accuracy"
        action={() => Location.getCurrentPositionAsync()}
      />
      <SimpleActionDemo
        title="getLastKnownPositionAsync"
        action={() => Location.getLastKnownPositionAsync()}
      />
      <SubscriptionDemo
        title="watchPositionAsync"
        subscribe={(setValue) => Location.watchPositionAsync({}, setValue, setValue)}
      />
      <SimpleActionDemo title="getHeadingAsync" action={() => Location.getHeadingAsync()} />
      <SubscriptionDemo
        title="watchHeadingAsync"
        subscribe={(setValue) => Location.watchHeadingAsync(setValue, setValue)}
      />
      <SimpleActionDemo
        title="getMotionActivityPermissionsAsync"
        action={() => Location.getMotionActivityPermissionsAsync()}
      />
      <SimpleActionDemo
        title="requestMotionActivityPermissionsAsync"
        action={() => Location.requestMotionActivityPermissionsAsync()}
      />
      <SimpleActionDemo
        title="getMotionActivityAsync"
        action={() => Location.getMotionActivityAsync()}
      />
      <SubscriptionDemo
        title="watchMotionActivityAsync"
        subscribe={(setValue) =>
          Location.watchMotionActivityAsync(
            (activity) => setValue(sortMotionActivities(activity)),
            setValue
          )
        }
      />

      {Platform.OS !== 'android' && (
        <View style={{ marginTop: 30, paddingHorizontal: 10 }}>
          <ListButton onPress={() => router.push('/apis/geofencing')} title="Geofencing map" />
        </View>
      )}
    </ScrollView>
  );
}

LocationScreen.navigationOptions = {
  title: 'Location',
};

const styles = StyleSheet.create({
  scrollView: {
    paddingTop: 10,
  },
});
