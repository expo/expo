import { useRouter } from 'next/compat/router';
import { PropsWithChildren } from 'react';

import { useIsHydrated } from '~/common/useIsHydrated';
import { InlineHelp } from '~/ui/components/InlineHelp';

type Props = PropsWithChildren<{
  showForQuery?: string;
}>;

export default function RedirectNotification({ showForQuery = 'redirected', children }: Props) {
  const router = useRouter();
  const isHydrated = useIsHydrated();
  const referrer = isHydrated ? document.referrer : '';
  const isFromSdk = referrer.endsWith('/sdk') || referrer.endsWith('/sdk/');
  const visible = isHydrated && !isFromSdk && Boolean(router?.query.hasOwnProperty(showForQuery));

  if (visible) {
    return <InlineHelp type="warning">{children}</InlineHelp>;
  }

  return null;
}
