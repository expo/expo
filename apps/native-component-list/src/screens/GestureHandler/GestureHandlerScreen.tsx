import { optionalRequire } from '../../navigation/routeBuilder';
import ComponentListScreen, { componentScreensToListElements } from '../ComponentListScreen';

export const GestureHandlerScreens = [
  {
    name: 'Pinch and Rotate',
    route: 'gesturehandlerpinch',
    getComponent() {
      return optionalRequire(() => require('../GestureHandlerPinchScreen'));
    },
  },
  {
    name: 'Tap, Long Press and Pan',
    route: 'gesturehandlerlist',
    getComponent() {
      return optionalRequire(() => require('../GestureHandlerListScreen'));
    },
  },
  {
    name: 'Swipeable Rows',
    route: 'gesturehandlerswipeable',
    getComponent() {
      return optionalRequire(() => require('../GestureHandlerSwipeableScreen'));
    },
  },
];

export default function GestureHandlerScreen() {
  const apis = componentScreensToListElements(GestureHandlerScreens);
  return <ComponentListScreen apis={apis} sort={false} />;
}
