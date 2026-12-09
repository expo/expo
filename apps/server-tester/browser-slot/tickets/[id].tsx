import { router, useLoaderData, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

export function loader(_request: Request | undefined, params: Record<string, string | string[]>) {
  return { id: params.id };
}

export default function Ticket() {
  const { id } = useLoaderData<typeof loader>();
  const { filter } = useLocalSearchParams();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    Object.assign(window, { canGoBackInRouter: () => router.canGoBack() });
    setReady(true);
  }, []);

  return (
    <main data-ready={ready}>
      <h1>Ticket {id}</h1>
      <output>{filter}</output>
      <a href="#details">Details</a>
      <button type="button" onClick={() => router.push('/tickets/two')}>
        Open two
      </button>
      <button type="button" onClick={() => router.navigate('/tickets/one?filter=done')}>
        Change filter
      </button>
      <button type="button" onClick={() => router.prefetch('/compatibility')}>
        Prefetch compatibility
      </button>
      <button type="button" onClick={() => router.push('/compatibility')}>
        Open compatibility
      </button>
      <button
        type="button"
        onClick={() => {
          router.push('/compatibility');
          router.push('/tickets/three');
        }}>
        Open both
      </button>
      <button
        type="button"
        onClick={() =>
          router.push('/tickets/one', {
            dangerouslySingular: (_name, params) => {
              Object.assign(window, { singularMatcherCalled: true });
              return String(params.id);
            },
          })
        }>
        Open singular one
      </button>
      <button type="button" onClick={() => router.back()}>
        Back
      </button>
    </main>
  );
}
