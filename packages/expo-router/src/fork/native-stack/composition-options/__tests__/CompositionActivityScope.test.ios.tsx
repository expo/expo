import { act, render } from '@testing-library/react-native';
import { Activity, StrictMode, startTransition } from 'react';

import {
  CompositionActivityScope,
  CompositionContext,
  useCompositionOption,
  useCompositionRegistry,
} from '../CompositionOptionsContext';
import type { CompositionRegistry } from '../types';

jest.mock('../../../../views/useSafeLayoutEffect', () => ({
  useSafeLayoutEffect: require('react').useLayoutEffect,
}));

jest.mock('../../../../react-navigation/native', () => {
  const actual = jest.requireActual(
    '../../../../react-navigation/native'
  ) as typeof import('../../../../react-navigation/native');
  return {
    ...actual,
    useRoute: () => ({ key: 'test-route', name: 'test' }),
  };
});

describe('CompositionActivityScope', () => {
  it('keeps options while the route is hidden', async () => {
    const routes = [{ key: 'test-route' }];
    const options = { title: 'Toolbar' };
    let registry: CompositionRegistry = {};
    function Toolbar() {
      useCompositionOption(options);
      return null;
    }
    function Navigator({ mode }: { mode: 'visible' | 'hidden' }) {
      const composition = useCompositionRegistry(routes);
      registry = composition.registry;
      return (
        <CompositionContext value={composition.contextValue}>
          <Activity mode={mode}>
            <CompositionActivityScope>
              <Toolbar />
            </CompositionActivityScope>
          </Activity>
        </CompositionContext>
      );
    }

    const { rerender } = await render(<Navigator mode="visible" />);
    await act(() => rerender(<Navigator mode="hidden" />));

    expect(registry).toEqual({ 'test-route': [options] });
  });

  it('removes options of a component unmounted while the route was hidden', async () => {
    const routes = [{ key: 'test-route' }];
    const options = { title: 'Toolbar' };
    let registry: CompositionRegistry = {};
    function Toolbar() {
      useCompositionOption(options);
      return null;
    }
    function Navigator({ mode, toolbar }: { mode: 'visible' | 'hidden'; toolbar: boolean }) {
      const composition = useCompositionRegistry(routes);
      registry = composition.registry;
      return (
        <CompositionContext value={composition.contextValue}>
          <Activity mode={mode}>
            <CompositionActivityScope>{toolbar && <Toolbar />}</CompositionActivityScope>
          </Activity>
        </CompositionContext>
      );
    }

    const { rerender } = await render(<Navigator mode="visible" toolbar />);
    await act(() => rerender(<Navigator mode="hidden" toolbar />));
    await act(() => rerender(<Navigator mode="hidden" toolbar={false} />));

    expect(registry).toEqual({ 'test-route': [options] });

    await act(() => rerender(<Navigator mode="visible" toolbar={false} />));

    expect(registry).toEqual({});
  });

  it('keeps options while a transition hides the route', async () => {
    const routes = [{ key: 'test-route' }];
    const options = { title: 'Toolbar' };
    let registry: CompositionRegistry = {};
    function Toolbar() {
      useCompositionOption(options);
      return null;
    }
    function Navigator({ mode }: { mode: 'visible' | 'hidden' }) {
      const composition = useCompositionRegistry(routes);
      registry = composition.registry;
      return (
        <CompositionContext value={composition.contextValue}>
          <Activity mode={mode}>
            <CompositionActivityScope>
              <Toolbar />
            </CompositionActivityScope>
          </Activity>
        </CompositionContext>
      );
    }

    const { rerender } = await render(<Navigator mode="visible" />);
    await act(() => startTransition(() => rerender(<Navigator mode="hidden" />)));

    expect(registry).toEqual({ 'test-route': [options] });
  });

  it('removes options of a component unmounted while nested Activities hid the route', async () => {
    const routes = [{ key: 'test-route' }];
    const options = { title: 'Toolbar' };
    let registry: CompositionRegistry = {};
    function Toolbar() {
      useCompositionOption(options);
      return null;
    }
    function Navigator({
      outerMode,
      innerMode,
      toolbar,
    }: {
      outerMode: 'visible' | 'hidden';
      innerMode: 'visible' | 'hidden';
      toolbar: boolean;
    }) {
      const composition = useCompositionRegistry(routes);
      registry = composition.registry;
      return (
        <CompositionContext value={composition.contextValue}>
          <Activity mode={outerMode}>
            <CompositionActivityScope>
              <Activity mode={innerMode}>
                <CompositionActivityScope>{toolbar && <Toolbar />}</CompositionActivityScope>
              </Activity>
            </CompositionActivityScope>
          </Activity>
        </CompositionContext>
      );
    }

    const { rerender } = await render(
      <Navigator outerMode="visible" innerMode="visible" toolbar />
    );
    await act(() => rerender(<Navigator outerMode="visible" innerMode="hidden" toolbar />));
    await act(() => rerender(<Navigator outerMode="hidden" innerMode="hidden" toolbar />));

    expect(registry).toEqual({ 'test-route': [options] });

    await act(() => rerender(<Navigator outerMode="hidden" innerMode="hidden" toolbar={false} />));
    await act(() =>
      rerender(<Navigator outerMode="visible" innerMode="visible" toolbar={false} />)
    );

    expect(registry).toEqual({});
  });

  it('keeps options while the route is hidden in StrictMode', async () => {
    const routes = [{ key: 'test-route' }];
    const options = { title: 'Toolbar' };
    let registry: CompositionRegistry = {};
    function Toolbar() {
      useCompositionOption(options);
      return null;
    }
    function Navigator({ mode }: { mode: 'visible' | 'hidden' }) {
      const composition = useCompositionRegistry(routes);
      registry = composition.registry;
      return (
        <CompositionContext value={composition.contextValue}>
          <Activity mode={mode}>
            <CompositionActivityScope>
              <Toolbar />
            </CompositionActivityScope>
          </Activity>
        </CompositionContext>
      );
    }

    const { rerender } = await render(
      <StrictMode>
        <Navigator mode="visible" />
      </StrictMode>
    );

    expect(registry).toEqual({ 'test-route': [options] });

    await act(() =>
      rerender(
        <StrictMode>
          <Navigator mode="hidden" />
        </StrictMode>
      )
    );

    expect(registry).toEqual({ 'test-route': [options] });

    await act(() =>
      rerender(
        <StrictMode>
          <Navigator mode="visible" />
        </StrictMode>
      )
    );

    expect(registry).toEqual({ 'test-route': [options] });
  });

  it('removes options of a component unmounted while the route was hidden in StrictMode', async () => {
    const routes = [{ key: 'test-route' }];
    const options = { title: 'Toolbar' };
    let registry: CompositionRegistry = {};
    function Toolbar() {
      useCompositionOption(options);
      return null;
    }
    function Navigator({ mode, toolbar }: { mode: 'visible' | 'hidden'; toolbar: boolean }) {
      const composition = useCompositionRegistry(routes);
      registry = composition.registry;
      return (
        <CompositionContext value={composition.contextValue}>
          <Activity mode={mode}>
            <CompositionActivityScope>{toolbar && <Toolbar />}</CompositionActivityScope>
          </Activity>
        </CompositionContext>
      );
    }

    const { rerender } = await render(
      <StrictMode>
        <Navigator mode="visible" toolbar />
      </StrictMode>
    );
    await act(() =>
      rerender(
        <StrictMode>
          <Navigator mode="hidden" toolbar />
        </StrictMode>
      )
    );
    await act(() =>
      rerender(
        <StrictMode>
          <Navigator mode="hidden" toolbar={false} />
        </StrictMode>
      )
    );

    expect(registry).toEqual({ 'test-route': [options] });

    await act(() =>
      rerender(
        <StrictMode>
          <Navigator mode="visible" toolbar={false} />
        </StrictMode>
      )
    );

    expect(registry).toEqual({});
  });

  it('registers options of a route that mounts hidden', async () => {
    const routes = [{ key: 'test-route' }];
    const options = { title: 'Toolbar' };
    let registry: CompositionRegistry = {};
    function Toolbar() {
      useCompositionOption(options);
      return null;
    }
    function Navigator({ mode }: { mode: 'visible' | 'hidden' }) {
      const composition = useCompositionRegistry(routes);
      registry = composition.registry;
      return (
        <CompositionContext value={composition.contextValue}>
          <Activity mode={mode}>
            <CompositionActivityScope>
              <Toolbar />
            </CompositionActivityScope>
          </Activity>
        </CompositionContext>
      );
    }

    const { rerender } = await render(<Navigator mode="hidden" />);

    expect(registry).toEqual({ 'test-route': [options] });

    await act(() => rerender(<Navigator mode="visible" />));

    expect(registry).toEqual({ 'test-route': [options] });
  });

  it('replaces options that change in a route that mounted hidden', async () => {
    const routes = [{ key: 'test-route' }];
    const first = { title: 'First' };
    const second = { title: 'Second' };
    let registry: CompositionRegistry = {};
    function Toolbar({ options }: { options: { title: string } }) {
      useCompositionOption(options);
      return null;
    }
    function Navigator({
      mode,
      options,
    }: {
      mode: 'visible' | 'hidden';
      options: { title: string };
    }) {
      const composition = useCompositionRegistry(routes);
      registry = composition.registry;
      return (
        <CompositionContext value={composition.contextValue}>
          <Activity mode={mode}>
            <CompositionActivityScope>
              <Toolbar options={options} />
            </CompositionActivityScope>
          </Activity>
        </CompositionContext>
      );
    }

    const { rerender } = await render(<Navigator mode="hidden" options={first} />);
    await act(() => rerender(<Navigator mode="hidden" options={second} />));

    expect(registry).toEqual({ 'test-route': [second] });
  });

  it('removes options of a component unmounted in a route that mounted hidden', async () => {
    const routes = [{ key: 'test-route' }];
    const options = { title: 'Toolbar' };
    let registry: CompositionRegistry = {};
    function Toolbar() {
      useCompositionOption(options);
      return null;
    }
    function Navigator({ mode, toolbar }: { mode: 'visible' | 'hidden'; toolbar: boolean }) {
      const composition = useCompositionRegistry(routes);
      registry = composition.registry;
      return (
        <CompositionContext value={composition.contextValue}>
          <Activity mode={mode}>
            <CompositionActivityScope>{toolbar && <Toolbar />}</CompositionActivityScope>
          </Activity>
        </CompositionContext>
      );
    }

    const { rerender } = await render(<Navigator mode="hidden" toolbar />);

    expect(registry).toEqual({ 'test-route': [options] });

    await act(() => rerender(<Navigator mode="hidden" toolbar={false} />));

    expect(registry).toEqual({});
  });

  it('applies options that change while the route is hidden', async () => {
    const routes = [{ key: 'test-route' }];
    const first = { title: 'First' };
    const second = { title: 'Second' };
    let registry: CompositionRegistry = {};
    function Toolbar({ options }: { options: { title: string } }) {
      useCompositionOption(options);
      return null;
    }
    function Navigator({
      mode,
      options,
    }: {
      mode: 'visible' | 'hidden';
      options: { title: string };
    }) {
      const composition = useCompositionRegistry(routes);
      registry = composition.registry;
      return (
        <CompositionContext value={composition.contextValue}>
          <Activity mode={mode}>
            <CompositionActivityScope>
              <Toolbar options={options} />
            </CompositionActivityScope>
          </Activity>
        </CompositionContext>
      );
    }

    const { rerender } = await render(<Navigator mode="visible" options={first} />);
    await act(() => rerender(<Navigator mode="hidden" options={first} />));
    await act(() => rerender(<Navigator mode="hidden" options={second} />));

    expect(registry).toEqual({ 'test-route': [first, second] });

    await act(() => rerender(<Navigator mode="visible" options={second} />));

    expect(registry).toEqual({ 'test-route': [second] });
  });

  it('keeps options registered while hidden when the route shows and hides again', async () => {
    const routes = [{ key: 'test-route' }];
    const options = { title: 'Toolbar' };
    let registry: CompositionRegistry = {};
    function Toolbar() {
      useCompositionOption(options);
      return null;
    }
    function Navigator({ mode, toolbar }: { mode: 'visible' | 'hidden'; toolbar: boolean }) {
      const composition = useCompositionRegistry(routes);
      registry = composition.registry;
      return (
        <CompositionContext value={composition.contextValue}>
          <Activity mode={mode}>
            <CompositionActivityScope>{toolbar && <Toolbar />}</CompositionActivityScope>
          </Activity>
        </CompositionContext>
      );
    }

    const { rerender } = await render(<Navigator mode="visible" toolbar={false} />);
    await act(() => rerender(<Navigator mode="hidden" toolbar={false} />));
    await act(() => rerender(<Navigator mode="hidden" toolbar />));
    await act(() => rerender(<Navigator mode="visible" toolbar />));
    await act(() => rerender(<Navigator mode="hidden" toolbar />));

    expect(registry).toEqual({ 'test-route': [options] });
  });

  it('registers options of a route that mounts hidden in StrictMode', async () => {
    const routes = [{ key: 'test-route' }];
    const options = { title: 'Toolbar' };
    let registry: CompositionRegistry = {};
    function Toolbar() {
      useCompositionOption(options);
      return null;
    }
    function Navigator({ mode }: { mode: 'visible' | 'hidden' }) {
      const composition = useCompositionRegistry(routes);
      registry = composition.registry;
      return (
        <CompositionContext value={composition.contextValue}>
          <Activity mode={mode}>
            <CompositionActivityScope>
              <Toolbar />
            </CompositionActivityScope>
          </Activity>
        </CompositionContext>
      );
    }

    const { rerender } = await render(<Navigator mode="hidden" />, { wrapper: StrictMode });

    expect(registry).toEqual({ 'test-route': [options] });

    await act(() => rerender(<Navigator mode="visible" />));

    expect(registry).toEqual({ 'test-route': [options] });
  });
});
