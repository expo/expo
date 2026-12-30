interface Window {
  __NEXT_DATA__: any;
  NProgress: any;
  ExpoSnack: any;
  opera: string;

  __sidebarScroll: number;
  sidebarState: Record<string, boolean>;
  __expoWebMcpReady?: () => void;

  cometlyDomainOverrides?: string[];
  cometToken?: () => string;
}

interface ImportMeta {
  webpackHot?: {
    decline: (dependency: string) => void;
  };
}

declare module NodeJS {
  interface Global {
    __NEXT_DATA__: any;
  }
}

// Module declarations for non-typed libraries or types not exposed;
declare module 'prismjs/components/*';
declare module 'react-diff-view';
declare module 'react-player/lib/players/FilePlayer';
declare module 'turndown-plugin-gfm' {
  import type TurndownService from 'turndown';
  export function gfm(service: TurndownService): void;
}
