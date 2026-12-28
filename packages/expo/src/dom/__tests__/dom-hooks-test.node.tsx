// `.node.tsx` on purpose: runs in the Jest Node project (`testEnvironment: 'node'`)
// where `window` is undefined and `react-dom/server` has `MessageChannel`, matching static web SSR.
import type { ReactElement, Ref } from 'react';

import { IS_DOM, useDOMImperativeHandle } from '../dom';
import type { DOMImperativeFactory } from '../dom.types';

const { renderToStaticMarkup } = require('react-dom/server') as {
  renderToStaticMarkup: (element: ReactElement) => string;
};

interface TestImperativeHandle extends DOMImperativeFactory {
  ping: () => void;
}

function ImperativeComponent({ ref }: { ref?: Ref<TestImperativeHandle> }) {
  useDOMImperativeHandle<TestImperativeHandle>(
    ref ?? null,
    () => ({
      ping: () => {},
    }),
    []
  );

  return <div id="imperative">rendered</div>;
}

describe('useDOMImperativeHandle', () => {
  it('renders during SSR when window is undefined', () => {
    expect(typeof window).toBe('undefined');
    expect(IS_DOM).toBe(false);

    const ref = { current: null };
    const html = renderToStaticMarkup(<ImperativeComponent ref={ref} />);

    expect(html).toBe('<div id="imperative">rendered</div>');
  });
});
