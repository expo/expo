import type { MouseEvent } from 'react';
import { useIntl } from 'react-intl';

export const MAIN_CONTENT_ID = 'main-content';

function focusMainContentWithTemporaryTabIndex(event: MouseEvent<HTMLAnchorElement>) {
  const mainContent = document.getElementById(MAIN_CONTENT_ID);
  if (!mainContent) {
    return;
  }
  event.preventDefault();
  mainContent.setAttribute('tabindex', '-1');
  mainContent.focus();
  if (document.activeElement !== mainContent) {
    mainContent.removeAttribute('tabindex');
    return;
  }
  mainContent.addEventListener(
    'blur',
    () => {
      mainContent.removeAttribute('tabindex');
    },
    { once: true }
  );
}

export function SkipToMainContentLink() {
  const intl = useIntl();

  return (
    <a
      href={`#${MAIN_CONTENT_ID}`}
      onClick={focusMainContentWithTemporaryTabIndex}
      className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-1000 focus:rounded-md focus:border focus:border-default focus:bg-default focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-default focus:shadow-md">
      {intl.formatMessage({ id: 'skipToMainContent' })}
    </a>
  );
}
