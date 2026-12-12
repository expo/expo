import { jest } from '@jest/globals';
import { ToolSchema } from '@modelcontextprotocol/sdk/types.js';
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/ajv';
import { render } from '@testing-library/react';

import type { WebMcpTool } from './tools';

const routerPush = jest.fn(async (_url: string) => true);
const askKapaAsync = jest.fn(async (_question: string, _signal: AbortSignal) => ({
  answer: 'Run npx expo install expo-camera.',
  sources: [{ title: 'Camera', url: 'https://docs.expo.dev/versions/latest/sdk/camera/' }],
}));
jest.unstable_mockModule('next/router', () => ({ default: { push: routerPush } }));
jest.unstable_mockModule('~/ui/components/WebMcpTools/askDocs', () => ({ askKapaAsync }));
const reportWebMcpToolCall = jest.fn();
jest.unstable_mockModule('~/providers/Analytics', () => ({ reportWebMcpToolCall }));

const { WebMcpTools } = await import('./WebMcpTools');
const { TOOL_CHECK_SCHEMAS } = await import('./tools');

type FetchCall = [url: string, init?: { method?: string; body?: string }];

const registerTool =
  jest.fn<(tool: WebMcpTool, options: { signal: AbortSignal }) => Promise<void> | undefined>();
const responses = new Map<string, unknown>();
const fetchMock = jest.fn(async (...[url]: FetchCall) => {
  const body = responses.get(url) ?? `# ${url}`;
  return {
    ok: true,
    status: 200,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    json: async () => body,
  };
});
const signal = new AbortController().signal;

function setModelContext(value?: {
  registerTool: typeof registerTool;
  waitForToolsUntil?: (promise: Promise<unknown>) => void;
}) {
  Object.defineProperty(document, 'modelContext', { configurable: true, value });
}

function renderTools() {
  setModelContext({ registerTool });
  const { unmount } = render(<WebMcpTools />);
  const tools = Object.fromEntries(registerTool.mock.calls.map(([tool]) => [tool.name, tool]));
  return { unmount, tools, options: registerTool.mock.calls.map(([, options]) => options) };
}

beforeEach(() => {
  registerTool.mockReset();
  registerTool.mockImplementation(() => Promise.resolve());
  fetchMock.mockClear();
  responses.clear();
  global.fetch = fetchMock as unknown as typeof fetch;
  routerPush.mockClear();
  reportWebMcpToolCall.mockClear();
});

afterEach(() => {
  setModelContext(undefined);
  delete window.__expoWebMcpReady;
  window.history.pushState({}, '', '/');
});

describe(WebMcpTools, () => {
  it('renders nothing and registers nothing without WebMCP', () => {
    const { container } = render(<WebMcpTools />);

    expect(container).toBeEmptyDOMElement();
    expect(registerTool).not.toHaveBeenCalled();
  });

  it('registers each tool once and unregisters all of them on unmount', () => {
    const { tools, options, unmount } = renderTools();

    expect(Object.keys(tools)).toEqual([
      'search_docs',
      'get_page_markdown',
      'get_page_info',
      'get_site_overview',
      'list_sections',
      'read_skill',
      'ask_docs',
      'navigate_page',
      'send_feedback',
    ]);
    expect(tools.navigate_page.annotations.readOnlyHint).toBe(false);
    expect(tools.send_feedback.annotations).toEqual({
      readOnlyHint: false,
      consequentialHint: true,
    });
    expect(tools.ask_docs.annotations).toEqual({
      readOnlyHint: true,
      untrustedContentHint: true,
    });

    unmount();

    expect(options.every(({ signal: toolSignal }) => toolSignal.aborted)).toBe(true);
  });

  it('keeps each registered inputSchema in sync with its runtime check schema', () => {
    const { tools } = renderTools();

    expect(Object.keys(tools)).toEqual(Object.keys(TOOL_CHECK_SCHEMAS));

    for (const [name, tool] of Object.entries(tools)) {
      const properties = Object.fromEntries(
        Object.entries(tool.inputSchema.properties).map(([key, prop]) => {
          expect(prop.description.length).toBeLessThanOrEqual(150);
          const { description: _description, ...check } = prop;
          return [key, check];
        })
      );
      const advertised = tool.inputSchema.required
        ? { properties, required: tool.inputSchema.required }
        : { properties };

      expect(advertised).toEqual(TOOL_CHECK_SCHEMAS[name as keyof typeof TOOL_CHECK_SCHEMAS]);
    }
  });

  it('validates each registered tool at runtime against its advertised schema', async () => {
    const { tools } = renderTools();

    for (const [name, tool] of Object.entries(tools)) {
      const expectedArgs = Object.keys(tool.inputSchema.properties);
      const argsLabel = expectedArgs.length > 0 ? expectedArgs.join(', ') : 'none';

      await expect(tool.execute({ foo: 1 }, { signal })).resolves.toEqual({
        error: `Unknown argument "foo". Arguments: ${argsLabel}.`,
      });

      const required = tool.inputSchema.required ?? [];
      if (required.length > 0) {
        await expect(tool.execute({}, { signal })).resolves.toEqual({
          error: `Missing argument "${required[0]}".`,
        });
      } else {
        const emptyResult = await tool.execute({}, { signal });
        expect(emptyResult).not.toEqual({ error: expect.stringMatching(/^Missing argument /) });
      }

      expect(reportWebMcpToolCall).toHaveBeenCalledWith(
        expect.objectContaining({ webmcp_tool_name: name })
      );
    }
  });

  it('reads page Markdown, the site overview, and a skill', async () => {
    responses.set('/.well-known/agent-skills/index.json', {
      skills: [{ name: 'expo', url: '/.well-known/agent-skills/expo/SKILL.md' }],
    });
    const { tools } = renderTools();

    await tools.get_page_markdown.execute({ path: '/get-started/create-a-project/' }, { signal });
    await tools.get_page_markdown.execute({}, { signal });
    await tools.get_site_overview.execute({}, { signal });
    await tools.get_page_markdown.execute({ path: 'https://docs.expo.dev/llms.txt' }, { signal });
    await tools.get_page_markdown.execute({ path: '/llms.txt/' }, { signal });
    await tools.read_skill.execute({ skill_name: 'expo' }, { signal });

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/get-started/create-a-project/index.md',
      '/index.md',
      '/llms.txt',
      '/llms.txt',
      '/llms.txt',
      '/.well-known/agent-skills/index.json',
      '/.well-known/agent-skills/expo/SKILL.md',
    ]);
    await expect(tools.read_skill.execute({ skill_name: 'nope' }, { signal })).resolves.toEqual({
      error: 'No skill named "nope". Available skills: expo.',
    });
  });

  it('searches the docs index for the current version and returns titles with paths', async () => {
    responses.set('https://QEX7PB7D46-dsn.algolia.net/1/indexes/expo/query', {
      hits: [
        {
          url: 'https://docs.expo.dev/versions/latest/sdk/camera/#permissions',
          hierarchy: { lvl0: 'Expo Camera', lvl1: 'Permissions', lvl2: null },
        },
      ],
    });
    const { tools } = renderTools();

    const results = await tools.search_docs.execute({ query: 'camera', limit: 3 }, { signal });

    expect(results).toEqual({
      results: [
        { title: 'Expo Camera > Permissions', path: '/versions/latest/sdk/camera/#permissions' },
      ],
    });
    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(init?.body ?? '')).toEqual({
      params: 'query=camera&hitsPerPage=3',
      facetFilters: [['version:none', 'version:latest']],
    });
  });

  it('opens a docs page and sends feedback for a page', async () => {
    responses.set('https://api.expo.dev/v2/feedback/docs-send', {});
    const { tools } = renderTools();

    await tools.navigate_page.execute({ path: '/guides/overview/#top' }, { signal });
    await tools.send_feedback.execute(
      { feedback: 'Typo in step 2', path: '/guides/overview/' },
      { signal }
    );

    expect(routerPush).toHaveBeenCalledWith('/guides/overview/#top');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.expo.dev/v2/feedback/docs-send');
    expect(JSON.parse(init?.body ?? '')).toEqual({
      feedback: 'Typo in step 2',
      url: '/guides/overview/',
    });
  });

  it('reports the HTTP status when the feedback service returns a page that is not JSON', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 502,
      text: async () => '<html>Bad Gateway</html>',
      json: async () => JSON.parse('<html>Bad Gateway</html>'),
    });
    const { tools } = renderTools();

    await expect(tools.send_feedback.execute({ feedback: 'Typo' }, { signal })).resolves.toEqual({
      error: 'Feedback was not sent (HTTP 502).',
    });
  });

  it('accepts full docs.expo.dev links and keeps them on the current site', async () => {
    responses.set('https://api.expo.dev/v2/feedback/docs-send', {});
    const { tools } = renderTools();

    await tools.get_page_markdown.execute(
      { path: 'https://docs.expo.dev/get-started/create-a-project/' },
      { signal }
    );
    await tools.get_page_markdown.execute(
      { path: `${window.location.origin}/guides/overview/` },
      { signal }
    );
    await tools.navigate_page.execute(
      { path: 'https://docs.expo.dev/guides/overview/#top' },
      { signal }
    );
    await tools.send_feedback.execute(
      { feedback: 'Typo', path: 'https://docs.expo.dev/guides/overview/' },
      { signal }
    );

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/get-started/create-a-project/index.md',
      '/guides/overview/index.md',
      'https://api.expo.dev/v2/feedback/docs-send',
    ]);
    expect(routerPush).toHaveBeenCalledWith('/guides/overview/#top');
    expect(JSON.parse(fetchMock.mock.calls[2][1]?.body ?? '').url).toBe('/guides/overview/');
  });

  it('returns page details without the code block lines that look like headings', async () => {
    responses.set(
      '/versions/latest/sdk/camera/index.md',
      [
        '---',
        'title: Camera',
        "packageName: 'expo-camera'",
        '---',
        '',
        '# Expo Camera',
        '## Installation',
        '```sh',
        '# npm',
        '```',
        '### Usage',
      ].join('\n')
    );
    const { tools } = renderTools();

    const info = await tools.get_page_info.execute(
      { path: 'https://docs.expo.dev/versions/latest/sdk/camera/' },
      { signal }
    );

    expect(info).toEqual({
      path: '/versions/latest/sdk/camera/',
      title: 'Camera',
      packageName: 'expo-camera',
      headings: [
        { level: 1, text: 'Expo Camera' },
        { level: 2, text: 'Installation' },
        { level: 3, text: 'Usage' },
      ],
    });
  });

  it('returns each section that matches a heading, with its parent headings', async () => {
    responses.set(
      '/versions/latest/sdk/camera/index.md',
      [
        '---',
        'title: Camera',
        '---',
        '',
        '# Expo Camera',
        '## Installation',
        'Run the install command.',
        '```sh',
        '# npm',
        '```',
        '### Usage',
        'Usage text.',
        '## CameraView',
        '### Props',
        '#### `children`',
        'Camera children.',
        '## CameraPreview',
        '### Props',
        '#### `children`',
        'Preview children.',
      ].join('\n')
    );
    const { tools } = renderTools();
    const path = '/versions/latest/sdk/camera/';

    const installation = await tools.get_page_markdown.execute(
      { path, section: 'installation' },
      { signal }
    );
    const children = await tools.get_page_markdown.execute(
      { path, section: 'children' },
      { signal }
    );
    const previewChildren = await tools.get_page_markdown.execute(
      { path, section: 'CameraPreview.children' },
      { signal }
    );
    const expoPreviewChildren = await tools.get_page_markdown.execute(
      { path, section: 'expo.CameraPreview.children' },
      { signal }
    );

    expect(installation).toBe(
      [
        '# Expo Camera',
        '## Installation',
        'Run the install command.',
        '```sh',
        '# npm',
        '```',
        '### Usage',
        'Usage text.',
      ].join('\n')
    );
    expect(children).toBe(
      [
        '# Expo Camera',
        '## CameraView',
        '### Props',
        '#### `children`',
        'Camera children.',
        '',
        '# Expo Camera',
        '## CameraPreview',
        '### Props',
        '#### `children`',
        'Preview children.',
      ].join('\n')
    );
    expect(previewChildren).toBe(
      [
        '# Expo Camera',
        '## CameraPreview',
        '### Props',
        '#### `children`',
        'Preview children.',
      ].join('\n')
    );
    expect(expoPreviewChildren).toBe(previewChildren);
    await expect(
      tools.get_page_markdown.execute({ path, section: 'Permissions' }, { signal })
    ).resolves.toEqual({
      error:
        'No heading on /versions/latest/sdk/camera/ matches "Permissions". Pass a heading that get_page_info returns for this page.',
    });
    for (const misspelled of [
      'CameraPreveiw.children',
      'CameraPreveiw.Props.children',
      'CameraPreview.Prosp.children',
      'Props.CameraPreview.children',
      'CameraPreview.CameraPreview.children',
      'expo.children',
    ]) {
      await expect(
        tools.get_page_markdown.execute({ path, section: misspelled }, { signal })
      ).resolves.toEqual({
        error: expect.stringContaining(
          `No heading on /versions/latest/sdk/camera/ matches "${misspelled}".`
        ),
      });
    }
  });

  it('matches nested app config paths including H5-capped, list-indented, and sibling-interrupted sections', async () => {
    const configPath = '/versions/latest/config/app/';
    responses.set(
      '/versions/latest/config/app/index.md',
      [
        '# app.json / app.config.js',
        '## Navigation',
        '## Properties',
        '### `name`',
        'Type: `string`',
        'Top-level app name.',
        '### `runtimeVersion`',
        'One of types:',
        '-   An `object` with the following properties:',
        '    #### `policy`',
        '    Type: `enum` • Path: `runtimeVersion.policy`',
        '    Valid values: `nativeVersion`.',
        'Top-level runtime version.',
        '### `ios`',
        'Type: `object`',
        '#### `bundleIdentifier`',
        'Type: `string` • Path: `ios.bundleIdentifier`',
        'iOS bundle id.',
        '#### `runtimeVersion`',
        'One of types:',
        '-   An `object` with the following properties:',
        '    ##### `policy`',
        '    Type: `enum` • Path: `ios.runtimeVersion.policy`',
        '    Valid values: `appVersion`.',
        'iOS runtime version.',
        '#### `icon`',
        'One of types:',
        '-   An `object` with the following properties:',
        '    ##### `tinted`',
        '',
        '    Type: `string` • Path: `ios.icon.tinted`',
        '    ',
        '    The tinted icon.',
        'Local path or remote URL to the iOS icon.',
        '### `android`',
        'Type: `object`',
        '#### `config`',
        'Type: `object` • Path: `android.config`',
        '##### `googleMaps`',
        'Type: `object` • Path: `android.config.googleMaps`',
        'Google Maps config.',
        '##### `apiKey`',
        'Type: `string` • Path: `android.config.googleMaps.apiKey`',
        'Android Maps key.',
        '### `web`',
        'Type: `object`',
        '#### `name`',
        'Type: `string` • Path: `web.name`',
        'Web app name.',
        '#### `backgroundColor`',
        'Type: `string` • Path: `web.backgroundColor`',
        'Web background.',
        '#### `splash`',
        'Type: `object` • Path: `web.splash`',
        '#### Existing React Native app?',
        'Bare note.',
        '##### `backgroundColor`',
        'Type: `string` • Path: `web.splash.backgroundColor`',
        'Splash background.',
      ].join('\n')
    );
    const expoHeadingPath = '/guides/expo-heading/';
    responses.set(
      '/guides/expo-heading/index.md',
      [
        '# Guide',
        '## Expo',
        '### Setup',
        '#### Notes',
        'Expo notes.',
        '## Other',
        '### Setup',
        '#### Notes',
        'Other notes.',
      ].join('\n')
    );
    const { tools } = renderTools();

    const mapsApiKey = await tools.get_page_markdown.execute(
      { path: configPath, section: 'android.config.googleMaps.apiKey' },
      { signal }
    );
    const partialMapsApiKey = await tools.get_page_markdown.execute(
      { path: configPath, section: 'googleMaps.apiKey' },
      { signal }
    );
    const mapsGroup = await tools.get_page_markdown.execute(
      { path: configPath, section: 'expo.android.config.googleMaps' },
      { signal }
    );
    const splashSection = await tools.get_page_markdown.execute(
      { path: configPath, section: 'web.splash' },
      { signal }
    );
    const splashBg = await tools.get_page_markdown.execute(
      { path: configPath, section: 'expo.web.splash.backgroundColor' },
      { signal }
    );
    const webBg = await tools.get_page_markdown.execute(
      { path: configPath, section: 'web.backgroundColor' },
      { signal }
    );
    const policy = await tools.get_page_markdown.execute(
      { path: configPath, section: 'runtimeVersion.policy' },
      { signal }
    );
    const tintedIcon = await tools.get_page_markdown.execute(
      { path: configPath, section: 'ios.icon.tinted' },
      { signal }
    );
    const topLevelName = await tools.get_page_markdown.execute(
      { path: configPath, section: 'expo.name' },
      { signal }
    );
    const topLevelRuntime = await tools.get_page_markdown.execute(
      { path: configPath, section: 'expo.runtimeVersion' },
      { signal }
    );
    const iosRuntime = await tools.get_page_markdown.execute(
      { path: configPath, section: 'expo.ios.runtimeVersion' },
      { signal }
    );
    const expoNotes = await tools.get_page_markdown.execute(
      { path: expoHeadingPath, section: 'expo.Setup.Notes' },
      { signal }
    );

    expect(mapsApiKey).toContain('##### `googleMaps`');
    expect(mapsApiKey).toContain('Android Maps key.');
    expect(partialMapsApiKey).toBe(mapsApiKey);
    expect(mapsGroup).toContain('Google Maps config.');
    expect(mapsGroup).toContain('Android Maps key.');
    expect(splashSection).toContain('Bare note.');
    expect(splashSection).toContain('Splash background.');
    expect(splashBg).toContain('#### `splash`');
    expect(splashBg).not.toContain('Existing React Native app?');
    expect(splashBg).toContain('Splash background.');
    expect(splashBg).not.toContain('Web background.');
    expect(webBg).toContain('Web background.');
    expect(webBg).not.toContain('Splash background.');
    expect(policy).toContain('Valid values: `nativeVersion`.');
    expect(policy).not.toContain('Top-level runtime version.');
    expect(tintedIcon).toContain('The tinted icon.');
    expect(tintedIcon).not.toContain('Local path or remote URL to the iOS icon.');
    expect(topLevelName).toContain('Top-level app name.');
    expect(topLevelName).not.toContain('Web app name.');
    expect(topLevelRuntime).toContain('Top-level runtime version.');
    expect(topLevelRuntime).not.toContain('iOS runtime version.');
    expect(iosRuntime).toContain('iOS runtime version.');
    expect(iosRuntime).not.toContain('Top-level runtime version.');
    expect(expoNotes).toContain('Expo notes.');
    expect(expoNotes).not.toContain('Other notes.');

    for (const invalid of [
      'expo.bundleIdentifier',
      'expo.Navigation',
      'config.android.googleMaps.apiKey',
      'ios.policy',
      'android.apiKey',
    ]) {
      await expect(
        tools.get_page_markdown.execute({ path: configPath, section: invalid }, { signal })
      ).resolves.toEqual({
        error: expect.stringContaining(`No heading on ${configPath} matches "${invalid}".`),
      });
    }
    await expect(
      tools.get_page_markdown.execute(
        { path: expoHeadingPath, section: 'expo.Other.Notes' },
        { signal }
      )
    ).resolves.toEqual({
      error: expect.stringContaining(
        `No heading on ${expoHeadingPath} matches "expo.Other.Notes".`
      ),
    });
  });

  it('asks the Kapa assistant and returns its answer with sources', async () => {
    askKapaAsync.mockClear();
    const { tools } = renderTools();

    const answer = await tools.ask_docs.execute({ query: 'How do I add a camera?' }, { signal });

    expect(askKapaAsync).toHaveBeenCalledWith('How do I add a camera?', signal);
    expect(answer).toEqual({
      answer: 'Run npx expo install expo-camera.',
      sources: [{ title: 'Camera', url: 'https://docs.expo.dev/versions/latest/sdk/camera/' }],
    });
    await expect(tools.ask_docs.execute({ query: ' ' }, { signal })).resolves.toEqual({
      error: 'query must be a non-empty string.',
    });
    expect(askKapaAsync).toHaveBeenCalledTimes(1);
  });

  it('lists the sidebar areas, then the pages of one section', async () => {
    const { tools } = renderTools();

    const { areas } = (await tools.list_sections.execute({}, { signal })) as {
      areas: { area: string; sections: string[] }[];
    };
    const { pages } = (await tools.list_sections.execute(
      { area: 'eas', section: 'Expo Build' },
      { signal }
    )) as { pages: unknown[] };

    expect(areas.map(({ area }) => area)).toEqual(
      tools.list_sections.inputSchema.properties.area.enum
    );
    expect(areas.map(({ area }) => area)).toEqual([
      'home',
      'general',
      'eas',
      'learn',
      'reference',
      'preview',
      'archive',
    ]);
    expect(areas.find(({ area }) => area === 'eas')?.sections).toContain('Expo Build');
    expect(pages[0]).toEqual({
      section: 'Expo Build',
      title: 'Introduction',
      path: '/build/introduction',
    });
    await expect(tools.list_sections.execute({ area: 'nope' }, { signal })).resolves.toEqual({
      error: 'area must be one of: home, general, eas, learn, reference, preview, archive.',
    });
    await expect(
      tools.list_sections.execute({ area: 'eas', section: 'Nope' }, { signal })
    ).resolves.toEqual({
      error: expect.stringMatching(/^No section named "Nope" in eas\. Sections: /),
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns results and errors that match the outputSchema of each tool that has one', async () => {
    responses.set('https://QEX7PB7D46-dsn.algolia.net/1/indexes/expo/query', {
      hits: [
        {
          url: 'https://docs.expo.dev/versions/latest/sdk/camera/#permissions',
          hierarchy: { lvl0: 'Expo Camera', lvl1: 'Permissions', lvl2: null },
        },
      ],
    });
    responses.set(
      '/versions/latest/sdk/camera/index.md',
      ['---', 'title: Camera', "packageName: 'expo-camera'", '---', '# Expo Camera'].join('\n')
    );
    const { tools } = renderTools();
    const validator = new AjvJsonSchemaValidator();
    const calls: Record<
      string,
      { success: Record<string, unknown>[]; error: Record<string, unknown>[] }
    > = {
      search_docs: { success: [{ query: 'camera' }], error: [{ query: ' ' }] },
      get_page_info: {
        success: [{ path: '/versions/latest/sdk/camera/' }],
        error: [{ path: 'get-started/' }],
      },
      list_sections: {
        success: [{}, { area: 'eas', section: 'Expo Build' }],
        error: [{ area: 'eas', section: 'Nope' }],
      },
      ask_docs: { success: [{ query: 'camera' }], error: [{ query: ' ' }] },
    };

    expect(Object.values(tools).flatMap(tool => (tool.outputSchema ? [tool.name] : []))).toEqual(
      Object.keys(calls)
    );
    for (const [name, { success, error }] of Object.entries(calls)) {
      expect(ToolSchema.safeParse(tools[name]).error).toBeUndefined();
      const validate = validator.getValidator(tools[name].outputSchema ?? {});
      for (const [isError, inputs] of [
        [false, success],
        [true, error],
      ] as const) {
        for (const input of inputs) {
          const result = await tools[name].execute(input, { signal });
          expect([
            name,
            input,
            typeof result === 'object' && result !== null && 'error' in result,
          ]).toEqual([name, input, isError]);
          expect([name, input, validate(result).errorMessage]).toEqual([name, input, undefined]);
        }
      }
    }
  });

  it('rejects paths that leave the docs site before any request or navigation', async () => {
    const { tools } = renderTools();
    const offSitePaths = [
      'https://example.com/',
      'https://docs.expo.dev.example.com/',
      'http://docs.expo.dev/',
      '//example.com/',
      '/\\example.com/',
      'get-started/',
      42,
    ];

    for (const path of offSitePaths) {
      const pathError = { error: expect.stringMatching(/^path must /) };
      await expect(tools.get_page_markdown.execute({ path }, { signal })).resolves.toEqual(
        pathError
      );
      await expect(tools.navigate_page.execute({ path }, { signal })).resolves.toEqual(pathError);
      await expect(
        tools.send_feedback.execute({ feedback: 'x', path }, { signal })
      ).resolves.toEqual(pathError);
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(routerPush).not.toHaveBeenCalled();
  });

  it('returns an error for input that does not match the schema, before any request', async () => {
    const { tools } = renderTools();
    const cases: [WebMcpTool, Record<string, unknown>, string][] = [
      [
        tools.search_docs,
        { query: 'camera', foo: 1 },
        'Unknown argument "foo". Arguments: query, limit.',
      ],
      [tools.get_site_overview, { foo: 1 }, 'Unknown argument "foo". Arguments: none.'],
      [tools.search_docs, {}, 'Missing argument "query".'],
      [tools.search_docs, { query: 7 }, 'query must be a string.'],
      [tools.search_docs, { query: 'camera', limit: 2.5 }, 'limit must be an integer.'],
      [tools.search_docs, { query: 'camera', limit: 50 }, 'limit must be at most 20.'],
      [tools.search_docs, { query: 'camera', limit: 0 }, 'limit must be at least 1.'],
      [tools.search_docs, { query: 'a'.repeat(201) }, 'query must be at most 200 characters.'],
      [
        tools.search_docs,
        { query: '路由'.repeat(100) },
        'query must be at most 511 bytes as UTF-8. Shorten it.',
      ],
      [
        tools.read_skill,
        { skill_name: 'a'.repeat(101) },
        'skill_name must be at most 100 characters.',
      ],
      [
        tools.send_feedback,
        { feedback: 'a'.repeat(1001) },
        'feedback must be at most 1000 characters.',
      ],
      [
        tools.get_page_markdown,
        { path: `/${'a'.repeat(500)}` },
        'path must be at most 500 characters.',
      ],
      [
        tools.get_page_markdown,
        { section: 'a'.repeat(201) },
        'section must be at most 200 characters.',
      ],
      [
        tools.get_page_info,
        { path: `/${'a'.repeat(500)}` },
        'path must be at most 500 characters.',
      ],
      [
        tools.list_sections,
        { section: 'a'.repeat(101) },
        'section must be at most 100 characters.',
      ],
      [
        tools.navigate_page,
        { path: `/${'a'.repeat(500)}` },
        'path must be at most 500 characters.',
      ],
      [
        tools.send_feedback,
        { feedback: 'Typo', path: `/${'a'.repeat(500)}` },
        'path must be at most 500 characters.',
      ],
    ];

    for (const [tool, input, message] of cases) {
      await expect(tool.execute(input, { signal })).resolves.toEqual({ error: message });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports each call with its tool, its outcome, and the page it started on', async () => {
    window.history.pushState({}, '', '/get-started/create-a-project/');
    routerPush.mockImplementationOnce(async (url: string) => {
      window.history.pushState({}, '', url);
      return true;
    });
    responses.set('/.well-known/agent-skills/index.json', { skills: [] });
    askKapaAsync.mockRejectedValueOnce(new DOMException('The call was cancelled.', 'AbortError'));
    const cancelled = new AbortController();
    cancelled.abort();
    const { tools } = renderTools();

    await tools.navigate_page.execute({ path: '/versions/latest/sdk/camera/' }, { signal });
    await tools.search_docs.execute({ query: 'camera', foo: 1 }, { signal });
    await tools.read_skill.execute({ skill_name: 'nope' }, { signal });
    await expect(
      tools.ask_docs.execute({ query: 'camera' }, { signal: cancelled.signal })
    ).rejects.toThrow('The call was cancelled.');

    const cameraPage = '/versions/latest/sdk/camera/';
    expect(reportWebMcpToolCall.mock.calls.map(([params]) => params)).toEqual([
      {
        webmcp_tool_name: 'navigate_page',
        webmcp_outcome: 'success',
        webmcp_tool_page: '/get-started/create-a-project/',
      },
      {
        webmcp_tool_name: 'search_docs',
        webmcp_outcome: 'invalid_input',
        webmcp_tool_page: cameraPage,
      },
      {
        webmcp_tool_name: 'read_skill',
        webmcp_outcome: 'not_found',
        webmcp_tool_page: cameraPage,
        webmcp_error: 'skill',
      },
      { webmcp_tool_name: 'ask_docs', webmcp_outcome: 'cancelled', webmcp_tool_page: cameraPage },
    ]);
  });

  it('reports an input error, a missing target, and a failed request as different outcomes', async () => {
    responses.set('/.well-known/agent-skills/index.json', { skills: [] });
    const failNextRequest = (status: number) =>
      fetchMock.mockResolvedValueOnce({
        ok: false,
        status,
        text: async () => '',
        json: async () => ({}),
      });
    const { tools } = renderTools();

    await tools.search_docs.execute({ query: '   ' }, { signal });
    await tools.get_page_markdown.execute({ path: 'https://evil.example/' }, { signal });
    await tools.get_page_markdown.execute({ path: 'get-started/' }, { signal });
    await tools.get_page_markdown.execute({ section: 'Nope' }, { signal });
    await tools.list_sections.execute({ area: 'eas', section: 'Nope' }, { signal });
    await tools.read_skill.execute({ skill_name: 'nope' }, { signal });
    failNextRequest(404);
    await tools.get_page_markdown.execute({ path: '/nope/' }, { signal });
    failNextRequest(500);
    await tools.search_docs.execute({ query: 'camera' }, { signal });
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await tools.search_docs.execute({ query: 'camera' }, { signal });
    responses.set('https://api.expo.dev/v2/feedback/docs-send', {
      errors: [{ message: 'rejected' }],
    });
    await tools.send_feedback.execute({ feedback: 'Typo' }, { signal });

    expect(reportWebMcpToolCall.mock.calls.map(([params]) => params)).toEqual(
      [
        ['search_docs', 'invalid_input'],
        ['get_page_markdown', 'invalid_input'],
        ['get_page_markdown', 'invalid_input'],
        ['get_page_markdown', 'not_found', 'heading'],
        ['list_sections', 'not_found', 'sidebar_section'],
        ['read_skill', 'not_found', 'skill'],
        ['get_page_markdown', 'not_found', 'http_404'],
        ['search_docs', 'error', 'http_500'],
        ['search_docs', 'error', 'TypeError'],
        ['send_feedback', 'error', 'feedback_rejected'],
      ].map(([tool, outcome, error]) => ({
        webmcp_tool_name: tool,
        webmcp_outcome: outcome,
        webmcp_tool_page: '/',
        ...(error && { webmcp_error: error }),
      }))
    );
  });

  it('catches synchronous registerTool throws and continues registering remaining tools', () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const duplicateError = new DOMException('Duplicate tool', 'InvalidStateError');
    registerTool.mockImplementation(tool => {
      if (tool.name === 'search_docs') {
        throw duplicateError;
      }
      return undefined;
    });

    const { tools } = renderTools();

    expect(Object.keys(tools)).toHaveLength(9);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith(
      'Unable to register the WebMCP tool search_docs',
      duplicateError
    );
    errorSpy.mockRestore();
  });

  it('signals readiness with waitForToolsUntil and resolves the head promise after all registrations settle', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const waitForToolsUntil = jest.fn<(promise: Promise<unknown>) => void>();
    const headResolve = jest.fn();
    window.__expoWebMcpReady = headResolve;

    const deferreds: { resolve: () => void; reject: (error: Error) => void }[] = [];
    const syncError = new DOMException('Duplicate tool', 'InvalidStateError');
    const asyncError = new Error('Async registration failure');

    registerTool.mockImplementation(tool => {
      if (tool.name === 'search_docs') {
        throw syncError;
      }
      return new Promise<void>((resolve, reject) => {
        deferreds.push({ resolve, reject });
      });
    });

    setModelContext({ registerTool, waitForToolsUntil });
    render(<WebMcpTools />);

    expect(waitForToolsUntil).toHaveBeenCalledTimes(1);
    const [readyPromise] = waitForToolsUntil.mock.calls[0];
    let readySettled = false;
    void readyPromise.then(() => {
      readySettled = true;
    });

    deferreds[0].reject(asyncError);
    for (const deferred of deferreds.slice(1, -1)) {
      deferred.resolve();
    }
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(readySettled).toBe(false);
    expect(headResolve).not.toHaveBeenCalled();

    deferreds.at(-1)?.resolve();
    await readyPromise;
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(readySettled).toBe(true);
    expect(headResolve).toHaveBeenCalledTimes(1);
    expect(window.__expoWebMcpReady).toBeUndefined();
    expect(errorSpy).toHaveBeenCalledWith(
      'Unable to register the WebMCP tool search_docs',
      syncError
    );
    expect(errorSpy).toHaveBeenCalledWith(
      'Unable to register the WebMCP tool get_page_markdown',
      asyncError
    );
    errorSpy.mockRestore();
  });

  it('resolves and clears the head readiness callback on bailout and early unmount', async () => {
    const bailoutResolve = jest.fn();
    window.__expoWebMcpReady = bailoutResolve;

    const { unmount: unmountBailout } = render(<WebMcpTools />);
    expect(bailoutResolve).toHaveBeenCalledTimes(1);
    expect(window.__expoWebMcpReady).toBeUndefined();
    unmountBailout();

    const unmountResolve = jest.fn();
    window.__expoWebMcpReady = unmountResolve;
    const resolvers: (() => void)[] = [];
    registerTool.mockImplementation(
      () =>
        new Promise<void>(resolve => {
          resolvers.push(resolve);
        })
    );

    const { unmount, options } = renderTools();
    expect(unmountResolve).not.toHaveBeenCalled();

    unmount();

    expect(options.every(({ signal: toolSignal }) => toolSignal.aborted)).toBe(true);
    expect(unmountResolve).toHaveBeenCalledTimes(1);
    expect(window.__expoWebMcpReady).toBeUndefined();

    for (const resolve of resolvers) {
      resolve();
    }
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(unmountResolve).toHaveBeenCalledTimes(1);
  });

  it('still settles head readiness and cleans up tools if waitForToolsUntil throws', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const waitError = new Error('waitForToolsUntil failed');
    const waitForToolsUntil = jest.fn(() => {
      throw waitError;
    });
    const headResolve = jest.fn();
    window.__expoWebMcpReady = headResolve;

    setModelContext({ registerTool, waitForToolsUntil });
    const { unmount } = render(<WebMcpTools />);
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(registerTool).toHaveBeenCalledTimes(9);
    expect(errorSpy).toHaveBeenCalledWith('Unable to signal WebMCP tool readiness', waitError);
    expect(headResolve).toHaveBeenCalledTimes(1);
    expect(window.__expoWebMcpReady).toBeUndefined();

    const options = registerTool.mock.calls.map(([, toolOptions]) => toolOptions);
    unmount();
    expect(options.every(({ signal: toolSignal }) => toolSignal.aborted)).toBe(true);
    errorSpy.mockRestore();
  });
});
