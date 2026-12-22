import * as React from 'react';
import { DrawerLayoutAndroid, View, Platform } from 'react-native';

import { BodyText } from '../components/BodyText';
import Button from '../components/Button';
import TitleSwitch from '../components/TitledSwitch';

export default function DrawerLayoutAndroidScreen() {
  const drawer = React.useRef<React.ComponentRef<typeof DrawerLayoutAndroid>>(null);
  const [isRight, setRight] = React.useState(false);
  const position = isRight ? 'right' : 'left';

  const renderNavigationView = () => (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <BodyText>DrawerLayoutAndroid</BodyText>
    </View>
  );

  return Platform.OS === 'android' ? (
    <DrawerLayoutAndroid
      key={position}
      ref={drawer}
      drawerWidth={300}
      drawerPosition={position}
      renderNavigationView={renderNavigationView}>
      <View style={{ flex: 1, padding: 16 }}>
        <TitleSwitch title="Is Right" value={isRight} setValue={setRight} />
        <BodyText>Pull from the {position}</BodyText>
        <Button title="Open drawer" onPress={() => drawer.current?.openDrawer()} />
      </View>
    </DrawerLayoutAndroid>
  ) : (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <BodyText>Only available on Android</BodyText>
    </View>
  );
}

DrawerLayoutAndroidScreen.navigationOptions = {
  title: 'DrawerLayoutAndroid',
};
