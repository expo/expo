/**
 * Does the input string start with a valid URL scheme.
 * NOTE: Additional strictness added to ensure URLs sent in query parameters for in-app navigation are not matched.
 */
export declare function hasUrlProtocolPrefix(href: string): boolean;
export declare function isWellKnownUri(href: string): boolean;
export declare function shouldLinkExternally(href: string): boolean;
/**
 * Throws an error with a warning for the developer when navigation must not open `href`.
 */
export declare function assertSafeExternalHref(href: string): void;
export declare function parseUrlUsingCustomBase(href: string): URL;
export declare function safeDecodeURI(value: any): any;
export declare function safeDecodeURIComponent(value: any): any;
//# sourceMappingURL=url.d.ts.map