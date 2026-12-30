import { act, render } from '@testing-library/react-native';
import * as React from 'react';

import { RoutingQueueDrainer, shouldUseTransition } from '../RoutingQueueDrainer';
import type { RoutingIntent } from '../routingQueue';
import { RoutingQueueProvider, useEnqueueRoutingIntent } from '../routingQueueContext';

function actionIntent(type: string, inTransition?: boolean): RoutingIntent {
  return { type: 'ACTION', payload: { action: { type } }, inTransition };
}

// The queue tags each intent with the id reported by the `expo-router:action-enqueued` mark.
function queued(intent: RoutingIntent) {
  return { ...intent, actionId: expect.any(Number) };
}

function navigate(event: string, inTransition?: boolean): RoutingIntent {
  return {
    type: 'NAVIGATE_TO_HREF',
    payload: { href: '/test', options: { event } },
    inTransition,
  };
}

function actionType(intent: RoutingIntent): string {
  if (intent.type !== 'ACTION') {
    throw new Error('Expected an action intent.');
  }
  return intent.payload.action.type;
}

async function renderDrainer(processIntent: (intent: RoutingIntent) => void) {
  let enqueue: ReturnType<typeof useEnqueueRoutingIntent>;

  function CaptureEnqueue() {
    enqueue = useEnqueueRoutingIntent();
    return null;
  }

  const result = await render(
    <RoutingQueueProvider>
      <CaptureEnqueue />
      <RoutingQueueDrainer processIntent={processIntent} />
    </RoutingQueueProvider>
  );

  return { ...result, enqueue: (intent: RoutingIntent) => enqueue(intent) };
}

it('isolates queue notifications from its parent', async () => {
  const parentRender = jest.fn();
  const processIntent = jest.fn();
  let enqueue: ReturnType<typeof useEnqueueRoutingIntent>;

  function Consumer() {
    enqueue = useEnqueueRoutingIntent();
    return <RoutingQueueDrainer processIntent={processIntent} />;
  }

  function Parent() {
    parentRender();
    return (
      <RoutingQueueProvider>
        <Consumer />
      </RoutingQueueProvider>
    );
  }

  await render(<Parent />);
  await act(() => enqueue(actionIntent('TEST')));

  expect(parentRender).toHaveBeenCalledTimes(1);
  expect(processIntent).toHaveBeenCalledWith(queued(actionIntent('TEST')), false);
});

it('processes a queued batch in FIFO order', async () => {
  const calls: string[] = [];
  const processIntent = jest.fn((intent: RoutingIntent) => calls.push(actionType(intent)));
  const result = await renderDrainer(processIntent);

  await act(() => {
    result.enqueue(actionIntent('FIRST'));
    result.enqueue(actionIntent('SECOND'));
    result.enqueue(actionIntent('THIRD'));
  });

  expect(calls).toEqual(['FIRST', 'SECOND', 'THIRD']);
});

it('does not process a batch twice in Strict Mode', async () => {
  const processIntent = jest.fn();
  let enqueue: ReturnType<typeof useEnqueueRoutingIntent>;

  function CaptureEnqueue() {
    enqueue = useEnqueueRoutingIntent();
    return null;
  }

  const result = await render(
    <React.StrictMode>
      <RoutingQueueProvider>
        <CaptureEnqueue />
      </RoutingQueueProvider>
    </React.StrictMode>
  );
  await act(() => enqueue(actionIntent('TEST')));
  await result.rerender(
    <React.StrictMode>
      <RoutingQueueProvider>
        <CaptureEnqueue />
        <RoutingQueueDrainer processIntent={processIntent} />
      </RoutingQueueProvider>
    </React.StrictMode>
  );

  expect(processIntent).toHaveBeenCalledTimes(1);
});

it('processes intents added while draining in a later batch', async () => {
  const processed: string[] = [];
  let enqueue: (intent: RoutingIntent) => void;
  const processIntent = jest.fn((intent: RoutingIntent) => {
    processed.push(actionType(intent));
    if (actionType(intent) === 'FIRST') {
      enqueue(actionIntent('SECOND'));
    }
  });
  const result = await renderDrainer(processIntent);
  enqueue = result.enqueue;

  await act(() => enqueue(actionIntent('FIRST')));

  expect(processed).toEqual(['FIRST', 'SECOND']);
});

it('continues after processIntent throws synchronously', async () => {
  const warning = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const processIntent = jest.fn((intent: RoutingIntent) => {
    if (actionType(intent) === 'FIRST') {
      throw new Error('failed');
    }
  });
  const result = await renderDrainer(processIntent);

  await act(() => {
    result.enqueue(actionIntent('FIRST'));
    result.enqueue(actionIntent('SECOND'));
  });

  expect(processIntent).toHaveBeenCalledTimes(2);
  expect(warning).toHaveBeenCalledWith(expect.stringContaining('failed'));
  warning.mockRestore();
});

describe(shouldUseTransition, () => {
  it.each([
    ['push', navigate('PUSH'), false],
    ['navigate', navigate('NAVIGATE'), false],
    ['replace', navigate('REPLACE'), false],
    ['dismissTo', navigate('POP_TO'), false],
    ['back', actionIntent('GO_BACK'), false],
    ['dismiss', actionIntent('POP'), false],
    ['dismissAll', actionIntent('POP_TO_TOP'), false],
    ['prefetch', navigate('PRELOAD'), true],
  ] as const)(
    'applies each transition mode and override for %s',
    (_, intent, preloadOnlyDefault) => {
      const optedIn = { ...intent, inTransition: true };
      const optedOut = { ...intent, inTransition: false };

      expect(shouldUseTransition([intent], 'always')).toBe(true);
      expect(shouldUseTransition([optedOut], 'always')).toBe(false);
      expect(shouldUseTransition([intent], 'preload-only')).toBe(preloadOnlyDefault);
      expect(shouldUseTransition([optedIn], 'preload-only')).toBe(true);
      expect(shouldUseTransition([optedOut], 'preload-only')).toBe(false);
      expect(shouldUseTransition([optedIn], 'never')).toBe(false);
    }
  );

  it('keeps the whole batch urgent when an action opts out in always mode', () => {
    expect(
      shouldUseTransition(
        [
          { type: 'NAVIGATE_TO_HREF', payload: { href: '/test', options: { event: 'PRELOAD' } } },
          { type: 'ACTION', payload: { action: { type: 'GO_BACK' } }, inTransition: false },
        ],
        'always'
      )
    ).toBe(false);
  });

  it('uses a transition for an all-preload batch in preload-only mode', () => {
    expect(
      shouldUseTransition(
        [
          { type: 'NAVIGATE_TO_HREF', payload: { href: '/first', options: { event: 'PRELOAD' } } },
          { type: 'NAVIGATE_TO_HREF', payload: { href: '/second', options: { event: 'PRELOAD' } } },
        ],
        'preload-only'
      )
    ).toBe(true);
  });

  it('keeps a preload and a default href navigation urgent in preload-only mode', () => {
    expect(
      shouldUseTransition(
        [
          { type: 'NAVIGATE_TO_HREF', payload: { href: '/first', options: { event: 'PRELOAD' } } },
          { type: 'NAVIGATE_TO_HREF', payload: { href: '/second', options: { event: 'PUSH' } } },
        ],
        'preload-only'
      )
    ).toBe(false);
  });

  it('uses a transition for a preload and an opted-in operation in either order', () => {
    const preload = navigate('PRELOAD');
    const push = navigate('PUSH', true);

    expect(shouldUseTransition([preload, push], 'preload-only')).toBe(true);
    expect(shouldUseTransition([push, preload], 'preload-only')).toBe(true);
  });
});
