import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import { computeNightlyTarballURL } from './Artifacts';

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
    VERSION,
    'Debug',
    'react',
    'react-native-artifacts',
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
