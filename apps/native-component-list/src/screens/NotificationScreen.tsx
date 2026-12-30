import { EventSubscription } from 'expo';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { getAllScheduledNotificationsAsync } from 'expo-notifications';
import React from 'react';
import { Alert, ScrollView, View, Platform } from 'react-native';

import { sendPushNotificationsAsync } from '../api/sendPushNotificationsAsync';
import { BodyText } from '../components/BodyText';
import HeadingText from '../components/HeadingText';
import ListButton from '../components/ListButton';
import MonoText from '../components/MonoText';

const BACKGROUND_TEST_INFO = `[notification-tester app only]: To test background notification handling:\n(1) Background the app.\n(2) Send a push notification from your terminal. The push token can be found in your logs, and the command to send a notification can be found at https://docs.expo.dev/push-notifications/sending-notifications/#http2-api. On iOS, you need to include "_contentAvailable": "true" in your payload.\n(3) After receiving the notification, check the "persisted data" presented in the notification-tester app`;

const remotePushSupported = Device.isDevice;

const welcomeCategoryId = 'welcome';

function getCustomSound() {
  switch (Constants.expoConfig?.slug) {
    case 'bare-expo':
      return 'notification.wav';
    case 'notification-tester':
      return 'pop_sound.wav';
    default:
      return 'cat.wav';
  }
}

export default class NotificationScreen extends React.Component<
  void,
  {
    lastNotifications?: Notifications.Notification;
  }
> {
  static navigationOptions = {
    title: 'Notifications',
  };

  constructor(props: void) {
    super(props);
    this.state = {};
  }

  private _onReceivedListener: EventSubscription | undefined;
  private _onResponseReceivedListener: EventSubscription | undefined;

  componentDidMount() {
    if (Platform.OS !== 'ios' && Platform.OS !== 'android') {
      return;
    }
    // Using the same category as in `sendPushNotificationsAsync`
    Notifications.setNotificationCategoryAsync(welcomeCategoryId, [
      {
        buttonTitle: `Don't open app`,
        identifier: 'first-button',
        options: {
          opensAppToForeground: false,
        },
      },
      {
        buttonTitle: 'Respond with text',
        identifier: 'second-button-with-text',
        textInput: {
          submitButtonTitle: 'Submit button',
          placeholder: 'Placeholder text',
        },
        options: {
          opensAppToForeground: false,
        },
      },
      {
        buttonTitle: 'Open app',
        identifier: 'third-button',
        options: {
          opensAppToForeground: true,
        },
      },
    ])
      .then((_category) => {})
      .catch((error) => console.warn('Could not have set notification category', error));

    this._onReceivedListener = Notifications.addNotificationReceivedListener(
      this._handleReceivedNotification
    );
    this._onResponseReceivedListener = Notifications.addNotificationResponseReceivedListener(
      this._handleNotificationResponseReceived
    );
  }

  componentWillUnmount() {
    this._onReceivedListener?.remove();
    this._onResponseReceivedListener?.remove();
  }

  render() {
    return (
      <ScrollView contentContainerStyle={{ padding: 10, paddingBottom: 40 }}>
        <HeadingText>Local Notifications</HeadingText>
        <ListButton
          onPress={this._presentLocalNotificationAsync}
          title="Present a notification immediately"
        />
        <ListButton
          title="getAllScheduledNotificationsAsync()"
          onPress={() => {
            getAllScheduledNotificationsAsync()
              .then((notificationRequests) => {
                const text = JSON.stringify(notificationRequests, null, 2);
                console.log(`scheduledNotificationRequests = ${text}`);
                alert(text);
              })
              .catch(console.error);
          }}
        />
        <ListButton
          onPress={async () => {
            await this._obtainUserFacingNotifPermissionsAsync();
            await Notifications.setNotificationChannelAsync('high-importance', {
              name: 'important notification',
              importance: Notifications.AndroidImportance.MAX,
              bypassDnd: true,
            });
            await Notifications.scheduleNotificationAsync({
              content: {
                categoryIdentifier: welcomeCategoryId,
                title: 'Here is a notification!',
                body: 'This one has buttons!',
                autoDismiss: true,
              },
              trigger: {
                channelId: 'high-importance',
              },
            });
          }}
          title="Present a notification with action buttons"
        />
        <ListButton
          onPress={this._scheduleLocalNotificationAsync}
          title="Schedule notification for 10 seconds from now"
        />
        <ListButton
          onPress={this._scheduleAlarmClockNotificationAsync}
          title="Schedule alarm-clock notification for 60 seconds from now (Android)"
        />
        <ListButton
          onPress={this._scheduleLocalNotificationWithCustomSoundAsync}
          title="Schedule notification with custom sound in 1 second (not supported in Expo Go)"
        />
        <ListButton
          onPress={this._scheduleLocalNotificationAndCancelAsync}
          title="Schedule notification for 10 seconds from now and then cancel it immediately"
        />
        <ListButton
          onPress={Notifications.cancelAllScheduledNotificationsAsync}
          title="Cancel all scheduled notifications"
        />

        <HeadingText>Push Notifications</HeadingText>
        {!remotePushSupported && (
          <BodyText>
            ⚠️ Remote push notifications are not supported in the simulator, the following tests
            should warn accordingly.
          </BodyText>
        )}
        <ListButton
          onPress={this._sendNotificationAsync}
          title="Send me a push notification with action buttons"
        />
        <ListButton
          onPress={this._unregisterForNotificationsAsync}
          title="Unregister for push notifications"
        />
        <ListButton
          onPress={async () => {
            const token = await Notifications.getDevicePushTokenAsync();
            Alert.alert('Push token received', JSON.stringify(token));
          }}
          title="Get push token after unregistering"
        />
        <BackgroundNotificationHandlingSection />
        <HeadingText>Badge Number</HeadingText>
        <ListButton
          onPress={this._incrementIconBadgeNumberAsync}
          title="Increment the app icon's badge number"
        />
        <ListButton onPress={this._clearIconBadgeAsync} title="Clear the app icon's badge number" />

        <HeadingText>Dismissing notifications</HeadingText>
        <ListButton
          onPress={this._countPresentedNotifications}
          title="Count presented notifications"
        />
        <ListButton onPress={this._dismissSingle} title="Dismiss a single notification" />

        <ListButton onPress={this._dismissAll} title="Dismiss all notifications" />

        {this.state.lastNotifications && (
          <MonoText containerStyle={{ marginBottom: 20 }}>
            {JSON.stringify(this.state.lastNotifications, null, 2)}
          </MonoText>
        )}

        <HeadingText>Notification Permissions</HeadingText>
        <ListButton onPress={this.getPermissionsAsync} title="Get permissions" />
        <ListButton onPress={this.requestPermissionsAsync} title="Request permissions" />
        <ListButton
          onPress={this.getExactAlarmPermissionsAsync}
          title="Get exact alarm permissions"
        />
        <ListButton
          onPress={this.requestExactAlarmPermissionsAsync}
          title="Request exact alarm permissions"
        />

        <HeadingText>Notification triggers debugging</HeadingText>
        <ListButton
          onPress={() =>
            Notifications.getNextTriggerDateAsync({
              type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
              seconds: 10,
            }).then((timestamp) => alert(new Date(timestamp!)))
          }
          title="Get next date for time interval + 10 seconds"
        />
        <ListButton
          onPress={() =>
            Notifications.getNextTriggerDateAsync({
              type: Notifications.SchedulableTriggerInputTypes.DAILY,
              hour: 9,
              minute: 0,
            }).then((timestamp) => alert(new Date(timestamp!)))
          }
          title="Get next date for 9 AM"
        />
        <ListButton
          onPress={() =>
            Notifications.getNextTriggerDateAsync({
              type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
              hour: 9,
              minute: 0,
              weekday: 1,
            }).then((timestamp) => alert(new Date(timestamp!)))
          }
          title="Get next date for Sunday, 9 AM"
        />
      </ScrollView>
    );
  }

  _handleReceivedNotification = (notification: Notifications.Notification) => {
    this.setState({
      lastNotifications: notification,
    });
  };

  _handleNotificationResponseReceived = (
    notificationResponse: Notifications.NotificationResponse
  ) => {
    console.log('NCL', { notificationResponse });

    // Calling alert(message) immediately fails to show the alert on Android
    // if after backgrounding the app and then clicking on a notification
    // to foreground the app
    setTimeout(
      () =>
        Alert.alert(
          'You clicked on the notification 🥇',
          JSON.stringify({
            actionIdentifier: notificationResponse.actionIdentifier,
            userText: notificationResponse.userText,
          })
        ),
      1000
    );
    Notifications.dismissNotificationAsync(notificationResponse.notification.request.identifier);
  };

  private getPermissionsAsync = async () => {
    const permission = await Notifications.getPermissionsAsync();
    console.log('Get permission: ', permission);
    alert(`Status: ${permission.status}`);
  };

  private requestPermissionsAsync = async () => {
    const permission = await Notifications.requestPermissionsAsync();
    alert(`Status: ${permission.status}`);
  };

  private getExactAlarmPermissionsAsync = async () => {
    const permission = await Notifications.getExactAlarmPermissionsAsync();
    alert(`Status: ${permission.status}`);
  };

  private requestExactAlarmPermissionsAsync = async () => {
    const permission = await Notifications.requestExactAlarmPermissionsAsync();
    alert(`Status: ${permission.status}`);
  };

  _obtainUserFacingNotifPermissionsAsync = async () => {
    let permission = await Notifications.getPermissionsAsync();
    if (permission.status !== 'granted') {
      permission = await Notifications.requestPermissionsAsync();
      if (permission.status !== 'granted') {
        Alert.alert(`We don't have permission to present notifications.`);
      }
    }
    return permission;
  };

  _obtainRemoteNotifPermissionsAsync = async () => {
    let permission = await Notifications.getPermissionsAsync();
    if (permission.status !== 'granted') {
      permission = await Notifications.requestPermissionsAsync();
      if (permission.status !== 'granted') {
        Alert.alert(`We don't have permission to receive remote notifications.`);
      }
    }
    return permission;
  };

  _presentLocalNotificationAsync = async () => {
    await this._obtainUserFacingNotifPermissionsAsync();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Here is a scheduled notification!',
        body: 'This is the body',
        data: {
          hello: 'there',
          future: 'self',
        },
        sound: true,
      },
      trigger: null,
    });
  };

  _scheduleLocalNotificationAsync = async () => {
    await this._obtainUserFacingNotifPermissionsAsync();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Here is a local notification!',
        body: 'This is the body',
        data: {
          hello: 'there',
          future: 'self',
        },
        sound: true,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 10,
      },
    });
  };

  _scheduleAlarmClockNotificationAsync = async () => {
    await this._obtainUserFacingNotifPermissionsAsync();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Alarm-clock notification',
        body: "Scheduled with delivery: 'alarmClock'",
        sound: true,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: Date.now() + 60_000,
        delivery: 'alarmClock',
      },
    });
  };

  _scheduleLocalNotificationWithCustomSoundAsync = async () => {
    await this._obtainUserFacingNotifPermissionsAsync();
    const sound = getCustomSound();
    // Android keeps the sound assigned when a channel is first created.
    const channelId = `custom-sound-${sound}`;
    await Notifications.setNotificationChannelAsync(channelId, {
      name: 'Notification with custom sound',
      importance: Notifications.AndroidImportance.HIGH,
      sound,
    });
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Here is a local notification!',
        body: 'This is the body',
        data: {
          hello: 'there',
          future: 'self',
        },
        sound,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        channelId,
        seconds: 1,
      },
    });
  };

  _scheduleLocalNotificationAndCancelAsync = async () => {
    await this._obtainUserFacingNotifPermissionsAsync();
    const notificationId = await Notifications.scheduleNotificationAsync({
      content: {
        title: 'This notification should not appear',
        body: 'It should have been cancelled. :(',
        sound: true,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 10,
      },
    });
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  };

  _incrementIconBadgeNumberAsync = async () => {
    const previousNumber = await Notifications.getBadgeCountAsync();
    const didIncrement = await Notifications.setBadgeCountAsync(previousNumber + 1);
    const actualNumber = await Notifications.getBadgeCountAsync();
    const message = didIncrement
      ? `Incremented from ${previousNumber} to ${actualNumber} (expected: ${previousNumber + 1}).`
      : 'Could not update the badge. The launcher may not support badge counts, or badge permissions may be disabled.';
    Alert.alert(message);
  };

  _clearIconBadgeAsync = async () => {
    await Notifications.setBadgeCountAsync(0);
    Alert.alert(`Cleared the badge`);
  };

  _sendNotificationAsync = async () => {
    const permission = await this._obtainRemoteNotifPermissionsAsync();
    if (permission.status === 'granted') {
      sendPushNotificationsAsync({
        categoryId: 'welcome',
      }).catch(console.error);
    }
  };

  _unregisterForNotificationsAsync = async () => {
    try {
      await Notifications.unregisterForNotificationsAsync();
    } catch (e) {
      Alert.alert(`An error occurred un-registering for notifications: ${e}`);
    }
  };

  _countPresentedNotifications = async () => {
    const presentedNotifications = await Notifications.getPresentedNotificationsAsync();
    Alert.alert(`You currently have ${presentedNotifications.length} notifications presented`);
  };

  _dismissAll = async () => {
    await Notifications.dismissAllNotificationsAsync();
    Alert.alert(`Notifications dismissed`);
  };

  _dismissSingle = async () => {
    const presentedNotifications = await Notifications.getPresentedNotificationsAsync();
    if (!presentedNotifications.length) {
      Alert.alert(`No notifications to be dismissed`);
      return;
    }

    const identifier = presentedNotifications[0].request.identifier;
    await Notifications.dismissNotificationAsync(identifier);
    Alert.alert(`Notification dismissed`);
  };
}

/**
 * If this test is failing for you on iOS, make sure you:
 *
 * - Have the `remote-notification` UIBackgroundMode in app.json or info.plist
 * - Included "_contentAvailable": "true" in your notification payload
 * - Have "Background App Refresh" enabled in your Settings
 *
 * If it's still not working, try killing the rest of your active apps, since the OS
 * may still decide not to launch the app for its own reasons.
 */
function BackgroundNotificationHandlingSection() {
  const [showInstructions, setShowInstructions] = React.useState(false);

  return (
    <View>
      {showInstructions ? (
        <View>
          <ListButton
            onPress={() => setShowInstructions(false)}
            title="Hide background notification handling instructions"
          />
          <MonoText>{BACKGROUND_TEST_INFO}</MonoText>
        </View>
      ) : (
        <ListButton
          onPress={() => {
            setShowInstructions(true);
            getPermissionsAndLogToken();
          }}
          title="Show background notification handling instructions"
        />
      )}
    </View>
  );
}

async function getPermissionsAndLogToken() {
  let permission = await Notifications.getPermissionsAsync();
  if (permission.status !== 'granted') {
    permission = await Notifications.requestPermissionsAsync();
    if (permission.status !== 'granted') {
      Alert.alert(`We don't have permission to receive remote notifications.`);
    }
  }
  if (permission.status === 'granted') {
    const { data: token } = await Notifications.getExpoPushTokenAsync();
    console.log(`Got this device's push token: ${token}`);
  }
}
