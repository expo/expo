import { mergeClasses } from '@expo/styleguide';
import { ArrowUpRightIcon } from '@expo/styleguide-icons/outline/ArrowUpRightIcon';
import { useEffect, useRef, useState } from 'react';

import { A } from '~/ui/components/Text';

const STATUS_PAGE_URL = 'https://status.expo.dev';

type Status = {
  indicator: string;
  description: string;
};

// Colors for the indicator values of the status page API.
const INDICATOR_CLASSES: Record<string, string> = {
  none: 'bg-palette-green11',
  minor: 'bg-palette-yellow10',
  major: 'bg-palette-orange10',
  critical: 'bg-palette-red10',
  maintenance: 'bg-palette-blue10',
};

let statusRequest: Promise<Status | null> | undefined;

// Requests the status once per page load. The footer on the next page uses the same result.
function fetchStatusAsync() {
  statusRequest ??= fetch(`${STATUS_PAGE_URL}/api/v2/status.json`)
    .then(response => (response.ok ? response.json() : null))
    .then(data => (data?.status?.description ? (data.status as Status) : null))
    .catch(() => null);
  return statusRequest;
}

export function SystemStatusLink() {
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const [status, setStatus] = useState<Status | null>(null);

  useEffect(function requestStatusWhenVisible() {
    const indicator = indicatorRef.current;
    if (!indicator || typeof IntersectionObserver === 'undefined') {
      return;
    }
    let isMounted = true;
    const observer = new IntersectionObserver(
      entries => {
        if (!entries.some(entry => entry.isIntersecting)) {
          return;
        }
        observer.disconnect();
        void fetchStatusAsync().then(result => {
          if (isMounted) {
            setStatus(result);
          }
        });
      },
      { rootMargin: '200px' }
    );
    observer.observe(indicator);
    return function didUnmount() {
      isMounted = false;
      observer.disconnect();
    };
  }, []);

  return (
    <A
      href={STATUS_PAGE_URL}
      openInNewTab
      isStyled
      className="flex items-center gap-2 rounded-3xl px-2 py-1 text-xs leading-[1.6] font-medium text-default hocus:bg-element hocus:opacity-100">
      <span
        ref={indicatorRef}
        aria-hidden="true"
        className={mergeClasses(
          'size-1.5 shrink-0 rounded-full bg-palette-gray9 transition-colors',
          status && INDICATOR_CLASSES[status.indicator]
        )}
      />
      {status?.description ?? 'System status'}
      <ArrowUpRightIcon aria-hidden="true" className="icon-sm text-icon-tertiary" />
    </A>
  );
}
