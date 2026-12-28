import { useLoaderData } from 'expo-router';
import { Suspense } from 'react';

import { LoaderData } from '@/components/LoaderData';
import { Loading } from '@/components/Loading';
import { Page } from '@/components/Page';
import { RouteDetails } from '@/components/RouteDetails';

function getSecondData() {
  return Response.json({ data: 'second' }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export { getSecondData as loader };

export default function SecondRoute() {
  return (
    <Page title="Second" testID="loaders-second">
      <Suspense fallback={<Loading />}>
        <SecondScreen />
      </Suspense>
    </Page>
  );
}

function SecondScreen() {
  const data = useLoaderData<typeof getSecondData>();
  return (
    <RouteDetails>
      <LoaderData value={data} />
    </RouteDetails>
  );
}
