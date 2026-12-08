import { getRoutes } from '../getRoutes';

// Production SSR exports with a compiled graph replace this eager entry.
export const runtimeRouteBuilder: typeof getRoutes | null = getRoutes;
