// The entry component (one that uses context modules) cannot be in the same file as the
// entry side-effects, otherwise they'll be updated when files are added/removed from the
// app directory. This will cause a lot of unfortunate errors regarding HMR and Fast Refresh.
// This is because Fast Refresh is sending the entire file containing an updated component.

// This has to be the string "expo-router/_ctx" as we resolve the exact string to
// a different file in a custom resolver for bundle splitting in Node.js.
//
// @ts-ignore: Will not self-resolve without package.json:exports
import { ctx } from 'expo-router/_ctx';
import { BrowserRoot } from 'expo-router/internal/browser-root';
import { compiledRouteGraph } from 'expo-router/internal/compiled-route-data';
import 'react';

import { HeadEntryProvider } from './head/HeadEntryProvider';
import './fast-refresh';

// Must be exported or Fast Refresh won't update the context
export function App() {
  return (
    <HeadEntryProvider>
      <BrowserRoot context={ctx} compiledRouteGraph={compiledRouteGraph} />
    </HeadEntryProvider>
  );
}
