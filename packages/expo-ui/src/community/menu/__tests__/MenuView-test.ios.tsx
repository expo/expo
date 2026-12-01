import { render } from '@testing-library/react-native';

import { renderedNativeViews } from '../../../__mocks__/expo';
import { MenuView } from '../MenuView.ios';

function propsOf(viewName: string) {
  return renderedNativeViews.mock.calls.filter(([name]) => name === viewName).map(([, p]) => p);
}

it('shows an asset catalog image from imageAssetName', async () => {
  await render(
    <MenuView
      actions={[
        { title: 'Delete', image: 'trash' },
        { title: 'Star', imageAssetName: 'customstar' },
        { title: 'Both', image: 'pencil', imageAssetName: 'customstar' },
      ]}
    />
  );

  const [sfSymbol, asset, both] = propsOf('Button');
  expect(sfSymbol).toMatchObject({ label: 'Delete', systemImage: 'trash' });
  expect(asset.label).toBeUndefined();
  expect(both.systemImage).toBeUndefined();
  expect(propsOf('LabelView')).toMatchObject([{ title: 'Star' }, { title: 'Both' }]);
  expect(propsOf('ImageView')).toMatchObject([
    { assetName: 'customstar' },
    { assetName: 'customstar' },
  ]);
});
