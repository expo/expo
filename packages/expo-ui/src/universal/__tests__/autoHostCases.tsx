import { render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { View } from 'react-native';

import {
  Button,
  Checkbox,
  Collapsible,
  Column,
  FieldGroup,
  Host,
  Icon,
  List,
  ListItem,
  Picker,
  RNHostView,
  Row,
  ScrollView,
  Slider,
  Spacer,
  Switch,
  Text,
  TextInput,
} from '..';
import { findNativeViewProps, renderedNativeViews } from '../../__mocks__/expo';

const standaloneCases: { name: string; element: ReactElement }[] = [
  { name: 'Button', element: <Button label="Press me" /> },
  { name: 'Text', element: <Text>Text</Text> },
  { name: 'Icon', element: <Icon name={{ ios: 'star', android: 1 }} /> },
  { name: 'Switch', element: <Switch value={false} onValueChange={() => {}} /> },
  { name: 'Checkbox', element: <Checkbox value={false} onValueChange={() => {}} label="Check" /> },
  { name: 'Slider', element: <Slider value={0.5} onValueChange={() => {}} /> },
  { name: 'TextInput', element: <TextInput placeholder="Type here" /> },
  {
    name: 'Picker',
    element: (
      <Picker selectedValue="one" onValueChange={() => {}}>
        <Picker.Item label="One" value="one" />
      </Picker>
    ),
  },
  { name: 'Column', element: <Column /> },
  { name: 'Row', element: <Row /> },
  { name: 'ScrollView', element: <ScrollView /> },
  { name: 'List', element: <List /> },
  { name: 'ListItem', element: <ListItem>Item</ListItem> },
  {
    name: 'FieldGroup',
    element: (
      <FieldGroup>
        <FieldGroup.Section title="Section">
          <ListItem>Item</ListItem>
        </FieldGroup.Section>
      </FieldGroup>
    ),
  },
  {
    name: 'FieldGroup.Section',
    element: (
      <FieldGroup.Section title="Section">
        <ListItem>Item</ListItem>
      </FieldGroup.Section>
    ),
  },
  {
    name: 'Collapsible',
    element: <Collapsible isOpen={false} onOpenChange={() => {}} label="Section" />,
  },
  { name: 'Spacer', element: <Spacer size={8} /> },
];

function hostCount() {
  return renderedNativeViews.mock.calls.filter(([name]) => name === 'HostView').length;
}

function hostProps() {
  return findNativeViewProps('HostView');
}

export function describeAutoHost() {
  it.each(standaloneCases)('renders a standalone $name in one Host', async ({ element }) => {
    await render(element);
    expect(hostCount()).toBe(1);
  });

  it('keeps components grouped under an explicit Host and hosts a sibling outside it', async () => {
    await render(
      <View>
        <Host>
          <Column>
            <Text>Title</Text>
            <Button label="Press me" />
          </Column>
        </Host>
        <Switch value={false} onValueChange={() => {}} />
      </View>
    );
    expect(hostCount()).toBe(2);
  });

  it('hosts universal content inside an RNHostView again', async () => {
    await render(
      <Host>
        <RNHostView matchContents>
          <View>
            <Button label="Press me" />
          </View>
        </RNHostView>
      </Host>
    );
    expect(hostCount()).toBe(2);
  });

  it('renders List.ForEach rows inside the List host', async () => {
    const data = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    await render(
      <List>
        <List.ForEach data={data} keyExtractor={(item) => item.id} recycling={false}>
          {({ item }) => <ListItem>{item.id}</ListItem>}
        </List.ForEach>
      </List>
    );
    expect(hostCount()).toBe(1);
  });

  describe('host sizing', () => {
    it('sizes the host to the content when the component has no size', async () => {
      await render(<Text>Text</Text>);
      expect(hostProps()).toMatchObject({
        matchContentsHorizontal: true,
        matchContentsVertical: true,
      });
    });

    it.each([
      { name: 'Column', element: <Column /> },
      { name: 'Row', element: <Row /> },
    ])('gives a $name with no width the full width of the parent', async ({ element }) => {
      await render(element);
      expect(hostProps()).toMatchObject({
        style: { width: '100%' },
        matchContentsHorizontal: false,
        matchContentsVertical: true,
      });
    });

    it('gives a Column with only a height the full width and that height', async () => {
      await render(<Column style={{ height: 40 }} />);
      expect(hostProps()).toMatchObject({
        style: { width: '100%', height: 40 },
        matchContentsHorizontal: false,
        matchContentsVertical: false,
      });
    });

    it('gives a standalone Button its percentage width once', async () => {
      await render(<Button label="Press me" style={{ width: '50%' }} />);
      expect(hostProps()).toMatchObject({
        style: { width: '50%' },
        matchContentsHorizontal: false,
        matchContentsVertical: true,
      });
      expect(universalLayoutOf(findNativeViewProps('Button'))).toMatchObject({
        widthFraction: 1,
      });
    });

    it('gives the host the fixed width and sizes the height to the content', async () => {
      await render(<Column style={{ width: 200, padding: 8 }} />);
      expect(hostProps()).toMatchObject({
        style: { width: 200 },
        matchContentsHorizontal: false,
        matchContentsVertical: true,
      });
    });

    it('gives the host a fixed width and height', async () => {
      await render(<Row style={{ width: 200, height: 40 }} />);
      expect(hostProps()).toMatchObject({ style: { width: 200, height: 40 } });
      expect(hostProps()?.matchContentsHorizontal).toBeFalsy();
      expect(hostProps()?.matchContentsVertical).toBeFalsy();
    });

    it('resolves a percentage once, on the host', async () => {
      await render(<Column style={{ width: '50%' }} />);
      expect(hostProps()).toMatchObject({ style: { width: '50%' } });
      expect(universalLayoutOf(findNativeViewProps(columnViewName()))).toMatchObject({
        widthFraction: 1,
      });
    });

    it('fills the parent for a ScrollView', async () => {
      await render(<ScrollView />);
      expect(hostProps()).toMatchObject({ style: { flex: 1 }, useViewportSizeMeasurement: true });
    });
  });
}

function columnViewName() {
  return renderedNativeViews.mock.calls.some(([name]) => name === 'VStackView')
    ? 'VStackView'
    : 'ColumnView';
}

function universalLayoutOf(props: Record<string, unknown> | undefined) {
  const modifiers = (props?.modifiers ?? []) as { $type: string }[];
  return modifiers.find((modifier) => modifier.$type === 'universalLayout');
}
