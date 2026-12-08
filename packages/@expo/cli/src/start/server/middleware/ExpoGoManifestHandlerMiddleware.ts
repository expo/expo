import { events } from '2g';
import type { ExpoUpdatesManifest } from '@expo/config';
import { Updates } from '@expo/config-plugins';
import accepts from 'accepts';
import crypto from 'crypto';
import type { FormEntry } from 'multitars';
import { iterableToStream, streamMultipart, multipartContentType, MultipartPart } from 'multitars';
import type { Dictionary } from 'structured-headers';
import { serializeDictionary } from 'structured-headers';

import * as Log from '../../../log';
import type { AnonymousIdentity, AnonymousScopeKey } from '../../../utils/anonymousScopeKey';
import {
  ANONYMOUS_SCOPE_KEY_CHALLENGE_HEADER,
  getAnonymousScopeKeyAsync,
  getLegacyAnonymousScopeKeyAsync,
  isValidAnonymousScopeKeyChallenge,
} from '../../../utils/anonymousScopeKey';
import { getCodeSigningInfoAsync, signManifestString } from '../../../utils/codesigning';
import { env } from '../../../utils/env';
import { CommandError } from '../../../utils/errors';
import { stripPort } from '../../../utils/url';
import type { ManifestRequestInfo } from './ManifestMiddleware';
import { ManifestMiddleware } from './ManifestMiddleware';
import { manifestDebugEvent } from './events';
import type { ForwardedRequestInfo } from './resolveForwarded';
import { parseForwardedRequestInfo } from './resolveForwarded';
import { assertRuntimePlatform, parsePlatformHeader } from './resolvePlatform';
import { resolveRuntimeVersionWithExpoUpdatesAsync } from './resolveRuntimeVersionWithExpoUpdatesAsync';
import type { ServerRequest } from './server.types';

const MULTIPART_TYPE = 'multipart/form-data';

declare module '2g' {
  interface EventRegistry {
    'manifest:served': {
      type: 'expo-go' | 'dev-client';
      runtimeVersion: string;
      sdkVersion: string | null;
    };
  }
}

const event = events('manifest');

let multipartMixedContentType = multipartContentType;
if (multipartMixedContentType.startsWith(MULTIPART_TYPE)) {
  multipartMixedContentType =
    'multipart/mixed' + multipartMixedContentType.slice(MULTIPART_TYPE.length);
}

export enum ResponseContentType {
  TEXT_PLAIN,
  APPLICATION_JSON,
  APPLICATION_EXPO_JSON,
  MULTIPART_MIXED,
}

interface ExpoGoManifestRequestInfo extends ManifestRequestInfo {
  responseContentType: ResponseContentType;
  expectSignature: string | null;
  anonymousScopeKeyChallenge?: string | null;
  isLoopbackRequest?: boolean;
}

export class ExpoGoManifestHandlerMiddleware extends ManifestMiddleware<ExpoGoManifestRequestInfo> {
  public getParsedHeaders(req: ServerRequest): ExpoGoManifestRequestInfo {
    let platform = parsePlatformHeader(req);

    if (!platform) {
      manifestDebugEvent('no_platform_header', {});
      platform = 'ios';
    }

    assertRuntimePlatform(platform);

    // Expo Updates clients explicitly accept "multipart/mixed" responses while browsers implicitly
    // accept them with "accept: */*". To make it easier to debug manifest responses by visiting their
    // URLs in a browser, we denote the response as "text/plain" if the user agent appears not to be
    // an Expo Updates client.
    const accept = accepts(req);
    const acceptedType = accept.types([
      'unknown/unknown',
      'multipart/mixed',
      'application/json',
      'application/expo+json',
      'text/plain',
    ]);

    let responseContentType;
    switch (acceptedType) {
      case 'multipart/mixed':
        responseContentType = ResponseContentType.MULTIPART_MIXED;
        break;
      case 'application/json':
        responseContentType = ResponseContentType.APPLICATION_JSON;
        break;
      case 'application/expo+json':
        responseContentType = ResponseContentType.APPLICATION_EXPO_JSON;
        break;
      default:
        responseContentType = ResponseContentType.TEXT_PLAIN;
        break;
    }

    const expectSignature = req.headers['expo-expect-signature'];
    const anonymousScopeKeyChallenge = req.headers[ANONYMOUS_SCOPE_KEY_CHALLENGE_HEADER];
    const forwarded = parseForwardedRequestInfo(req);

    return {
      responseContentType,
      platform,
      expectSignature: expectSignature ? String(expectSignature) : null,
      anonymousScopeKeyChallenge: anonymousScopeKeyChallenge
        ? String(anonymousScopeKeyChallenge)
        : null,
      // A tunnel agent or a proxy on this computer connects from a loopback address for any client. They add
      // `X-Forwarded-For`, and Expo Go does not send it.
      isLoopbackRequest:
        isLoopbackAddress(req.socket?.remoteAddress) && !req.headers['x-forwarded-for'],
      hostname: stripPort(req.headers['host']),
      protocol: forwarded?.protocol,
      forwarded,
    };
  }

  private getDefaultResponseHeaders(): Headers {
    const headers = new Headers();
    // set required headers for Expo Updates manifest specification
    headers.set('expo-protocol-version', '0');
    headers.set('expo-sfv-version', '0');
    headers.set('cache-control', 'private, max-age=0');
    return headers;
  }

  public async _getManifestResponseAsync(
    requestOptions: ExpoGoManifestRequestInfo
  ): Promise<Response> {
    const { exp, hostUri, expoGoConfig, bundleUrl } =
      await this._resolveProjectSettingsAsync(requestOptions);

    const runtimeVersion =
      (await resolveRuntimeVersionWithExpoUpdatesAsync({
        projectRoot: this.projectRoot,
        platform: requestOptions.platform,
      })) ??
      // if expo-updates can't determine runtime version, fall back to calculation from config-plugin.
      // this happens when expo-updates is installed but runtimeVersion hasn't yet been configured or when
      // expo-updates is not installed.
      (await Updates.getRuntimeVersionAsync(
        this.projectRoot,
        { ...exp, runtimeVersion: exp.runtimeVersion ?? { policy: 'sdkVersion' } },
        // TODO(@kitten): Runtime-version resolution only reads ios/android config
        // tvos/macos fall back to the shared `runtimeVersion` until they get explicit support
        requestOptions.platform as 'android' | 'ios'
      ));
    if (!runtimeVersion) {
      throw new CommandError(
        'MANIFEST_MIDDLEWARE',
        `Unable to determine runtime version for platform '${requestOptions.platform}'`
      );
    }

    const codeSigningInfo = await getCodeSigningInfoAsync(
      exp,
      requestOptions.expectSignature,
      this.options.privateKeyPath
    );

    const easProjectId = exp.extra?.eas?.projectId as string | undefined | null;
    const { scopeKey, launchAssetUrl, signManifest } = codeSigningInfo?.scopeKey
      ? { scopeKey: codeSigningInfo.scopeKey, launchAssetUrl: bundleUrl, signManifest: null }
      : await this.resolveAnonymousScopeKeyAsync({
          slug: exp.slug,
          bundleUrl,
          hostUri,
          requestOptions,
        });

    const expoUpdatesManifest: ExpoUpdatesManifest = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      runtimeVersion,
      launchAsset: {
        key: 'bundle',
        contentType: 'application/javascript',
        url: launchAssetUrl,
      },
      assets: [], // assets are not used in development
      metadata: {}, // required for the client to detect that this is an expo-updates manifest
      extra: {
        eas: {
          projectId: easProjectId ?? undefined,
        },
        expoClient: {
          ...exp,
          hostUri,
        },
        expoGo: expoGoConfig,
        scopeKey,
      },
    };
    if (signManifest) {
      expoUpdatesManifest.extra.expoGo = {
        ...expoGoConfig,
        anonymousIdentity: signManifest(JSON.stringify(expoUpdatesManifest)),
      };
    }

    const stringifiedManifest = JSON.stringify(expoUpdatesManifest);

    event('served', {
      type: 'expo-go',
      runtimeVersion,
      sdkVersion: exp.sdkVersion ?? null,
    });

    let manifestPartHeaders: { 'expo-signature': string } | undefined;
    let certificateChainBody: string | null = null;
    if (codeSigningInfo) {
      const signature = signManifestString(stringifiedManifest, codeSigningInfo);
      manifestPartHeaders = {
        'expo-signature': serializeDictionary(
          convertToDictionaryItemsRepresentation({
            keyid: codeSigningInfo.keyId,
            sig: signature,
            alg: 'rsa-v1_5-sha256',
          })
        ),
      };
      certificateChainBody = codeSigningInfo.certificateChainForResponse.join('\n');
    }

    switch (requestOptions.responseContentType) {
      case ResponseContentType.MULTIPART_MIXED: {
        return this.encodeFormDataAsync({
          stringifiedManifest,
          manifestPartHeaders,
          certificateChainBody,
        });
      }
      case ResponseContentType.APPLICATION_EXPO_JSON:
      case ResponseContentType.APPLICATION_JSON:
      case ResponseContentType.TEXT_PLAIN: {
        const headers = this.getDefaultResponseHeaders();
        headers.set(
          'content-type',
          ExpoGoManifestHandlerMiddleware.getContentTypeForResponseContentType(
            requestOptions.responseContentType
          )
        );
        if (manifestPartHeaders?.['expo-signature']) {
          headers.set('expo-signature', manifestPartHeaders['expo-signature']);
        }
        return new Response(stringifiedManifest, { status: 200, headers });
      }
    }
  }

  /**
   * Returns the scope key of a project without an owner. Expo CLI signs the manifest only for a client that sends
   * a challenge, and only when the launch asset URL and the host URI reach this dev server. The request headers
   * choose those hosts, and a relative URL resolves against the address of the server that sent the manifest,
   * so a signed manifest always has an absolute launch asset URL.
   */
  private async resolveAnonymousScopeKeyAsync({
    slug,
    bundleUrl,
    hostUri,
    requestOptions,
  }: {
    slug: string;
    bundleUrl: string;
    hostUri: string;
    requestOptions: ExpoGoManifestRequestInfo;
  }): Promise<{
    scopeKey: string;
    launchAssetUrl: string;
    signManifest: ((manifest: string) => AnonymousIdentity) | null;
  }> {
    const getLegacyAsync = async () => ({
      scopeKey: await getLegacyAnonymousScopeKeyAsync(slug),
      launchAssetUrl: bundleUrl,
      signManifest: null,
    });
    const challenge = requestOptions.anonymousScopeKeyChallenge ?? null;
    if (!isValidAnonymousScopeKeyChallenge(challenge)) {
      return getLegacyAsync();
    }

    const launchAssetUrl = getClientLaunchAssetUrl(bundleUrl, requestOptions.forwarded);
    const protocol = URL.canParse(launchAssetUrl) ? new URL(launchAssetUrl).protocol : 'http:';
    const unknownClientUrl = [launchAssetUrl, `${protocol}//${hostUri}/`].find(
      (url) =>
        !this.options.isDevServerUrl?.(url, { isLoopbackRequest: requestOptions.isLoopbackRequest })
    );
    if (unknownClientUrl) {
      warnAboutUnknownClientAddress(unknownClientUrl);
      return getLegacyAsync();
    }

    let anonymousScopeKey: AnonymousScopeKey;
    try {
      anonymousScopeKey = await getAnonymousScopeKeyAsync(slug);
    } catch (error: any) {
      warnAboutUnusableAnonymousScopeKey(error);
      return getLegacyAsync();
    }
    return {
      scopeKey: anonymousScopeKey.scopeKey,
      launchAssetUrl,
      signManifest: (manifest) => anonymousScopeKey.sign(challenge, manifest),
    };
  }

  private static getContentTypeForResponseContentType(
    responseContentType: ResponseContentType
  ): string {
    switch (responseContentType) {
      case ResponseContentType.MULTIPART_MIXED:
        return 'multipart/mixed';
      case ResponseContentType.APPLICATION_EXPO_JSON:
        return 'application/expo+json';
      case ResponseContentType.APPLICATION_JSON:
        return 'application/json';
      case ResponseContentType.TEXT_PLAIN:
        return 'text/plain';
    }
  }

  private encodeFormDataAsync({
    stringifiedManifest,
    manifestPartHeaders,
    certificateChainBody,
  }: {
    stringifiedManifest: string;
    manifestPartHeaders: { 'expo-signature': string } | undefined;
    certificateChainBody: string | null;
  }): Response {
    const parts: FormEntry[] = [
      [
        'manifest',
        new MultipartPart([stringifiedManifest], 'manifest', {
          type: 'application/json',
          headers: manifestPartHeaders,
        }),
      ],
    ];
    if (certificateChainBody && certificateChainBody.length > 0) {
      parts.push([
        'certificate_chain',
        new MultipartPart([certificateChainBody], 'certificate_chain', {
          type: 'application/x-pem-file',
        }),
      ]);
    }
    const headers = this.getDefaultResponseHeaders();
    headers.set('Content-Type', multipartMixedContentType);
    return new Response(iterableToStream(streamMultipart(parts)), { status: 200, headers });
  }
}

const warnedClientOrigins = new Set<string>();

function isLoopbackAddress(address: string | undefined): boolean {
  return !!address && (address === '::1' || /^(::ffff:)?127\./.test(address));
}

function warnAboutUnknownClientAddress(url: string) {
  const origin = URL.canParse(url) ? new URL(url).origin : url;
  if (warnedClientOrigins.has(origin)) {
    return;
  }
  warnedClientOrigins.add(origin);
  Log.warn(
    `Expo Go requested this project at ${origin}, which is not a known address of this dev server. ` +
      `Expo CLI did not sign the project's scope key, so the project uses the older anonymous scope key, and another ` +
      `dev server can claim the same storage in Expo Go. Open the project from the URL that Expo CLI shows, or set ` +
      `EXPO_PACKAGER_PROXY_URL to the address that Expo Go uses.`
  );
}

let didWarnAboutUnusableAnonymousScopeKey = false;

function warnAboutUnusableAnonymousScopeKey(error: Error) {
  if (didWarnAboutUnusableAnonymousScopeKey) {
    return;
  }
  didWarnAboutUnusableAnonymousScopeKey = true;
  Log.warn(
    `${error.message} Until then, Expo Go uses the older anonymous scope key for projects without an owner.`
  );
}

/**
 * Returns the launch asset URL as the client sees it. For a client that reports its address in the `Forwarded`
 * header, the manifest has a path-relative URL, which the client resolves against the manifest URL. The manifest
 * URL has the path of the proxy URL when the client uses the proxy.
 */
function getClientLaunchAssetUrl(
  bundleUrl: string,
  forwarded: ForwardedRequestInfo | null | undefined
): string {
  if (URL.canParse(bundleUrl) || !forwarded?.authority) {
    return bundleUrl;
  }
  const manifestUrl = new URL(`${forwarded.protocol ?? 'http'}://${forwarded.authority}/`);
  const proxyUrl = URL.canParse(env.EXPO_PACKAGER_PROXY_URL)
    ? new URL(env.EXPO_PACKAGER_PROXY_URL)
    : null;
  if (proxyUrl?.host === manifestUrl.host) {
    manifestUrl.pathname = proxyUrl.pathname.endsWith('/')
      ? proxyUrl.pathname
      : `${proxyUrl.pathname}/`;
  }
  return new URL(bundleUrl, manifestUrl).toString();
}

function convertToDictionaryItemsRepresentation(obj: { [key: string]: string }): Dictionary {
  return new Map(
    Object.entries(obj).map(([k, v]) => {
      return [k, [v, new Map()]];
    })
  );
}
