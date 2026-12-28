import { Button } from '@expo/styleguide';
import { captureMessage } from '@sentry/browser';
import { useEffect } from 'react';

import { getRedirectPath } from '~/common/client-redirects';
import { useIsHydrated } from '~/common/useIsHydrated';
import DocumentationHead from '~/components/DocumentationHead';
import { NotFoundImage, RedirectImage, ServerErrorImage } from '~/ui/components/ErrorPage';
import { Layout } from '~/ui/components/Layout';
import { H1, P } from '~/ui/components/Text';

const REDIRECT_SUFFIX = '?redirected';

type ErrorOutcome =
  | { type: 'redirect-failed' }
  | { type: 'redirect'; path: string }
  | { type: 'not-found'; pathname: string };

function getErrorOutcome({ pathname, search }: Location): ErrorOutcome {
  if (search === REDIRECT_SUFFIX) {
    return { type: 'redirect-failed' };
  }
  const newRedirectPath = getRedirectPath(pathname);
  if (newRedirectPath !== pathname) {
    return { type: 'redirect', path: newRedirectPath };
  }
  return { type: 'not-found', pathname };
}

const Error = () => {
  const isHydrated = useIsHydrated();
  const outcome = isHydrated ? getErrorOutcome(window.location) : null;
  const redirectFailed = outcome?.type === 'redirect-failed';
  const redirectPath = outcome?.type === 'redirect' ? outcome.path : undefined;
  const notFoundPathname = outcome?.type === 'not-found' ? outcome.pathname : undefined;
  const notFound = notFoundPathname !== undefined;

  useEffect(() => {
    if (redirectFailed) {
      captureMessage(`Redirect failed`);
    }
  }, [redirectFailed]);

  useEffect(() => {
    if (notFoundPathname !== undefined) {
      captureMessage(`Page not found (404)`, {
        extra: {
          '404': notFoundPathname,
        },
      });
    }
  }, [notFoundPathname]);

  useEffect(() => {
    if (redirectPath) {
      setTimeout(() => (window.location.href = `${redirectPath}${REDIRECT_SUFFIX}`), 1200);
    }
  }, [redirectPath]);

  return (
    <Layout className="flex flex-col items-center justify-center pb-20!">
      {redirectPath && (
        <>
          <DocumentationHead title="Redirecting" />
          <RedirectImage />
          <H1 className="mt-8!">Redirecting</H1>
          {/* note(simek): "redirect-link" ID is needed for test-links script */}
          <P theme="secondary" className="mb-8 max-w-112.5 text-center" id="redirect-link">
            Just a moment…
          </P>
        </>
      )}
      {(redirectFailed || notFound) && (
        <>
          <DocumentationHead title="Not Found" />
          {redirectFailed ? <ServerErrorImage /> : <NotFoundImage />}
          <H1 className="mt-8!">404: Not Found</H1>
          {redirectFailed ? (
            <P theme="secondary" className="mb-8 max-w-112.5 text-center" id="__redirect_failed">
              We took an educated guess and tried to direct you to the right page, but it seems that
              did not work out! Maybe it doesn't exist anymore! 😔
            </P>
          ) : (
            <P theme="secondary" className="mb-8 max-w-112.5 text-center" id="__not_found">
              We couldn't find the page you were looking for. Check the URL to make sure it's
              correct and try again.
            </P>
          )}
          <Button theme="secondary" href="/">
            Return home
          </Button>
        </>
      )}
    </Layout>
  );
};

export default Error;
