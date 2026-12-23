export type PageMetadata = {
  title?: string;
  description?: string;
  sourceCodeUrl?: string;
  packageName?: string;
  exampleName?: string;
  cliVersion?: string;
  maxHeadingDepth?: number;
  iconUrl?: string;
  /* If the page should not show up in the Algolia Docsearch results */
  hideFromSearch?: boolean;
  hideTOC?: boolean;
  platforms?: string[];
  modificationDate?: string;
  filePath?: string;
  searchRank?: number;
  searchPosition?: number;
};

/**
 * A single header from the `remark-export-headings` plugin.
 */
export type RemarkHeading = {
  id?: string;
  depth: number;
  title: string;
  type: string;
};

/**
 * Utility type. Extracts `T` type from `T[]` array.
 */
export type ElementType<T extends any[]> = T extends (infer U)[] ? U : never;

export type Url = {
  pathname: string;
};

export type NavigationType = 'section' | 'group' | 'page';

export type NavigationRoute = {
  type: NavigationType;
  name: string;
  href: string;
  as?: string;
  hidden?: boolean;
  expanded?: boolean;
  hideIcon?: boolean;
  sidebarTitle?: string;
  weight?: number;
  isNew?: boolean;
  isAlpha?: boolean;
  isBeta?: boolean;
  isPreview?: boolean;
  isDeprecated?: boolean;
  inExpoGo?: boolean;
  hasVideoLink?: boolean;
  isIndex?: boolean;
  children?: NavigationRouteWithSection[];
};

export type NavigationRouteWithSection = NavigationRoute & { section?: string };

/**
 * Available platforms supported by our APIs.
 * Temporarily it also accepts other strings for compatibility reasons.
 */
export type PlatformName =
  | 'ios'
  | 'ios-nosim'
  | 'android'
  | 'android-noemu'
  | 'web'
  | 'expo'
  | 'expo-widgets'
  | 'macos'
  | 'tvos'
  | string;

export type WithTestRequire = {
  /**
   * @internal For test usage only.
   */
  testRequire?: any;
};
