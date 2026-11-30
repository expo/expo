import { render } from '@testing-library/react-native';

import { isSystemImage, renderedNativeViews } from '../../../__mocks__/expo';
import { MenuView } from '../MenuView.ios';

function propsOf(viewName: string) {
  return renderedNativeViews.mock.calls.filter(([name]) => name === viewName).map(([, p]) => p);
}

it('shows an asset catalog image when no SF Symbol has that name', async () => {
  isSystemImage.mockImplementation((name) => name === 'trash');

  await render(
    <MenuView
      actions={[
        { title: 'Delete', image: 'trash' },
        { title: 'Star', image: 'customstar' },
      ]}
    />
  );

  const [sfSymbol, asset] = propsOf('Button');
  expect(sfSymbol).toMatchObject({ label: 'Delete', systemImage: 'trash' });
  expect(asset.label).toBeUndefined();
  expect(propsOf('LabelView')).toMatchObject([{ title: 'Star' }]);
  expect(propsOf('ImageView')).toMatchObject([{ assetName: 'customstar' }]);
});
