"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.hasUrlProtocolPrefix = hasUrlProtocolPrefix;
exports.isWellKnownUri = isWellKnownUri;
exports.shouldLinkExternally = shouldLinkExternally;
exports.assertSafeExternalHref = assertSafeExternalHref;
exports.parseUrlUsingCustomBase = parseUrlUsingCustomBase;
exports.safeDecodeURI = safeDecodeURI;
exports.safeDecodeURIComponent = safeDecodeURIComponent;
/**
 * Does the input string start with a valid URL scheme.
 * NOTE: Additional strictness added to ensure URLs sent in query parameters for in-app navigation are not matched.
 */
function hasUrlProtocolPrefix(href) {
    return /^([\w\d_+.-]+:)?\/\//.test(href);
}
function isWellKnownUri(href) {
    // This is a hack and we should change this to work like the web in the future where we have full confidence in the
    // ability to match URLs and send anything unmatched to the OS. The main difference between this and `hasUrlProtocolPrefix` is
    // that we don't require `//`, e.g. `mailto:` is valid and common, and `mailto://bacon` is invalid.
    return /^(https?|mailto|tel|sms|geo|maps|market|itmss?|itms-apps|content|file):/.test(href);
}
function shouldLinkExternally(href) {
    // Cheap check first to avoid regex if the href is not a path fragment.
    return !href.startsWith('.') && (hasUrlProtocolPrefix(href) || isWellKnownUri(href));
}
/**
 * The schemes that Chromium refuses as redirect targets, including its WebUI schemes, plus
 * `javascript:`. An external href on web navigates the app's own document.
 * @see https://github.com/chromium/chromium/blob/f6c457b2bf54a4e9adb389672cc25bd1506fd783/content/public/common/url_utils.cc#L85-L111
 */
const BROWSER_INTERNAL_PROTOCOLS = new Set([
    'about:',
    'blob:',
    'chrome:',
    'chrome-untrusted:',
    'content:',
    'data:',
    'devtools:',
    'file:',
    'filesystem:',
    // eslint-disable-next-line no-script-url
    'javascript:',
]);
/**
 * Throws an error with a warning for the developer when navigation must not open `href`.
 */
function assertSafeExternalHref(href) {
    let protocol;
    try {
        // On web, `//host` hrefs resolve against the page. Native callers add `https:` first.
        const base = process.env.EXPO_OS === 'web' ? window.location.href : undefined;
        protocol = new URL(href, base).protocol;
    }
    catch {
        throw new Error(`Expo Router blocked "${href}" because it is not a valid URL. Use a valid URL.`);
    }
    const isBlocked = process.env.EXPO_OS === 'web'
        ? BROWSER_INTERNAL_PROTOCOLS.has(protocol)
        : // An external href on native opens another app, so only `javascript:` is blocked.
            // eslint-disable-next-line no-script-url
            protocol === 'javascript:';
    if (!isBlocked) {
        return;
    }
    // The rest of a `data:` or `javascript:` URL is its payload, which can be very large.
    // eslint-disable-next-line no-script-url
    if (protocol === 'data:' || protocol === 'javascript:') {
        throw new Error(`Expo Router blocked a "${protocol}" URL because navigation does not allow this URL scheme. Use an http:, https: or app URL.`);
    }
    throw new Error(`Expo Router blocked "${href}" because navigation does not allow the "${protocol}" URL scheme. Use an http:, https: or app URL.`);
}
function parseUrlUsingCustomBase(href) {
    // NOTE(@kitten): This used to use a dummy base URL for parsing (phony [.] example)
    // However, this seems to get flagged since it's preserved 1:1 in the output bytecode by certain scanners
    // Instead, we use an empty `file:` URL. This will still perform `pathname` normalization, search parameter parsing
    // encoding, and all other logic, except the logic that applies to hostnames and protocols, and also not leave a
    // dummy URL in the output bytecode
    return new URL(href, 'file:');
}
// Malformed percent-encoding (e.g. `%GG`) would otherwise throw and drop the value.
function safeDecodeURI(value) {
    try {
        return typeof value === 'string' ? decodeURI(value) : value;
    }
    catch {
        // If the value is not a valid URI, return it as is
        return value;
    }
}
function safeDecodeURIComponent(value) {
    try {
        return typeof value === 'string' ? decodeURIComponent(value) : value;
    }
    catch {
        // If the value is not a valid URI component, return it as is
        return value;
    }
}
//# sourceMappingURL=url.js.map