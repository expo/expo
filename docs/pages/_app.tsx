import { StyleguideLinkContext, ThemeProvider } from '@expo/styleguide';
import { MDXProvider } from '@mdx-js/react';
import * as Sentry from '@sentry/react';
import { MotionConfig } from 'framer-motion';
import { AppProps } from 'next/app';
import { Inter, JetBrains_Mono } from 'next/font/google';
import NextLink from 'next/link';
import { useRouter } from 'next/router';
import { IntlProvider } from 'react-intl';

import { getLocaleFromPath, messages } from '~/common/i18n';
import { preprocessSentryError } from '~/common/sentry-utilities';
import { useNProgress } from '~/common/useNProgress';
import { DocumentationPageWrapper } from '~/components/DocumentationPageWrapper';
import { buildWebsiteSchema } from '~/constants/structured-data';
import { useAnalyticsPageTracking } from '~/providers/Analytics';
import { CodeBlockSettingsProvider } from '~/providers/CodeBlockSettingsProvider';
import { CometlyPixel } from '~/providers/CometlyPixel';
import { ConsentProvider } from '~/providers/ConsentProvider';
import { TutorialChapterCompletionProvider } from '~/providers/TutorialChapterCompletionProvider';
import { ApiDataProvider } from '~/providers/api-data';
import { HreflangAlternates } from '~/ui/components/HreflangAlternates';
import { markdownComponents } from '~/ui/components/Markdown';
import { CodeSelectionCopy } from '~/ui/components/Snippet/CodeSelectionCopy';
import { StructuredData } from '~/ui/components/StructuredData';
import * as Tooltip from '~/ui/components/Tooltip';
import { WebMcpTools } from '~/ui/components/WebMcpTools/WebMcpTools';
import '@expo/styleguide/dist/expo-theme.css';
import '@expo/styleguide-search-ui/dist/expo-search-ui.css';

import '~/styles/global.css';

const isDev = process.env.NODE_ENV === 'development';

export const regularFont = Inter({
  display: 'swap',
  subsets: ['latin'],
});
export const monospaceFont = JetBrains_Mono({
  display: 'swap',
  subsets: ['latin'],
});

const sentrySensitiveKeyParts = { deny: ['forwarded', '-ip', 'remote-', 'via', '-user'] };

Sentry.init({
  dsn: 'https://1a2f5c8cec574bcea3971b74f91504d6@o30871.ingest.sentry.io/1526800',
  beforeSend: preprocessSentryError,
  environment: isDev ? 'development' : 'production',
  denyUrls: [
    /https:\/\/docs-expo-dev\.translate\.goog/,
    /https:\/\/translated\.turbopages\.org/,
    /https:\/\/docs\.expo\.dev\/index\.html/,
    /https:\/\/expo\.nodejs\.cn/,
  ],
  integrations: [
    Sentry.browserTracingIntegration({
      webVitals: { softNavigations: false, bfcacheNavigations: false },
    }),
    Sentry.extraErrorDataIntegration(),
    Sentry.browserSessionIntegration({ lifecycle: 'route' }),
  ],
  attachStacktrace: false,
  traceLifecycle: 'static',
  tracesSampleRate: 0.00001,
  replaysSessionSampleRate: 0.000005,
  replaysOnErrorSampleRate: 0.002,
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: { request: sentrySensitiveKeyParts, response: sentrySensitiveKeyParts },
    httpBodies: [],
    urlQueryParams: sentrySensitiveKeyParts,
    genAI: { inputs: false, outputs: false },
    databaseQueryData: false,
    queues: false,
    graphQL: { document: false, variables: false },
  },
});

await import('@sentry/react').then(lazyLoadedSentry => {
  Sentry.addIntegration(lazyLoadedSentry.replayIntegration());
});

const rootMarkdownComponents = {
  ...markdownComponents,
  wrapper: DocumentationPageWrapper,
};

export { reportWebVitals } from '~/providers/Analytics';

export default function App({ Component, pageProps }: AppProps) {
  const router = useRouter();
  const locale = getLocaleFromPath(router.asPath);
  useNProgress();
  useAnalyticsPageTracking();
  return (
    <>
      <StructuredData id="website" data={buildWebsiteSchema(locale)} />
      <HreflangAlternates />
      {/* oxlint-disable-next-line react/no-unknown-property */}
      <style jsx global>{`
        html,
        body,
        kbd,
        button,
        input,
        select,
        tspan,
        text {
          font-family: ${regularFont.style.fontFamily}, sans-serif;
        }
        code,
        pre,
        table.diff {
          font-family: ${monospaceFont.style.fontFamily}, monospace;
        }
      `}</style>
      <IntlProvider locale={locale} messages={messages[locale]} defaultLocale="en">
        <MotionConfig reducedMotion="user">
          <ThemeProvider>
            <StyleguideLinkContext value={NextLink}>
              <ConsentProvider>
                <CometlyPixel />
                <TutorialChapterCompletionProvider>
                  <CodeBlockSettingsProvider>
                    <MDXProvider components={rootMarkdownComponents}>
                      <Tooltip.Provider>
                        <ApiDataProvider data={pageProps.apiSectionData}>
                          <Component {...pageProps} />
                        </ApiDataProvider>
                        <CodeSelectionCopy />
                        <WebMcpTools />
                      </Tooltip.Provider>
                    </MDXProvider>
                  </CodeBlockSettingsProvider>
                </TutorialChapterCompletionProvider>
              </ConsentProvider>
            </StyleguideLinkContext>
          </ThemeProvider>
        </MotionConfig>
      </IntlProvider>
    </>
  );
}
