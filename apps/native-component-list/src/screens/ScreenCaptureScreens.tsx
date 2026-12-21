import { optionalRequire } from '../navigation/routeBuilder';
import ComponentListScreen, { apiScreensToListElements } from './ComponentListScreen';

export const ScreenCaptureScreens = [
  {
    name: 'Basic',
    route: 'screencapture',
    getComponent() {
      return optionalRequire(() => require('./ScreenCaptureScreen'));
    },
  },
  {
    name: 'Advanced',
    route: 'screencaptureadvanced',
    getComponent() {
      return optionalRequire(() => require('./ScreenCaptureAdvancedScreen'));
    },
  },
];

export default function ScreenCaptureMenu() {
  const apis = apiScreensToListElements(ScreenCaptureScreens);
  return <ComponentListScreen apis={apis} sort={false} />;
}
