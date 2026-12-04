import { useIntl } from 'react-intl';

export const MAIN_CONTENT_ID = 'main-content';

function focusMainContentWithTemporaryTabIndex() {
  const mainContent = document.getElementById(MAIN_CONTENT_ID);
  if (!mainContent) {
    return;
  }
  mainContent.setAttribute('tabindex', '-1');
  mainContent.addEventListener(
    'blur',
    () => {
      mainContent.removeAttribute('tabindex');
    },
    { once: true }
  );
  mainContent.focus();
}

export function SkipToMainContentLink() {
  const intl = useIntl();

  return (
    <a
      href={`#${MAIN_CONTENT_ID}`}
      onClick={focusMainContentWithTemporaryTabIndex}
      className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-1000 focus:rounded-md focus:border focus:border-default focus:bg-default focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-default focus:shadow-md focus:ring-2 focus:ring-palette-blue9 focus:outline-none">
      {intl.formatMessage({ id: 'skipToMainContent' })}
    </a>
  );
}
