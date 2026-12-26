import { render } from '@testing-library/react-native';

import { DateTimePicker } from '..';

const mockNativeViewFn = jest.fn();
const mockHostFn = jest.fn();

// Host reads the native Material palette; these tests only look at the props it receives.
jest.mock('../../../jetpack-compose/Host', () => ({
  Host: ({ children, ...props }: { children: React.ReactNode }) => {
    mockHostFn(props);
    return children;
  },
}));

jest.mock('expo', () => ({
  requireNativeView: jest.fn((moduleName, viewName) => {
    const { View } = require('react-native');
    const { createElement } = require('react');
    const MockView = (props: any) => {
      mockNativeViewFn(viewName, props);
      return createElement(View, props);
    };
    return MockView;
  }),
}));

beforeEach(() => {
  mockNativeViewFn.mockClear();
  mockHostFn.mockClear();
});

function getNativeProps(viewName: string) {
  return mockNativeViewFn.mock.calls.find(([name]) => name === viewName)?.[1];
}

describe('DateTimePicker (Android)', () => {
  const value = new Date(2026, 7, 14);

  it('hides the title and headline when inline, like iOS', async () => {
    await render(<DateTimePicker value={value} presentation="inline" />);

    expect(getNativeProps('DateTimePickerView')).toEqual(
      expect.objectContaining({ showTitle: false, showHeadline: false })
    );
  });

  it('has no container color when inline, like iOS', async () => {
    await render(<DateTimePicker value={value} presentation="inline" />);

    expect(getNativeProps('DateTimePickerView')).toEqual(
      expect.objectContaining({ elementColors: { containerColor: 'transparent' } })
    );
  });

  it('keeps the dialog title and headline', async () => {
    await render(<DateTimePicker value={value} presentation="dialog" />);

    const props = getNativeProps('DatePickerDialogView');
    expect(props).toBeDefined();
    expect(props).not.toHaveProperty('showTitle');
    expect(props).not.toHaveProperty('showHeadline');
  });

  it('shows the time input in the time dialog for the spinner display', async () => {
    await render(<DateTimePicker value={value} mode="time" display="spinner" />);

    expect(getNativeProps('TimePickerDialogView')).toEqual(
      expect.objectContaining({ variant: 'input' })
    );
  });

  it.each([
    ['default', true],
    ['clock', true],
    ['spinner', false],
  ] as const)(
    'sets the time dialog variant toggle for the %s display',
    async (display, showVariantToggle) => {
      await render(<DateTimePicker value={value} mode="time" display={display} />);

      expect(getNativeProps('TimePickerDialogView')).toEqual(
        expect.objectContaining({ showVariantToggle })
      );
    }
  );

  it.each([
    ['inline', 'DateTimePickerView'],
    ['dialog', 'DatePickerDialogView'],
  ] as const)('passes locale to the %s date picker', async (presentation, viewName) => {
    await render(<DateTimePicker value={value} presentation={presentation} locale="fr_FR" />);

    expect(getNativeProps(viewName)).toEqual(expect.objectContaining({ locale: 'fr_FR' }));
  });

  it('does not pass locale to the time dialog', async () => {
    await render(<DateTimePicker value={value} mode="time" locale="fr_FR" />);

    expect(getNativeProps('TimePickerDialogView')).not.toHaveProperty('locale');
  });

  it.each(['inline', 'dialog'] as const)(
    'applies themeVariant as the %s picker color scheme',
    async (presentation) => {
      await render(
        <DateTimePicker value={value} presentation={presentation} themeVariant="dark" />
      );

      expect(mockHostFn).toHaveBeenCalledWith(expect.objectContaining({ colorScheme: 'dark' }));
    }
  );
});
