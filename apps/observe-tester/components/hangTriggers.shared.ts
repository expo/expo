import type { HangTrigger } from '@/components/hangTriggers.types';

// A busy loop, so the JavaScript thread cannot run anything else until it ends.
export function blockJSThread(ms: number) {
  const end = Date.now() + ms;
  while (Date.now() < end) {}
}

export const JS_THREAD_TRIGGERS: HangTrigger[] = [
  {
    id: 'js-300ms',
    title: 'Block JS thread for 300 ms',
    description: 'Shorter than the 500 ms threshold, so no event',
    run: () => blockJSThread(300),
  },
  {
    id: 'js-1s',
    title: 'Block JS thread for 1 s',
    description: 'js.long_task warning',
    run: () => blockJSThread(1000),
  },
];
