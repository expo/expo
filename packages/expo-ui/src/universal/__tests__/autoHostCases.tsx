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
import type { UniversalDimension } from '../modifierUtils';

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

export function hostCount() {
  return renderedNativeViews.mock.calls.filter(([name]) => name === 'HostView').length;
}

export function renderedNativeViewNames() {
  return renderedNativeViews.mock.calls.map(([name]) => name);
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
      await render(<Button label="Press me" />);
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

    it.each([
      { name: 'ScrollView', element: <ScrollView style={{ height: 200 }} /> },
      {
        name: 'FieldGroup',
        element: (
          <FieldGroup style={{ height: 200 }}>
            <FieldGroup.Section title="Section">
              <ListItem>Item</ListItem>
            </FieldGroup.Section>
          </FieldGroup>
        ),
      },
    ])(
      'gives a filling $name with a height the full width and that height',
      async ({ element }) => {
        await render(element);
        expectFixedHost({ width: '100%', height: 200 });
      }
    );

    it('gives a filling ScrollView with a width and a height that size', async () => {
      await render(<ScrollView style={{ width: 200, height: 200 }} />);
      expectFixedHost({ width: 200, height: 200 });
    });

    it('gives a horizontal ScrollView the full width and the height of its content', async () => {
      await render(<ScrollView direction="horizontal" />);
      expect(hostProps()).toMatchObject({
        style: { width: '100%' },
        matchContentsHorizontal: false,
        matchContentsVertical: true,
      });
      expect(hostProps()?.style?.flex).toBeUndefined();
      expect(hostProps()?.useViewportSizeMeasurement).toBeFalsy();
    });

    it('gives a horizontal ScrollView with a height the full width and that height', async () => {
      await render(<ScrollView direction="horizontal" style={{ height: 80 }} />);
      expectFixedHost({ width: '100%', height: 80 });
    });

    it.each([
      { name: 'Text', element: <Text>Text</Text> },
      { name: 'Slider', element: <Slider value={0.5} onValueChange={() => {}} /> },
      { name: 'TextInput', element: <TextInput placeholder="Type here" /> },
      { name: 'ListItem', element: <ListItem>Item</ListItem> },
      {
        name: 'Collapsible',
        element: <Collapsible isOpen={false} onOpenChange={() => {}} label="Section" />,
      },
      {
        name: 'FieldGroup.Section',
        element: (
          <FieldGroup.Section title="Section">
            <ListItem>Item</ListItem>
          </FieldGroup.Section>
        ),
      },
    ])('gives a standalone $name the full width of the parent', async ({ element }) => {
      await render(element);
      expect(hostProps()).toMatchObject({
        style: { width: '100%' },
        matchContentsHorizontal: false,
        matchContentsVertical: true,
      });
    });

    it.each([
      { name: 'Column', element: <Column />, viewNames: ['VStackView', 'ColumnView'] },
      { name: 'Row', element: <Row />, viewNames: ['HStackView', 'RowView'] },
    ])(
      'stretches a standalone $name with no width to the host width',
      async ({ element, viewNames }) => {
        await render(element);
        expect(universalLayoutOf(findRenderedViewProps(viewNames))).toMatchObject({
          widthFraction: 1,
        });
      }
    );

    it('keeps an invalid width on the component and off the host', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      await render(<Column style={{ width: 'auto' as UniversalDimension }} />);
      expect(hostProps()).toMatchObject({
        style: { width: '100%' },
        matchContentsHorizontal: false,
      });
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('invalid width on Column: auto'));
      warn.mockRestore();
    });

    it('sizes the host to the content for a Button with an invalid width', async () => {
      await render(<Button label="Press me" style={{ width: '50px' as UniversalDimension }} />);
      expect(hostProps()?.style?.width).toBeUndefined();
      expect(hostProps()).toMatchObject({ matchContentsHorizontal: true });
    });
  });
}

function expectFixedHost(style: { width: number | string; height: number | string }) {
  expect(hostProps()).toMatchObject({ style });
  expect(hostProps()?.style?.flex).toBeUndefined();
  expect(hostProps()?.useViewportSizeMeasurement).toBeFalsy();
  expect(hostProps()?.matchContentsHorizontal).toBeFalsy();
  expect(hostProps()?.matchContentsVertical).toBeFalsy();
}

function findRenderedViewProps(viewNames: string[]) {
  const call = renderedNativeViews.mock.calls.find(([name]) => viewNames.includes(name));
  return call?.[1];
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
