import { useLoaderData, useNavigation } from 'expo-router';

if (typeof window !== 'undefined') {
  Object.assign(window, { compatibilityModuleLoaded: true });
}

export function loader() {
  return { title: 'Compatibility' };
}

export default function CompatibilityRoute() {
  useNavigation();
  const { title } = useLoaderData<typeof loader>();
  return <h1>{title}</h1>;
}
