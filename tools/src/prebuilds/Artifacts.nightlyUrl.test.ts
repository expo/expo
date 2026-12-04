import fs from 'fs-extra';
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import os from 'os';
import path from 'path';

import { Artifacts, computeNightlyTarballURL } from './Artifacts';

const VERSION = '0.90.0-nightly-20261130-868828f0d';
const SNAPSHOT_DIR = `https://central.sonatype.com/repository/maven-snapshots/com/facebook/react/react-native-artifacts/${VERSION}-SNAPSHOT`;

const originalFetch = globalThis.fetch;

function stubFetch(body: string, status = 200): string[] {
  const requestedUrls: string[] = [];
  globalThis.fetch = async (input: string | URL | Request) => {
    requestedUrls.push(String(input));
    return new Response(body, { status });
  };
  return requestedUrls;
}

function computeCoreDebugUrl(): Promise<string | null> {
  return computeNightlyTarballURL(
    Artifacts.ReactNativeArtifactConfig,
    VERSION,
    'reactnative-core-debug.tar.gz'
  );
}

describe('computeNightlyTarballURL', () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('builds the timestamped snapshot URL from maven-metadata.xml', async () => {
    const requestedUrls = stubFetch(`<metadata>
  <versioning>
    <snapshot>
      <timestamp>20261130.041721</timestamp>
      <buildNumber>1</buildNumber>
    </snapshot>
    <lastUpdated>20261130041721</lastUpdated>
  </versioning>
</metadata>`);

    assert.equal(
      await computeCoreDebugUrl(),
      `${SNAPSHOT_DIR}/react-native-artifacts-${VERSION}-20261130.041721-1-reactnative-core-debug.tar.gz`
    );
    assert.deepEqual(requestedUrls, [`${SNAPSHOT_DIR}/maven-metadata.xml`]);
  });

  it('returns null when the metadata request fails', async () => {
    stubFetch('Not Found', 404);
    assert.equal(await computeCoreDebugUrl(), null);
  });

  it('returns null when the metadata request throws', async () => {
    globalThis.fetch = async () => {
      throw new TypeError('fetch failed');
    };
    assert.equal(await computeCoreDebugUrl(), null);
  });

  it('returns null when the snapshot block has no timestamp or build number', async () => {
    stubFetch(`<metadata>
  <timestamp>20261130.041721</timestamp>
  <buildNumber>1</buildNumber>
  <versioning>
    <snapshot></snapshot>
  </versioning>
</metadata>`);
    assert.equal(await computeCoreDebugUrl(), null);
  });
});

describe('Artifacts.downloadArtifactAsync with a nightly version', () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('fetches maven-metadata.xml once', async () => {
    const metadataUrl = `${SNAPSHOT_DIR}/maven-metadata.xml`;
    const requestedUrls: string[] = [];
    globalThis.fetch = async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url === metadataUrl) {
        return new Response(
          '<metadata><versioning><snapshot><timestamp>20261130.041721</timestamp><buildNumber>1</buildNumber></snapshot></versioning></metadata>'
        );
      }
      if (url.startsWith(SNAPSHOT_DIR)) {
        return new Response(null, { status: init?.method === 'HEAD' ? 200 : 500 });
      }
      return new Response(null, { status: 404 });
    };
    const outputPath = await fs.mkdtemp(path.join(os.tmpdir(), 'artifacts-nightly-'));
    try {
      await assert.rejects(
        Artifacts.downloadArtifactAsync(Artifacts.ReactNativeArtifactConfig, {
          version: VERSION,
          buildType: 'Debug',
          outputPath,
        }),
        /Failed to download tarball/
      );
    } finally {
      await fs.remove(outputPath);
    }
    assert.equal(requestedUrls.filter((url) => url === metadataUrl).length, 1);
  });
});
