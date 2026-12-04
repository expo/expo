import type { Href } from 'expo-router';

export const testCases = {
  startup: {
    title: 'Startup metrics',
    instructions:
      'Dispatch startup metrics for this launch. To measure a fresh launch, open this case by deep link from a stopped test build.',
  },
  background: {
    title: 'Background dispatch and restart',
    instructions:
      'Run the case, then background the app to dispatch its marker. Reopen or relaunch to compare sessions.',
  },
  offline: {
    title: 'Offline recovery',
    instructions:
      'Turn on airplane mode, run the case, and background the app. Turn airplane mode off to let Android dispatch the queued marker.',
  },
  dispatch: {
    title: 'Typed events and global attributes',
    instructions:
      'Send a warning with typed attributes, then send another event after clearing global attributes.',
  },
  burst: {
    title: 'Event burst',
    instructions: 'Send 120 indexed events.',
  },
  'dispatch-disabled': {
    title: 'Disable and resume dispatch',
    instructions: 'Run with dispatch disabled, then resume dispatch and send a new event.',
  },
  router: {
    title: 'Expo Router timings and redaction',
    instructions: 'Run the case, then open the parameterized screen, modal, or redirect.',
  },
  ignored: {
    title: 'Ignored events and metrics',
    instructions: 'Run the case to apply the filters, then open the Router screen.',
  },
  'react-navigation': {
    title: 'Standalone React Navigation',
    instructions: 'Open the native stack destination, then send the marker.',
  },
  sampled: {
    title: 'Error and feedback sampling',
    instructions: 'Send an error and feedback while ordinary events are sampled out.',
  },
  errors: {
    title: 'Reported errors and local boundary',
    instructions: 'Report handled errors and trigger a render error in a local boundary.',
  },
  'root-error': {
    title: 'Root error boundary',
    instructions:
      'Run the case, then throw at the root and background the app to dispatch the report.',
  },
  'errors-disabled': {
    title: 'Disable automatic error reporting',
    instructions:
      'Send a control error, then disable automatic reporting and trigger a second error.',
  },
  'fatal-js': {
    title: 'Fatal JavaScript error',
    instructions: 'Trigger an uncaught error, then relaunch the app to dispatch the report.',
  },
  'native-crash': {
    title: 'Native crash',
    instructions:
      'Trigger a native crash, then relaunch the app to dispatch the report. MetricKit reports require a physical iOS device.',
  },
  traces: {
    title: 'Custom spans',
    instructions:
      'Send a trace with a parent, children, a span event, an error, and a premeasured span.',
  },
  network: {
    title: 'HTTP spans and redaction',
    instructions: 'Use an HTTPS test server that serves /status/200 and /status/404.',
  },
  integrations: {
    title: 'Reanimated and JavaScript long tasks',
    instructions: 'Emit a Reanimated warning and error, and block the JavaScript thread briefly.',
  },
  image: {
    title: 'Oversized image and URL redaction',
    instructions:
      'Load an HTTPS image substantially larger than the device display, then dispatch its event.',
  },
  ota: {
    title: 'Update download and attribution',
    instructions:
      'Run the case with an update available on the configured test channel, then reload into that update.',
  },
} as const;

export type TestCaseId = keyof typeof testCases;
export type Scenario = Exclude<TestCaseId, 'offline'>;
type ExistingTest = {
  href: Href;
  title: string;
  description: string;
  caseIds?: readonly TestCaseId[];
};

type TestCatalogEntry = ExistingTest | { caseId: TestCaseId };

export const testCatalog: readonly {
  title: string;
  entries: readonly TestCatalogEntry[];
}[] = [
  {
    title: 'Startup and delivery',
    entries: [
      { caseId: 'startup' },
      { caseId: 'background' },
      { caseId: 'offline' },
      { caseId: 'dispatch' },
      {
        href: '/examples/event-flood',
        title: 'Event flood',
        description: 'High-volume log events and the repeatable 120-event burst',
        caseIds: ['burst'],
      },
      { caseId: 'dispatch-disabled' },
    ],
  },
  {
    title: 'Navigation and filtering',
    entries: [
      {
        href: '/examples/nested-stack',
        title: 'Nested stack',
        description: 'Network, heavy renders, modal navigation, timings, and filtered parameters',
        caseIds: ['router', 'ignored'],
      },
      {
        href: '/examples/preloaded',
        title: 'Preloaded',
        description: 'Prefetch screens before navigating',
      },
      {
        href: '/examples/modals',
        title: 'Modals',
        description: 'Modal, form sheet, and page sheet presentations',
      },
      { caseId: 'react-navigation' },
    ],
  },
  {
    title: 'Errors and feedback',
    entries: [
      {
        href: '/debug',
        title: 'Debug controls',
        description: 'Crashes, hangs, JavaScript errors, network requests, and log events',
        caseIds: ['errors', 'root-error', 'errors-disabled', 'fatal-js', 'native-crash'],
      },
      {
        href: '/examples/feedback',
        title: 'Feedback',
        description: 'Form sheet, thumbs, star ratings, and feedback sampling',
        caseIds: ['sampled'],
      },
    ],
  },
  {
    title: 'Traces, integrations, and updates',
    entries: [
      {
        href: '/examples/traces',
        title: 'Trace spans',
        description: 'Custom spans, HTTP requests, and URL redaction',
        caseIds: ['traces', 'network'],
      },
      {
        href: '/examples/reanimated',
        title: 'Reanimated',
        description: 'Warnings, errors, and JavaScript long tasks',
        caseIds: ['integrations'],
      },
      {
        href: '/examples/expo-image',
        title: 'Expo Image',
        description: 'Correctly sized and oversized images, and URL redaction',
        caseIds: ['image'],
      },
      { caseId: 'ota' },
    ],
  },
];

export function getTestCase(id: string) {
  return Object.hasOwn(testCases, id) ? testCases[id as TestCaseId] : undefined;
}

export function getTestCaseHref(id: TestCaseId) {
  return { pathname: '/examples/scenario', params: { id } } as const;
}

export function getLinkedTestCases(href: Href) {
  const entry = testCatalog
    .flatMap((section) => section.entries)
    .find((item): item is ExistingTest => 'href' in item && item.href === href);
  return entry?.caseIds ?? [];
}
