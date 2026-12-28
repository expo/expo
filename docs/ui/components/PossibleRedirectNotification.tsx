import { PropsWithChildren, useSyncExternalStore } from 'react';

import { A, P } from '~/ui/components/Text';

type Props = PropsWithChildren<{ newUrl: string }>;

const subscribeToNothing = () => () => {};
const getServerTargetId = () => null;

function getMissingHashTargetId() {
  const hash = window.location.hash;
  const id = hash ? hash.replace('#', '') : null;
  return hash && !document.getElementById(id as string) ? id : null;
}

export default function PossibleRedirectNotification({ newUrl }: Props) {
  // We could add a listener on `window.onhashchange` but
  // I don't think this is actually needed.
  const targetId = useSyncExternalStore(
    subscribeToNothing,
    getMissingHashTargetId,
    getServerTargetId
  );

  if (targetId) {
    return (
      <div className="mt-1 rounded-3xl border border-solid border-warning bg-warning p-4">
        <P className="mb-0">
          ⚠️ The information you are looking for (addressed by <em>"{targetId}"</em>) has moved.{' '}
          <A href={`${newUrl}#${targetId}`}>Continue to the new location.</A>
        </P>
      </div>
    );
  } else {
    return null;
  }
}
