/* oxlint-disable no-console */
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const PORT = 8788;
const BASE_URL = `http://localhost:${PORT}`;

const TEST_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'expo-docs-worker-test-'));

let wranglerProcess: ChildProcess | null = null;
let workerOutput = '';
const NATIVE_TABS = '/versions/latest/sdk/router/native-tabs/';

function waitForReady(process: ChildProcess, timeoutMs = 30000): Promise<void> {
  return new Promise((resolve, reject) => {
    let output = '';

    const timeout = setTimeout(() => {
      reject(new Error(`Wrangler did not start within ${timeoutMs / 1000}s\n${output}`));
    }, timeoutMs);

    const onData = (data: Buffer) => {
      const chunk = data.toString();
      output += chunk;

      // Wrangler prints "Ready on http://localhost:PORT" when ready
      if (chunk.includes('Ready on')) {
        clearTimeout(timeout);
        process.stdout?.off('data', onData);
        process.stderr?.off('data', onData);
        resolve();
      }
    };

    process.stdout?.on('data', onData);
    process.stderr?.on('data', onData);

    process.on('exit', code => {
      clearTimeout(timeout);
      reject(new Error(`Wrangler exited with code ${code}\n${output}`));
    });
  });
}

async function cleanupAsync(): Promise<void> {
  if (wranglerProcess) {
    wranglerProcess.kill();
    wranglerProcess = null;
  }
  if (fs.existsSync(TEST_DIR)) {
    fs.rmSync(TEST_DIR, { recursive: true, force: true });
  }
}

function setupTestDirectory(): void {
  console.log('\n--- Setting up test directory ---');

  fs.mkdirSync(`${TEST_DIR}/test-page`, { recursive: true });
  fs.mkdirSync(`${TEST_DIR}/html-only-page`, { recursive: true });
  fs.mkdirSync(`${TEST_DIR}/bare/upgrade/52-to-57`, { recursive: true });
  fs.mkdirSync(`${TEST_DIR}/router/basics/navigation-layouts`, { recursive: true });

  // Copy worker files, including the real _redirects: its /*.md wildcard
  // rewrite shapes how .md URLs resolve, so tests must run against it
  const routesContent = fs.readFileSync('public/_routes.json', 'utf8');
  const workerContent = `
import worker from ${JSON.stringify(path.resolve('public/_worker.js'))};

const AI = {
  gateway(id) {
    return {
      async run({ provider, endpoint, query: { state, questions } }, { signal }) {
        if (provider !== 'workers-ai' || endpoint !== 'run/typesafe/jev' || id !== 'default' || !(signal instanceof AbortSignal)) {
          throw new Error('Unexpected AI Gateway request');
        }
        signal.throwIfAborted();
        const choice = ['/router/basics/tabs/', '/router/layouts/tabs/'].includes(state.path)
          ? ${JSON.stringify(NATIVE_TABS)}
          : 'none_of_the_above';
        return Response.json({
          state: 'Completed',
          result: {
            answers: Object.fromEntries(Object.entries(questions).map(([id, question]) => [id, {
              type: 'choice',
              choice,
              confidence: 0.95,
              probabilities: Object.fromEntries(Object.keys(question.criteria).map(option => [
                option, option === choice ? 1 : 0,
              ])),
            }])),
          },
        });
      },
    };
  },
};
export default {
  fetch(request, env) {
    return worker.fetch(request, { ...env, AI });
  },
};
`;
  const redirectsContent =
    '/slash-only-redirect/ /router/basics/navigation-layouts 301\n' +
    fs.readFileSync('public/_redirects', 'utf8');

  fs.writeFileSync(`${TEST_DIR}/_routes.json`, routesContent);
  fs.writeFileSync(`${TEST_DIR}/_worker.js`, workerContent);
  fs.writeFileSync(`${TEST_DIR}/_redirects`, redirectsContent);
  fs.copyFileSync('public/_headers', `${TEST_DIR}/_headers`);
  // The test configuration has no AI binding, so tests never make billable requests.
  fs.writeFileSync(
    `${TEST_DIR}/wrangler.toml`,
    'name = "docs-worker-test"\ncompatibility_date = "2026-02-07"\npages_build_output_dir = "."\n'
  );
  fs.writeFileSync(
    `${TEST_DIR}/404.html`,
    '<html><head><link rel="canonical" href="https://docs.expo.dev/404/"></head><body>Page not found</body></html>'
  );
  fs.writeFileSync(
    `${TEST_DIR}/_url-recovery.json`,
    JSON.stringify([
      { path: NATIVE_TABS, title: 'Router Native tabs', description: 'Native tab layouts' },
      { path: '/html-only-page/', title: 'HTML only', description: '' },
    ])
  );
  fs.mkdirSync(`${TEST_DIR}${NATIVE_TABS}`, { recursive: true });
  fs.writeFileSync(`${TEST_DIR}${NATIVE_TABS}index.html`, '<html><body>Native tabs</body></html>');
  fs.writeFileSync(`${TEST_DIR}${NATIVE_TABS}index.md`, '# Native tabs');
  fs.writeFileSync(`${TEST_DIR}/index.html`, '<html><body><h1>Test Page</h1></body></html>');
  fs.writeFileSync(
    `${TEST_DIR}/test-page/index.html`,
    '<html><head><link rel="canonical" href="https://docs.expo.dev/test-page/"></head><body><h1>Test Page HTML</h1></body></html>'
  );
  fs.writeFileSync(
    `${TEST_DIR}/test-page/index.md`,
    '# Test Markdown Content\n\nThis is test content.'
  );
  // Page with HTML but no .md — for fallback testing
  fs.writeFileSync(
    `${TEST_DIR}/html-only-page/index.html`,
    '<html><body><h1>HTML Only Page</h1></body></html>'
  );
  // Upgrade helper page with a default index.md and one version-pair file
  fs.writeFileSync(
    `${TEST_DIR}/bare/upgrade/index.html`,
    '<html><body><h1>Upgrade Helper HTML</h1></body></html>'
  );
  fs.writeFileSync(`${TEST_DIR}/bare/upgrade/index.md`, '# Default Upgrade Markdown');
  fs.writeFileSync(`${TEST_DIR}/bare/upgrade/52-to-57/index.md`, '# Upgrade Pair 52 To 57');
  fs.writeFileSync(
    `${TEST_DIR}/router/basics/navigation-layouts/index.html`,
    '<html><head><link rel="canonical" href="https://docs.expo.dev/router/basics/navigation-layouts/"></head><body><h1>Navigation layouts</h1></body></html>'
  );
  fs.writeFileSync(
    `${TEST_DIR}/router/basics/navigation-layouts/index.md`,
    '# Navigation layouts\n\nMoved router layout page.'
  );
  fs.writeFileSync(`${TEST_DIR}/asset.js`, 'export {};');
  fs.mkdirSync(`${TEST_DIR}/versions/v99.0.0/sdk/thing`, { recursive: true });
  fs.writeFileSync(
    `${TEST_DIR}/versions/v99.0.0/sdk/thing/index.html`,
    '<html><head><link rel="canonical" href="https://docs.expo.dev/versions/latest/sdk/thing/"></head><body><h1>Thing</h1></body></html>'
  );
  fs.writeFileSync(`${TEST_DIR}/versions/v99.0.0/sdk/thing/index.md`, '# Thing');

  console.log('✓ Test directory created');
}

async function startWranglerAsync(): Promise<void> {
  console.log('\n--- Starting wrangler pages dev ---');

  wranglerProcess = spawn('wrangler', ['pages', 'dev', '--port', String(PORT)], {
    cwd: TEST_DIR,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  // Wait for "Ready on" message in stdout/stderr
  wranglerProcess.stdout?.on('data', chunk => {
    workerOutput += chunk;
  });
  wranglerProcess.stderr?.on('data', chunk => {
    workerOutput += chunk;
  });
  await waitForReady(wranglerProcess);

  console.log('✓ Wrangler started');
}

async function testHttpResponseAsync(): Promise<void> {
  console.log('\n--- Testing HTTP responses ---');

  const response = await fetch(BASE_URL);
  if (!response.ok) {
    throw new Error(`Server not responding: HTTP ${response.status}`);
  }
  console.log(`✓ Server responds with HTTP ${response.status}`);
}

async function testDirectMarkdownAccessAsync(): Promise<void> {
  console.log('\n--- Testing direct .md file access ---');

  const response = await fetch(`${BASE_URL}/test-page/index.md`);

  if (!response.ok) {
    throw new Error(`Direct .md request failed: HTTP ${response.status}`);
  }

  const body = await response.text();

  if (!body.includes('Test Markdown Content')) {
    throw new Error('Direct .md request did not return markdown content');
  }
  if (
    response.headers.get('Link') !==
      '</llms.txt>; rel="llms-txt", </sitemap.xml>; rel="sitemap", <https://docs.expo.dev/test-page/>; rel="canonical"' ||
    response.headers.get('X-Llms-Txt') !== '/llms.txt'
  ) {
    throw new Error(
      `Direct .md response lost the asset discovery headers, got: ${response.headers.get('Link')}`
    );
  }
  console.log('✓ Direct .md file request serves content correctly');
}

async function testMarkdownCanonicalAsync(): Promise<void> {
  console.log('\n--- Testing the canonical link of .md copies ---');

  const cases = [
    { route: '/test-page.md', canonical: 'https://docs.expo.dev/test-page/' },
    { route: '/test-page/index.md', canonical: 'https://docs.expo.dev/test-page/' },
    {
      route: '/versions/v99.0.0/sdk/thing.md',
      canonical: 'https://docs.expo.dev/versions/latest/sdk/thing/',
    },
    { route: '/bare/upgrade/52-to-57/index.md', canonical: null },
  ];
  for (const { route, canonical } of cases) {
    for (const method of ['GET', 'HEAD']) {
      const response = await fetch(`${BASE_URL}${route}`, { method });
      const link = response.headers.get('Link') ?? '';
      const found = /<([^>]+)>;\s*rel="canonical"/.exec(link)?.[1] ?? null;
      if (response.status !== 200 || found !== canonical || !link.includes('rel="llms-txt"')) {
        throw new Error(
          `Expected ${method} ${route} to name canonical ${canonical}, got: HTTP ${response.status} Link: ${link}`
        );
      }
    }
  }
  console.log("✓ A page's .md copy names the canonical URL from the page's HTML");
  console.log('✓ A .md file without an HTML page names no canonical');
}

async function testMarkdownContentNegotiationAsync(): Promise<void> {
  console.log('\n--- Testing markdown content negotiation ---');

  // Without Accept: text/markdown, should serve HTML
  const htmlResponse = await fetch(`${BASE_URL}/test-page`);
  const htmlBody = await htmlResponse.text();

  if (!htmlBody.includes('Test Page HTML')) {
    throw new Error('Expected HTML content for normal request, got: ' + htmlBody.slice(0, 200));
  }
  console.log('✓ Normal request serves HTML');

  if (!varyTokens(htmlResponse).includes('accept')) {
    throw new Error(
      `Expected Vary header listing Accept on the HTML variant, got: ${htmlResponse.headers.get('vary') ?? '(absent)'}`
    );
  }
  console.log('✓ HTML variant of a negotiated page returns Vary: Accept');

  // With Accept: text/markdown, should serve markdown
  const mdResponse = await fetch(`${BASE_URL}/test-page`, {
    headers: { Accept: 'text/markdown' },
  });

  const mdContentType = mdResponse.headers.get('content-type') ?? '';
  const mdBody = await mdResponse.text();

  if (!mdBody.includes('Test Markdown Content')) {
    throw new Error('Worker did not serve markdown content');
  }
  console.log('✓ Accept: text/markdown request serves markdown content');

  if (!mdContentType.includes('text/markdown')) {
    throw new Error(`Expected Content-Type text/markdown, got: ${mdContentType}`);
  }
  console.log('✓ Accept: text/markdown request returns correct Content-Type');

  if (!varyTokens(mdResponse).includes('accept')) {
    throw new Error(
      `Expected Vary header listing Accept, got: ${mdResponse.headers.get('vary') ?? '(absent)'}`
    );
  }
  console.log('✓ Accept: text/markdown request returns Vary: Accept');

  const etag = mdResponse.headers.get('etag');
  if (!etag) {
    throw new Error('Expected an ETag for negotiated Markdown');
  }
  const conditional = await fetch(`${BASE_URL}/test-page`, {
    headers: { Accept: 'text/markdown', 'If-None-Match': etag },
  });
  if (conditional.status !== 304 || (await conditional.text()) !== '') {
    throw new Error(`Expected an empty HTTP 304 for unchanged Markdown, got ${conditional.status}`);
  }
  if (!varyTokens(conditional).includes('accept')) {
    throw new Error('Expected Vary: Accept on the Markdown 304');
  }
  console.log('✓ Conditional Markdown requests preserve HTTP 304 and Vary: Accept');
}

function varyTokens(response: Response): string[] {
  return (response.headers.get('vary') ?? '').split(',').map(token => token.trim().toLowerCase());
}

async function testMarkdownNotFoundAsync(): Promise<void> {
  console.log('\n--- Testing markdown 404 responses ---');

  // Page with HTML but no .md should 404 when markdown is requested
  const missingMd = await fetch(`${BASE_URL}/html-only-page`, {
    headers: { Accept: 'text/markdown' },
  });

  if (missingMd.status !== 404) {
    throw new Error(`Expected 404 for missing .md, got: HTTP ${missingMd.status}`);
  }
  console.log('✓ Missing .md file returns 404');

  if (!varyTokens(missingMd).includes('accept')) {
    throw new Error(
      `Expected Vary header listing Accept on the markdown 404, got: ${missingMd.headers.get('vary') ?? '(absent)'}`
    );
  }
  console.log('✓ Markdown 404 response includes Vary: Accept');

  const missingMdType = missingMd.headers.get('content-type') ?? '';

  if (!missingMdType.includes('text/markdown')) {
    throw new Error(`Expected markdown Content-Type on the 404, got: ${missingMdType}`);
  }

  const missingMdBody = await missingMd.text();

  if (!missingMdBody.includes('/llms.txt') || !missingMdBody.includes('/sitemap.xml')) {
    throw new Error(
      `Expected recovery links on the markdown 404, got: ${missingMdBody.slice(0, 200)}`
    );
  }
  console.log('✓ Markdown 404 responds with a markdown body and recovery links');

  // Nonexistent page should also 404
  const notFound = await fetch(`${BASE_URL}/nonexistent-page`, {
    headers: { Accept: 'text/markdown' },
  });

  if (notFound.status !== 404) {
    throw new Error(`Expected 404 for nonexistent page, got: HTTP ${notFound.status}`);
  }
  console.log('✓ Nonexistent page returns 404');
}

async function testAcceptQualityValuesAsync(): Promise<void> {
  console.log('\n--- Testing Accept header q-values ---');

  const htmlPreferred = await fetch(`${BASE_URL}/test-page`, {
    headers: { Accept: 'text/html;q=0.9, text/markdown;q=0.1' },
  });
  const htmlPreferredBody = await htmlPreferred.text();

  if (!htmlPreferredBody.includes('Test Page HTML')) {
    throw new Error(
      'Expected HTML when it carries the higher q, got: ' + htmlPreferredBody.slice(0, 200)
    );
  }
  console.log('✓ HTML with the higher q is served over markdown');

  const markdownRejected = await fetch(`${BASE_URL}/test-page`, {
    headers: { Accept: 'text/markdown;q=0, text/html' },
  });
  const markdownRejectedBody = await markdownRejected.text();

  if (!markdownRejectedBody.includes('Test Page HTML')) {
    throw new Error(
      'Expected HTML when markdown has q=0, got: ' + markdownRejectedBody.slice(0, 200)
    );
  }
  console.log('✓ Markdown with q=0 is never served');

  const markdownPreferred = await fetch(`${BASE_URL}/test-page`, {
    headers: { Accept: 'text/markdown;q=0.9, text/html;q=0.1' },
  });
  const markdownPreferredBody = await markdownPreferred.text();

  if (!markdownPreferredBody.includes('Test Markdown Content')) {
    throw new Error(
      'Expected markdown when it carries the higher q, got: ' + markdownPreferredBody.slice(0, 200)
    );
  }
  console.log('✓ Markdown with the higher q is served');
}

async function testAiUserAgentMarkdownAsync(): Promise<void> {
  console.log('\n--- Testing markdown for AI user agents ---');

  const aiUserAgents = [
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot',
    'Claude-User/1.0',
    'Perplexity-User/1.0',
  ];

  for (const userAgent of aiUserAgents) {
    const response = await fetch(`${BASE_URL}/test-page`, {
      headers: { 'User-Agent': userAgent, Accept: 'text/html' },
    });
    const contentType = response.headers.get('content-type') ?? '';
    const body = await response.text();

    if (!contentType.includes('text/markdown') || !body.includes('Test Markdown Content')) {
      throw new Error(`Expected markdown for "${userAgent}", got: ${contentType}`);
    }
    if (!varyTokens(response).includes('user-agent')) {
      throw new Error(
        `Expected Vary header listing User-Agent, got: ${response.headers.get('vary') ?? '(absent)'}`
      );
    }
    console.log(`✓ ${userAgent.match(/[\w-]+-User/)?.[0]} gets markdown when it requests HTML`);
  }

  const expectations = [
    { route: '/html-only-page', userAgent: 'Claude-User/1.0', status: 200 },
    { route: '/nonexistent-page', userAgent: 'Claude-User/1.0', status: 404 },
    { route: '/test-page', userAgent: 'ClaudeBot/1.0', status: 200 },
    { route: '/test-page', userAgent: 'Mozilla/5.0 (Macintosh) Chrome/157.0', status: 200 },
  ];

  for (const { route, userAgent, status } of expectations) {
    const response = await fetch(`${BASE_URL}${route}`, {
      headers: { 'User-Agent': userAgent, Accept: 'text/html' },
    });
    const contentType = response.headers.get('content-type') ?? '';

    if (response.status !== status || !contentType.includes('text/html')) {
      throw new Error(
        `Expected an HTML ${status} for ${route} with "${userAgent}", got: HTTP ${response.status} ${contentType}`
      );
    }
    console.log(`✓ ${route} with "${userAgent}" returns an HTML ${status}`);
  }
}

async function testUpgradePairNegotiationAsync(): Promise<void> {
  console.log('\n--- Testing upgrade helper version-pair negotiation ---');

  // Valid pair params should serve the pair-specific markdown
  const pairResponse = await fetch(`${BASE_URL}/bare/upgrade/?fromSdk=52&toSdk=57`, {
    headers: { Accept: 'text/markdown' },
  });
  const pairBody = await pairResponse.text();

  if (!pairBody.includes('Upgrade Pair 52 To 57')) {
    throw new Error(
      'Expected pair markdown for fromSdk=52&toSdk=57, got: ' + pairBody.slice(0, 200)
    );
  }
  console.log('✓ Valid version pair serves pair-specific markdown');

  // Missing pair file should fall back to the default index.md
  const missingPair = await fetch(`${BASE_URL}/bare/upgrade/?fromSdk=52&toSdk=99`, {
    headers: { Accept: 'text/markdown' },
  });
  const missingPairBody = await missingPair.text();

  if (!missingPairBody.includes('Default Upgrade Markdown')) {
    throw new Error('Expected fallback to default markdown for a missing pair');
  }
  console.log('✓ Missing pair file falls back to default markdown');

  // No query params should serve the default index.md
  const noQuery = await fetch(`${BASE_URL}/bare/upgrade/`, {
    headers: { Accept: 'text/markdown' },
  });
  const noQueryBody = await noQuery.text();

  if (!noQueryBody.includes('Default Upgrade Markdown')) {
    throw new Error('Expected default markdown when no version pair is selected');
  }
  console.log('✓ No version pair serves default markdown');

  // Path-traversal style params must be rejected, not resolved as paths
  const traversal = await fetch(
    `${BASE_URL}/bare/upgrade/?fromSdk=${encodeURIComponent('../secret')}&toSdk=57`,
    { headers: { Accept: 'text/markdown' } }
  );
  const traversalBody = await traversal.text();

  if (traversal.status >= 500) {
    throw new Error(`Server error for traversal params: HTTP ${traversal.status}`);
  }
  if (!traversalBody.includes('Default Upgrade Markdown')) {
    throw new Error('Expected traversal params to fall back to default markdown');
  }
  console.log('✓ Invalid version params fall back to default markdown');

  // The /<slug>.md convention resolves pair pages via the _redirects wildcard
  const slugUrl = await fetch(`${BASE_URL}/bare/upgrade/52-to-57.md`);
  const slugBody = await slugUrl.text();

  if (!slugUrl.ok || !slugBody.includes('Upgrade Pair 52 To 57')) {
    throw new Error('Expected /bare/upgrade/52-to-57.md to serve the pair page');
  }
  console.log('✓ Pair page resolves at the /<slug>.md convention');

  // A pair query on the .md page path serves the default markdown, whose
  // top note points at pair URLs.
  const mdPathWithQuery = await fetch(`${BASE_URL}/bare/upgrade.md?fromSdk=52&toSdk=57`);
  const mdPathWithQueryBody = await mdPathWithQuery.text();

  if (!mdPathWithQuery.ok || !mdPathWithQueryBody.includes('Default Upgrade Markdown')) {
    throw new Error('Expected /bare/upgrade.md with a pair query to serve the default markdown');
  }
  console.log('✓ .md page path with pair query serves default markdown (documented limit)');

  // Appending .md to the page path without a query serves the default
  const mdPathPlain = await fetch(`${BASE_URL}/bare/upgrade.md`);
  const mdPathPlainBody = await mdPathPlain.text();

  if (!mdPathPlain.ok || !mdPathPlainBody.includes('Default Upgrade Markdown')) {
    throw new Error('Expected /bare/upgrade.md to serve the default markdown');
  }
  console.log('✓ .md page path without query serves default markdown');

  // Appending .md to the last query value (the copy-paste gesture) also works
  const mdSuffixParam = await fetch(`${BASE_URL}/bare/upgrade/?fromSdk=52&toSdk=57.md`);
  const mdSuffixParamBody = await mdSuffixParam.text();

  if (!mdSuffixParam.ok || !mdSuffixParamBody.includes('Upgrade Pair 52 To 57')) {
    throw new Error('Expected ?fromSdk=52&toSdk=57.md to serve the pair page');
  }
  console.log('✓ .md suffix on the toSdk value serves pair markdown');

  // The /<slug>.md convention on regular pages still works through the worker
  const regularSlug = await fetch(`${BASE_URL}/test-page.md`);
  const regularSlugBody = await regularSlug.text();

  if (!regularSlug.ok || !regularSlugBody.includes('Test Markdown Content')) {
    throw new Error('Expected /test-page.md to serve the page markdown');
  }
  console.log('✓ Regular /<slug>.md path serves markdown through the worker');

  // The canonical index.md file path also serves markdown through the worker.
  const direct = await fetch(`${BASE_URL}/bare/upgrade/52-to-57/index.md`);
  const directBody = await direct.text();

  if (!direct.ok || !directBody.includes('Upgrade Pair 52 To 57')) {
    throw new Error('Expected direct pair index.md request to serve the static file');
  }
  console.log('✓ Direct pair index.md request serves content correctly');
}

async function testDeletedPageRedirectsAsync(): Promise<void> {
  console.log('\n--- Testing deleted development build page redirects ---');

  const easRedirect = await fetch(`${BASE_URL}/develop/development-builds/create-a-build`, {
    redirect: 'manual',
  });
  const easLocation = easRedirect.headers.get('location') ?? '';

  if (
    easRedirect.status !== 301 ||
    !easLocation.includes(
      '?buildenv=build-with-expo-services#how-would-you-like-to-build-your-development-build'
    )
  ) {
    throw new Error(
      `Expected 301 to the introduction EAS path, got: HTTP ${easRedirect.status} -> ${easLocation}`
    );
  }
  console.log('✓ create-a-build redirects to the introduction EAS path');

  const goRedirect = await fetch(`${BASE_URL}/develop/development-builds/expo-go-to-dev-build`, {
    redirect: 'manual',
  });
  const goLocation = goRedirect.headers.get('location') ?? '';

  if (goRedirect.status !== 301 || !goLocation.includes('#build-locally')) {
    throw new Error(
      `Expected 301 to the introduction build locally section, got: HTTP ${goRedirect.status} -> ${goLocation}`
    );
  }
  console.log('✓ expo-go-to-dev-build redirects to the introduction build locally section');

  const mdRedirect = await fetch(`${BASE_URL}/develop/development-builds/create-a-build`, {
    headers: { Accept: 'text/markdown' },
    redirect: 'manual',
  });
  const mdLocation = mdRedirect.headers.get('location') ?? '';

  if (mdRedirect.status !== 301 || !mdLocation.includes('?buildenv=build-with-expo-services')) {
    throw new Error(
      `Expected the markdown request to pass through the page redirect, got: HTTP ${mdRedirect.status} -> ${mdLocation}`
    );
  }
  console.log('✓ Accept: text/markdown request passes through page redirects');
}

async function testMirroredMarkdownRedirectsAsync(): Promise<void> {
  console.log('\n--- Testing mirrored .md redirects for HTML page redirects ---');

  const redirectCases = [
    { from: '/router/basics/layout.md', to: '/router/basics/navigation-layouts.md' },
    { from: '/router/basics/layout/index.md', to: '/router/basics/navigation-layouts.md' },
    { from: '/slash-only-redirect.md', to: '/router/basics/navigation-layouts.md' },
    { from: '/router/reference/static-rendering.md', to: '/router/web/static-rendering.md' },
    { from: '/eas-update/faq.md', to: '/eas-update/introduction.md' },
    {
      from: '/develop/development-builds/create-a-build.md',
      to: '/develop/development-builds/introduction.md?buildenv=build-with-expo-services#how-would-you-like-to-build-your-development-build',
    },
    {
      from: '/develop/development-builds/expo-go-to-dev-build.md',
      to: '/develop/development-builds/introduction.md#build-locally',
    },
    {
      from: '/router/basics/layout.md?utm=agent',
      to: '/router/basics/navigation-layouts.md?utm=agent',
    },
    { from: '/home/overview.md', to: '/index.md' },
    { from: '/versions/v54.0.0.md', to: '/versions/latest.md' },
    { from: '/agents/introduction.md', to: '/agents.md' },
    { from: '/versions/latest/sdk/url.md', to: '/versions/latest/sdk/expo.md#url-api' },
    { from: '/preview/simulators/introduction.md', to: '/eas/simulators/introduction.md' },
    { from: '/build-reference/eas-json', to: '/eas/json' },
    { from: '/build-reference/eas-json/', to: '/eas/json' },
    { from: '/build-reference/eas-json.md', to: '/eas/json.md' },
    { from: '/versions/latest/sdk/image-picker', to: '/versions/latest/sdk/imagepicker' },
    { from: '/versions/latest/sdk/image-picker/', to: '/versions/latest/sdk/imagepicker' },
    { from: '/versions/latest/sdk/image-picker.md', to: '/versions/latest/sdk/imagepicker.md' },
  ];

  for (const { from, to } of redirectCases) {
    for (const method of ['GET', 'HEAD']) {
      const response = await fetch(`${BASE_URL}${from}`, { method, redirect: 'manual' });
      const location = response.headers.get('location') ?? '';
      const body = await response.text();

      if (response.status !== 301 || location !== to || (method === 'HEAD' && body !== '')) {
        throw new Error(
          `Expected ${method} ${from} to 301 to ${to}, got: HTTP ${response.status} -> ${location}`
        );
      }
    }
    console.log(`✓ ${from} redirects to ${to}`);
  }

  const followed = await fetch(`${BASE_URL}/router/basics/layout.md`);
  const followedBody = await followed.text();
  if (
    followed.status !== 200 ||
    !(followed.headers.get('content-type') ?? '').includes('text/markdown') ||
    !followedBody.includes('Moved router layout page.')
  ) {
    throw new Error(
      `Expected following /router/basics/layout.md to return target markdown, got: HTTP ${followed.status}`
    );
  }
  console.log('✓ Following a mirrored .md redirect lands on the moved page markdown');

  const stayNotFound = [
    '/html-only-page.md',
    '/html-only-page/index.md',
    '/contact.md',
    '/api.md',
    '/llms-full.txt.md',
    '/versions/latest/sdk/av.md.md',
    '/pricing.md.md',
    '/router/basics/layout/.md',
    '/nonexistent-page.md',
  ];

  for (const route of stayNotFound) {
    const response = await fetch(`${BASE_URL}${route}`, { redirect: 'manual' });
    const contentType = response.headers.get('content-type') ?? '';
    if (response.status !== 404 || !contentType.includes('text/markdown')) {
      throw new Error(
        `Expected ${route} to stay a markdown 404, got: HTTP ${response.status} ${contentType} -> ${response.headers.get('location') ?? ''}`
      );
    }
  }
  console.log(
    '✓ HTML-only pages, external redirects, double extensions, and missing pages stay 404'
  );

  const navigated = await navigateAsync('/router/basics/layout.md');
  if (
    navigated.statusCode !== 301 ||
    navigated.headers.location !== '/router/basics/navigation-layouts.md'
  ) {
    throw new Error(
      `Expected browser navigation to /router/basics/layout.md to 301 before AI recovery, got: HTTP ${navigated.statusCode} -> ${navigated.headers.location ?? ''}`
    );
  }
  console.log('✓ Deterministic mirrored .md redirects take precedence over AI URL recovery');
}

async function testRemovedSdkRedirectsAsync(): Promise<void> {
  console.log('\n--- Testing removed SDK 54, SDK 55, and expo-av redirects ---');

  const cases = [
    { from: '/versions/latest/sdk/av', to: '/versions/latest/sdk/audio' },
    { from: '/versions/latest/sdk/av.md', to: '/versions/latest/sdk/audio.md' },
    { from: '/versions/latest/sdk/audio-av', to: '/versions/latest/sdk/audio' },
    { from: '/versions/latest/sdk/video-av', to: '/versions/latest/sdk/video' },
    { from: '/versions/v54.0.0', to: '/versions/latest' },
    { from: '/versions/v54.0.0/sdk/camera', to: '/versions/latest/sdk/camera' },
    { from: '/versions/v55.0.0', to: '/versions/latest' },
    { from: '/versions/v55.0.0/sdk/camera', to: '/versions/latest/sdk/camera' },
    { from: '/versions/v55.0.0/sdk/router-ui', to: '/versions/latest/sdk/router-ui' },
  ];

  for (const { from, to } of cases) {
    const response = await fetch(`${BASE_URL}${from}`, { redirect: 'manual' });
    const location = response.headers.get('location') ?? '';

    if (response.status !== 301 || !location.endsWith(to)) {
      throw new Error(
        `Expected ${from} to 301 to ${to}, got: HTTP ${response.status} -> ${location}`
      );
    }
    console.log(`✓ ${from} redirects to ${to}`);
  }
}

async function testAgentDiscoveryRedirectsAsync(): Promise<void> {
  console.log('\n--- Testing agent discovery redirects ---');

  const { version } = JSON.parse(fs.readFileSync('package.json', 'utf8')) as { version: string };
  const nativeModulesUrl = `https://api.expo.dev/v2/sdks/${version}/native-modules`;

  for (const from of ['/api', '/api/']) {
    const response = await fetch(`${BASE_URL}${from}`, { redirect: 'manual' });
    const location = response.headers.get('location') ?? '';

    if (response.status !== 302 || location !== nativeModulesUrl) {
      throw new Error(
        `Expected ${from} to 302 to ${nativeModulesUrl}, the native modules of the latest SDK in ` +
          `package.json, got: HTTP ${response.status} -> ${location}`
      );
    }
    console.log(`✓ ${from} redirects to the SDK ${version} native modules`);
  }

  const programmaticAccessPath = '/accounts/programmatic-access/';
  for (const from of ['/developers', '/developers/']) {
    const response = await fetch(`${BASE_URL}${from}`, { redirect: 'manual' });
    const location = response.headers.get('location') ?? '';

    if (response.status !== 301 || location !== programmaticAccessPath) {
      throw new Error(
        `Expected ${from} to 301 to ${programmaticAccessPath}, got: HTTP ${response.status} -> ${location}`
      );
    }
    console.log(`✓ ${from} redirects to the programmatic access page`);
  }

  const pricingCases: { from: string; to: string; headers: Record<string, string> }[] = [
    { from: '/pricing', to: 'https://expo.dev/pricing', headers: {} },
    { from: '/pricing/', to: 'https://expo.dev/pricing', headers: {} },
    { from: '/pricing.md', to: 'https://expo.dev/pricing.md', headers: {} },
    { from: '/pricing', to: 'https://expo.dev/pricing', headers: { Accept: 'text/markdown' } },
  ];

  for (const { from, to, headers } of pricingCases) {
    const response = await fetch(`${BASE_URL}${from}`, { headers, redirect: 'manual' });
    const location = response.headers.get('location') ?? '';
    const accept = headers.Accept ? ` with Accept: ${headers.Accept}` : '';

    if (response.status !== 301 || location !== to) {
      throw new Error(
        `Expected ${from}${accept} to 301 to ${to}, got: HTTP ${response.status} -> ${location}`
      );
    }
    console.log(`✓ ${from}${accept} redirects to ${to}`);
  }
}

async function testHtmlNotFoundAsync(): Promise<void> {
  console.log('\n--- Testing HTML 404 responses ---');

  // Nonexistent page without Accept: text/markdown should not 500
  const response = await fetch(`${BASE_URL}/nonexistent-page`);

  if (response.status !== 404) {
    throw new Error(`Expected HTTP 404 for nonexistent page, got ${response.status}`);
  }
  console.log(`✓ Nonexistent HTML page returns HTTP ${response.status} (not a server error)`);
}

async function testJsonNotFoundAsync(): Promise<void> {
  console.log('\n--- Testing JSON 404 responses ---');

  const response = await fetch(`${BASE_URL}/nonexistent-page`, {
    headers: { Accept: 'application/json' },
  });
  const contentType = response.headers.get('content-type') ?? '';

  if (response.status !== 404 || !contentType.includes('application/json')) {
    throw new Error(`Expected a JSON 404, got: HTTP ${response.status} ${contentType}`);
  }
  if (!varyTokens(response).includes('accept')) {
    throw new Error(
      `Expected Vary header listing Accept on the JSON 404, got: ${response.headers.get('vary') ?? '(absent)'}`
    );
  }

  const body = (await response.json()) as {
    error?: { code?: string };
    links?: { index?: string };
  };

  if (body.error?.code !== 'not_found' || !body.links?.index?.endsWith('/llms.txt')) {
    throw new Error(`Expected an error code and recovery links, got: ${JSON.stringify(body)}`);
  }
  console.log('✓ JSON 404 responds with a JSON error body and recovery links');

  const expectations = [
    { route: '/nonexistent-page', accept: '*/*', type: 'text/html' },
    { route: '/nonexistent-page', accept: 'text/html, application/json;q=0.9', type: 'text/html' },
    { route: '/api/v1/nonexistent', accept: '*/*', type: 'application/json' },
    { route: '/api/v1/nonexistent', accept: 'text/html,application/xml;q=0.9', type: 'text/html' },
  ];

  for (const { route, accept, type } of expectations) {
    const result = await fetch(`${BASE_URL}${route}`, { headers: { Accept: accept } });
    const resultType = result.headers.get('content-type') ?? '';

    if (result.status !== 404 || !resultType.includes(type)) {
      throw new Error(
        `Expected a ${type} 404 for ${route} with Accept "${accept}", got: HTTP ${result.status} ${resultType}`
      );
    }
    console.log(`✓ ${route} with Accept "${accept}" returns a ${type} 404`);
  }
}

async function testNotAcceptableAsync(): Promise<void> {
  console.log('\n--- Testing 406 for an Accept with no type the site serves ---');

  for (const accept of [
    'application/x-content-negotiation-probe',
    'image/png',
    'text/html;q=0, */*;q=0',
  ]) {
    const response = await fetch(`${BASE_URL}/test-page/`, { headers: { Accept: accept } });
    const body = await response.text();
    if (
      response.status !== 406 ||
      !(response.headers.get('content-type') ?? '').includes('text/plain') ||
      !varyTokens(response).includes('accept') ||
      response.headers.get('X-Llms-Txt') !== '/llms.txt' ||
      !body.includes(`text/html: ${BASE_URL}/test-page/`) ||
      !body.includes(`text/markdown: ${BASE_URL}/test-page/index.md`)
    ) {
      throw new Error(
        `Expected a 406 that lists both URLs for Accept "${accept}", got: HTTP ${response.status} ${body.slice(0, 200)}`
      );
    }
  }
  console.log('✓ A page answers 406 with its HTML and Markdown URLs');

  const json = await fetch(`${BASE_URL}/test-page/`, { headers: { Accept: 'application/json' } });
  const jsonBody = (await json.json()) as {
    error?: { code?: string };
    links?: { markdown?: string };
  };
  if (
    json.status !== 406 ||
    jsonBody.error?.code !== 'not_acceptable' ||
    jsonBody.links?.markdown !== `${BASE_URL}/test-page/index.md`
  ) {
    throw new Error(`Expected a JSON 406, got: HTTP ${json.status} ${JSON.stringify(jsonBody)}`);
  }
  const linked = [
    {
      route: '/bare/upgrade/?fromSdk=52&toSdk=57',
      markdown: `${BASE_URL}/bare/upgrade/52-to-57/index.md`,
    },
    { route: '/bare/upgrade/?fromSdk=53&toSdk=57', markdown: `${BASE_URL}/bare/upgrade/index.md` },
    { route: '/html-only-page/', markdown: undefined },
  ];
  for (const { route, markdown } of linked) {
    const response = await fetch(`${BASE_URL}${route}`, {
      headers: { Accept: 'application/json' },
    });
    const body = (await response.json()) as {
      error?: { message?: string };
      links?: { html?: string; markdown?: string };
    };
    const claimsMarkdown = body.error?.message?.includes('text/markdown') ?? false;
    if (
      response.status !== 406 ||
      body.links?.html !== `${BASE_URL}${route}` ||
      body.links?.markdown !== markdown ||
      claimsMarkdown !== Boolean(markdown)
    ) {
      throw new Error(
        `Expected a 406 for ${route} that links ${markdown ?? 'no Markdown'}, got: HTTP ${response.status} ${JSON.stringify(body)}`
      );
    }
  }
  console.log('✓ The 406 keeps the query and links only a Markdown file that exists');
  const head = await fetch(`${BASE_URL}/test-page/`, {
    method: 'HEAD',
    headers: { Accept: 'application/json' },
  });
  if (head.status !== 406 || (await head.text()) !== '') {
    throw new Error(`Expected an empty HEAD 406, got: HTTP ${head.status}`);
  }
  console.log('✓ A JSON request gets a JSON 406, and a HEAD gets no body');

  const noAccept = await navigateAsync('/test-page/');
  if (
    noAccept.statusCode !== 200 ||
    !(noAccept.headers['content-type'] ?? '').includes('text/html')
  ) {
    throw new Error(`Expected HTML without an Accept header, got: HTTP ${noAccept.statusCode}`);
  }
  const served = [
    { accept: '*/*', type: 'text/html' },
    {
      accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      type: 'text/html',
    },
    { accept: 'application/json, */*;q=0.1', type: 'text/html' },
    { accept: 'application/json', userAgent: 'Claude-User/1.0', type: 'text/markdown' },
    { path: '/asset.js', accept: 'image/png', type: 'javascript' },
  ];
  for (const { path: route = '/test-page/', accept, userAgent, type } of served) {
    const response = await fetch(`${BASE_URL}${route}`, {
      headers: { Accept: accept, ...(userAgent ? { 'User-Agent': userAgent } : {}) },
    });
    const contentType = response.headers.get('content-type') ?? '';
    if (response.status !== 200 || !contentType.includes(type)) {
      throw new Error(
        `Expected ${type} for ${route} with Accept "${accept}", got: HTTP ${response.status} ${contentType}`
      );
    }
  }
  const missing = await fetch(`${BASE_URL}/nonexistent-page`, { headers: { Accept: 'image/png' } });
  if (missing.status !== 404) {
    throw new Error(`Expected a missing page to stay 404, got: HTTP ${missing.status}`);
  }
  console.log(
    '✓ No Accept, wildcards, browsers, chat fetchers, files and missing pages answer as before'
  );
}

function navigateAsync(path: string, headers: http.OutgoingHttpHeaders = {}) {
  return new Promise<http.IncomingMessage>((resolve, reject) => {
    http
      .get(
        `${BASE_URL}${path}`,
        { headers: { 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document', ...headers } },
        response => {
          resolve(response.resume());
        }
      )
      .on('error', reject);
  });
}

async function testUrlRecoveryAsync(): Promise<void> {
  console.log('\n--- Testing URL recovery with the mock AI binding ---');
  for (const path of ['/router/basics/tabs/', '/router/layouts/tabs']) {
    const response = await navigateAsync(path);
    if (response.statusCode !== 302 || response.headers.location !== `${BASE_URL}${NATIVE_TABS}`) {
      throw new Error(`Expected recovery redirect for ${path}, got ${response.statusCode}`);
    }
    const markdown = await navigateAsync(path, { Accept: 'text/markdown' });
    if (markdown.headers.location !== `${BASE_URL}${NATIVE_TABS}`) {
      throw new Error(`Expected recovered Markdown for ${path}`);
    }
  }
  for (const path of ['/router/basics/tabs.md', '/router/layouts/tabs/index.md']) {
    const response = await navigateAsync(path);
    if (response.headers.location !== `${BASE_URL}${NATIVE_TABS}index.md`) {
      throw new Error(`Expected recovered Markdown for ${path}`);
    }
  }
  console.log('✓ Missing HTML and Markdown URLs recover to existing pages');
}

async function mainAsync(): Promise<void> {
  console.log('=== Testing Cloudflare Pages Worker and Routes ===');

  try {
    setupTestDirectory();
    await startWranglerAsync();
    await testHttpResponseAsync();
    await testDirectMarkdownAccessAsync();
    await testMarkdownCanonicalAsync();
    await testMarkdownContentNegotiationAsync();
    await testMarkdownNotFoundAsync();
    await testAcceptQualityValuesAsync();
    await testAiUserAgentMarkdownAsync();
    await testUpgradePairNegotiationAsync();
    await testDeletedPageRedirectsAsync();
    await testMirroredMarkdownRedirectsAsync();
    await testRemovedSdkRedirectsAsync();
    await testAgentDiscoveryRedirectsAsync();
    await testHtmlNotFoundAsync();
    await testJsonNotFoundAsync();
    await testNotAcceptableAsync();
    await testUrlRecoveryAsync();

    console.log('\n=== All tests passed! ===');
  } catch (error) {
    console.error('\n✗ Test failed:', error instanceof Error ? error.message : error);
    console.error(workerOutput);
    process.exitCode = 1;
  } finally {
    await cleanupAsync();
  }
}

void mainAsync();
