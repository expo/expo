/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { useState } from 'react';

import { NativeTabsView } from '../NativeTabsView';
import type { NativeTabsViewProps } from '../types';

describe('Native Bottom Tabs Navigation', () => {
  it('renders tabs correctly for two elements', () => {
    const tabs: NativeTabsViewProps['tabs'] = [
      {
        name: 'index',
        options: { title: 'Index', hidden: false },
        contentRenderer: () => <div data-testid="index" />,
      },
      {
        name: 'about',
        options: { title: 'About', hidden: false },
        contentRenderer: () => <div data-testid="about" />,
      },
    ];
    render(<NativeTabsView tabs={tabs} focusedIndex={0} provenance={0} onTabChange={() => {}} />);
    expect(screen.getByTestId('index')).toBeTruthy();
    // expect(screen.queryByTestId('about')).toBeNull();
    expect(screen.getByLabelText('Main')).toMatchSnapshot();
  });

  it('uses the hidden label text as the accessible name of a tab with a badge', () => {
    const tabs: NativeTabsViewProps['tabs'] = [
      {
        name: 'index',
        options: { title: '', hiddenTitle: 'Expo logo', badgeValue: '3' },
        contentRenderer: () => null,
      },
    ];

    render(<NativeTabsView tabs={tabs} focusedIndex={0} provenance={0} onTabChange={() => {}} />);

    expect(screen.getByRole('tab', { name: 'Expo logo' })).toBeInTheDocument();
  });

  it('describes a labeled tab with its badge', () => {
    const tabs: NativeTabsViewProps['tabs'] = [
      {
        name: 'index',
        options: { title: 'Home', tabBarItemAccessibilityLabel: 'Home', badgeValue: '3' },
        contentRenderer: () => null,
      },
    ];

    render(<NativeTabsView tabs={tabs} focusedIndex={0} provenance={0} onTabChange={() => {}} />);

    expect(screen.getByRole('tab', { name: 'Home', description: '3' })).toBeInTheDocument();
  });

  it('prefers the explicit accessibility label over the hidden label text', () => {
    const tabs: NativeTabsViewProps['tabs'] = [
      {
        name: 'index',
        options: { title: '', hiddenTitle: 'Expo logo', tabBarItemAccessibilityLabel: 'Home' },
        contentRenderer: () => null,
      },
    ];

    render(<NativeTabsView tabs={tabs} focusedIndex={0} provenance={0} onTabChange={() => {}} />);

    expect(screen.getByRole('tab', { name: 'Home' })).toBeInTheDocument();
  });

  it('renders tabs correctly for three elements', () => {
    const tabs: NativeTabsViewProps['tabs'] = [
      {
        name: 'index',
        options: { title: 'Index', hidden: false },
        contentRenderer: () => <div data-testid="index" />,
      },
      {
        name: 'about',
        options: { title: 'About', hidden: false },
        contentRenderer: () => <div data-testid="about" />,
      },
      {
        name: 'tab-3',
        options: { title: 'Tab-3', hidden: false },
        contentRenderer: () => <div data-testid="tab-3"> 3</div>,
      },
    ];

    render(<NativeTabsView tabs={tabs} focusedIndex={0} provenance={0} onTabChange={() => {}} />);
    expect(screen.getAllByRole('tab')).toHaveLength(3); // Only two visible tabs
    expect(screen.getByText('Index')).toBeTruthy();
    expect(screen.getByText('Tab-3')).toBeTruthy();
    expect(screen.getByText('About')).toBeTruthy();
  });

  it.each([
    [0, 'Index', 'index'],
    [1, 'About', 'about'],
    [2, 'Tab-3', 'tab-3'],
    [3, 'Tab 4', 'tab-4'],
    [4, 'Tab 5', 'tab-5'],
    [5, 'Tab 6', 'tab-6'],
  ] as const)('mounts all six panels and selects index %i', (focusedIndex, title, activeTestId) => {
    const tabs: NativeTabsViewProps['tabs'] = [
      {
        name: 'index',
        options: { title: 'Index', hidden: false },
        contentRenderer: () => <div data-testid="index">Index</div>,
      },
      {
        name: 'about',
        options: { title: 'About', hidden: false },
        contentRenderer: () => <div data-testid="about">About</div>,
      },
      {
        name: 'tab-3',
        options: { title: 'Tab-3', hidden: false },
        contentRenderer: () => <div data-testid="tab-3">Tab 3</div>,
      },
      {
        name: 'tab-4',
        options: { title: 'Tab 4', hidden: false },
        contentRenderer: () => <div data-testid="tab-4">Tab 4</div>,
      },
      {
        name: 'tab-5',
        options: { title: 'Tab 5', hidden: false },
        contentRenderer: () => <div data-testid="tab-5">Tab 5</div>,
      },
      {
        name: 'tab-6',
        options: { title: 'Tab 6', hidden: false },
        contentRenderer: () => <div data-testid="tab-6">Tab 6</div>,
      },
    ];
    render(
      <NativeTabsView
        tabs={tabs}
        focusedIndex={focusedIndex}
        provenance={0}
        onTabChange={() => {}}
      />
    );
    expect(screen.getByTestId('index')).toBeInTheDocument();
    expect(screen.getByTestId('about')).toBeInTheDocument();
    expect(screen.getByTestId('tab-3')).toBeInTheDocument();
    expect(screen.getByTestId('tab-4')).toBeInTheDocument();
    expect(screen.getByTestId('tab-5')).toBeInTheDocument();
    expect(screen.getByTestId('tab-6')).toBeInTheDocument();
    expect(screen.getByTestId(activeTestId).parentElement).toHaveAttribute('data-state', 'active');
    expect(screen.getByRole('tab', { name: title })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByRole('tab', { selected: true })).toHaveLength(1);
  });

  it('hides and restores the tab bar without remounting the selected screen', async () => {
    const tabs: NativeTabsViewProps['tabs'] = [
      {
        name: 'index',
        options: { title: 'Index' },
        contentRenderer: () => <button>Screen action</button>,
      },
    ];
    const { rerender } = render(
      <NativeTabsView tabs={tabs} focusedIndex={0} provenance={0} onTabChange={() => {}} />
    );
    expect(screen.getByRole('tab', { name: 'Index' })).toHaveAttribute('aria-selected', 'true');
    const panel = screen.getByRole('tabpanel', { name: 'Index' });
    const screenAction = screen.getByRole('button', { name: 'Screen action' });

    rerender(
      <NativeTabsView tabs={tabs} focusedIndex={0} provenance={0} onTabChange={() => {}} hidden />
    );
    expect(screen.queryByRole('tablist', { hidden: true })).not.toBeInTheDocument();
    expect(screen.queryByRole('tabpanel', { hidden: true })).not.toBeInTheDocument();
    expect(panel).not.toHaveAttribute('aria-labelledby');
    expect(screen.getByRole('button', { name: 'Screen action' })).toBe(screenAction);

    await userEvent.tab();
    expect(screenAction).toHaveFocus();

    rerender(<NativeTabsView tabs={tabs} focusedIndex={0} provenance={0} onTabChange={() => {}} />);
    expect(screen.getByRole('tab', { name: 'Index' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'Index' })).toBe(panel);
  });

  it('reports one press when clicking another tab and one when clicking it again', async () => {
    const tabs: NativeTabsViewProps['tabs'] = [
      { name: 'home', options: {}, contentRenderer: () => null },
      { name: 'about', options: {}, contentRenderer: () => null },
    ];
    const onTabChange = jest.fn();

    function ControlledTabs() {
      const [focusedIndex, setFocusedIndex] = useState(0);
      return (
        <NativeTabsView
          tabs={tabs}
          focusedIndex={focusedIndex}
          provenance={0}
          onTabChange={(event) => {
            onTabChange(event);
            setFocusedIndex(tabs.findIndex((tab) => tab.name === event.selectedKey));
          }}
        />
      );
    }

    render(<ControlledTabs />);

    const aboutTab = screen.getByRole('tab', { name: 'about' });
    await userEvent.click(aboutTab);
    expect(aboutTab).toHaveAttribute('aria-selected', 'true');
    expect(onTabChange).toHaveBeenCalledTimes(1);
    expect(onTabChange).toHaveBeenLastCalledWith({
      selectedKey: 'about',
      provenance: 0,
      isNativeAction: true,
    });

    await userEvent.click(aboutTab);
    expect(onTabChange).toHaveBeenCalledTimes(2);
    expect(onTabChange).toHaveBeenLastCalledWith({
      selectedKey: 'about',
      provenance: 0,
      isNativeAction: true,
    });
  });

  it('reports one press per keyboard activation of the selected tab', async () => {
    const tabs: NativeTabsViewProps['tabs'] = [
      { name: 'home', options: {}, contentRenderer: () => null },
    ];
    const onTabChange = jest.fn();

    render(
      <NativeTabsView tabs={tabs} focusedIndex={0} provenance={0} onTabChange={onTabChange} />
    );

    await userEvent.tab();
    expect(screen.getByRole('tab', { name: 'home' })).toHaveFocus();
    expect(onTabChange).not.toHaveBeenCalled();

    await userEvent.keyboard('{Enter}');
    expect(onTabChange).toHaveBeenCalledTimes(1);
    expect(onTabChange).toHaveBeenLastCalledWith({
      selectedKey: 'home',
      provenance: 0,
      isNativeAction: true,
    });

    await userEvent.keyboard(' ');
    expect(onTabChange).toHaveBeenCalledTimes(2);
    expect(onTabChange).toHaveBeenLastCalledWith({
      selectedKey: 'home',
      provenance: 0,
      isNativeAction: true,
    });
  });
});

describe('Focused tab handling', () => {
  it('correctly handles focus in the app', async () => {
    const tabs: NativeTabsViewProps['tabs'] = [
      {
        name: 'index',
        options: { title: 'Index-tab', hidden: false },
        contentRenderer: () => (
          <div data-testid="index">
            <button data-testid="button-1">Button 1</button>
            <button data-testid="button-2">Button 2</button>
          </div>
        ),
      },
      {
        name: 'about',
        options: { title: 'About-tab', hidden: false },
        contentRenderer: () => (
          <div data-testid="about">
            <button data-testid="button-3">Button 3</button>
            <button data-testid="button-4">Button 4</button>
          </div>
        ),
      },
    ];

    render(<NativeTabsView tabs={tabs} focusedIndex={0} provenance={0} onTabChange={() => {}} />);

    const IndexTab = screen.getByRole('tab', { name: 'Index-tab' });
    const AboutTab = screen.getByRole('tab', { name: 'About-tab' });
    const Button1 = screen.getByTestId('button-1');
    const Button2 = screen.getByTestId('button-2');

    expect(document.body).toHaveFocus();

    await userEvent.tab();
    expect(IndexTab).toHaveFocus();
    expect(screen.getByTestId('index').parentElement).toHaveAttribute('data-state', 'active');
    expect(screen.getByTestId('about').parentElement).toHaveAttribute('data-state', 'inactive');

    await userEvent.keyboard('[ArrowRight]');
    expect(AboutTab).toHaveFocus();

    await userEvent.keyboard('[ArrowRight]');
    expect(IndexTab).toHaveFocus();

    // First tab is for the content container
    await userEvent.tab();
    await userEvent.tab();
    expect(Button1).toHaveFocus();

    await userEvent.tab();
    expect(Button2).toHaveFocus();
  });
});
