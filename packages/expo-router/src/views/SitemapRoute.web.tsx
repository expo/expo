'use client';

import { lazy, Suspense } from 'react';

import { NoSSR } from './NoSSR';
import { getSitemapOptions } from './sitemapOptions';

const loadSitemap = () => import('./Sitemap');
const SitemapInner = lazy(() =>
  loadSitemap().then(({ SitemapInner }) => ({ default: SitemapInner }))
);
const SitemapHeader = lazy(() =>
  loadSitemap().then(({ SitemapHeader }) => ({ default: SitemapHeader }))
);

export function Sitemap() {
  return (
    <NoSSR>
      <Suspense fallback={null}>
        <SitemapInner />
      </Suspense>
    </NoSSR>
  );
}

export function getNavOptions() {
  return {
    ...getSitemapOptions(),
    header: () => (
      <Suspense fallback={null}>
        <SitemapHeader />
      </Suspense>
    ),
  };
}
