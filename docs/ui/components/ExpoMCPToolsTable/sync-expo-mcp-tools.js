import { Client } from '@modelcontextprotocol/sdk/client';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ensureTrailingPeriod } from '../utils/syncUtils.ts';
import { getExpoMcpAccessToken, EXPO_MCP_URL } from './expo-mcp-oauth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_FILE = path.join(__dirname, 'data/expo-mcp-tools.json');

const GITHUB_RAW_BASE =
  'https://raw.githubusercontent.com/expo/expo-mcp/main/packages/expo-mcp/src/mcp';

/**
 * Source files in the expo-mcp repo that contain registerTool/registerPrompt calls.
 */
const TOOL_SOURCE_FILES = ['tools.ts', 'tools/automation.ts'];
const PROMPT_SOURCE_FILES = ['prompts.ts'];

/**
 * Requirements for local tools that need specific libraries.
 * Keyed by tool name.
 */
const LOCAL_REQUIREMENTS = {
  expo_router_sitemap: 'requires `expo-router` library',
};

/**
 * Requirements for server tools that have plan-specific availability.
 * Keyed by tool name.
 */
const SERVER_REQUIREMENTS = {
  search_documentation: 'requires an Expo Services paid plan',
};

/**
 * Example prompts for server tools (docs-only, not from MCP server).
 * Keyed by tool name.
 */
const SERVER_EXAMPLE_PROMPTS = {
  learn: 'learn how to use expo-router',
  search_documentation: 'search documentation for CNG',
  read_documentation: 'read the Expo Router docs page',
  add_library: 'add sqlite and basic CRUD to the app',
  build_info: 'get the status of my latest iOS build',
  build_list: 'list the recent builds for this project',
  build_logs: 'show me the logs for the failed build',
  build_run: 'run a production build for iOS',
  build_cancel: 'cancel the build that is currently in progress',
  build_submit: 'submit the latest build to the App Store',
  testflight_crashes: 'show me recent TestFlight crashes',
  testflight_feedback: 'show TestFlight feedback for my app',
  workflow_create: 'create a CI/CD workflow for building and deploying',
  workflow_info: 'get the status of the latest workflow run',
  workflow_list: 'list the recent workflow runs',
  workflow_logs: 'show me the logs for the build job in the workflow',
  workflow_run: 'run the build-and-deploy workflow',
  workflow_cancel: 'cancel the running workflow',
  workflow_validate: 'validate my workflow file',
  observe_versions: 'list the app versions Observe has seen in the last 30 days',
  observe_metrics_summary: 'did startup get slower in the latest iOS release',
  observe_metrics: 'find the slowest cold launches this week',
  observe_routes: 'which routes have the worst time to interactive on Android',
  observe_event_names: 'which custom events is the app emitting',
  observe_events: 'show the latest onboarding.completed events',
  observe_session: 'show the timeline for session <session-id>',
  observe_errors: 'list the most common errors and crashes from the last 7 days',
  observe_error_occurrences: 'show the stack trace of the latest occurrence of error <fingerprint>',
  observe_error_breakdown: 'which app versions and devices have error <fingerprint>',
  observe_span_names: 'which kinds of network requests does the app record',
  observe_spans: 'find network requests that took longer than 2 seconds today',
  observe_trace: 'show every span of trace <trace-id>',
  sentry_issue: 'show the stack trace and tags of Sentry issue <issue-id>',
  usage_budget_get: 'check how much of my usage budget is left',
  usage_budget_create: 'create a usage budget of 60 minutes for this task',
  sandbox_create: 'create a sandbox for my project and run the tests',
  sandbox_list: 'list my running sandboxes',
  sandbox_wait: 'wait until the sandbox is ready',
  sandbox_exec: 'run the test suite in the sandbox',
  sandbox_write_stdin: 'show the latest output from the dev server in the sandbox',
  sandbox_read_file: 'read package.json from the sandbox',
  sandbox_artifact_create: 'upload the test report from the sandbox',
  sandbox_artifact_get: 'get a download link for the test report',
  sandbox_artifact_list: 'list the files uploaded from the sandbox',
  sandbox_stop: 'stop the sandbox when the tests finish',
  simulator_start: 'start a cloud iOS simulator with my latest build',
  simulator_get: 'show the screen recording from the simulator session',
  simulator_list: 'list my cloud simulator sessions for this branch',
  simulator_stop: 'stop the cloud simulator',
  automation_tap: 'tap the login button on the cloud simulator',
  automation_take_screenshot: 'take a screenshot of the cloud simulator',
  automation_find_view: "check that the view with testID 'submit-button' is visible",
  automation_type: "type 'hello' into the search field",
  automation_scroll: 'scroll down to the end of the list',
  appstore_reviews: 'show the latest App Store reviews for my app',
  appstore_reply_review: 'reply to the latest 1-star App Store review',
  appstore_delete_review_response: 'delete my response to that App Store review',
  playstore_crashes: 'show recent crashes and ANRs from Google Play',
  playstore_reviews: "show this week's Google Play reviews",
  playstore_reply_review: 'reply to the latest Google Play review',
};

/**
 * Example prompts for local tools (docs-only, not in source code).
 * Keyed by tool/prompt name.
 */
const LOCAL_EXAMPLE_PROMPTS = {
  expo_router_sitemap: 'check the expo-router-sitemap output',
  open_devtools: 'open devtools',
  collect_app_logs: 'collect app logs from the iOS simulator',
  automation_tap: 'tap the screen at x=12, y=22',
  automation_take_screenshot: 'take a screenshot and verify the blue circle view',
  automation_find_view: "dump properties for testID 'button-123'",
};

/**
 * Server tools that are internal/not user-facing and should be excluded from docs.
 */
const SERVER_TOOLS_EXCLUDE = new Set([
  'generate_agents_md',
  'generate_claude_md',
  'expo_mcp_diagnostics',
]);

async function fetchText(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: ${response.status} ${response.statusText}`);
  }
  return response.text();
}

/**
 * Fetches server tools from the Expo MCP server using the MCP client SDK.
 *
 * mcp.expo.dev is an OAuth 2.0 protected resource (it no longer accepts Expo
 * personal access tokens), so this runs the authorization-code + PKCE flow via
 * getExpoMcpAccessToken() and sends the resulting access token as a bearer.
 */
async function fetchServerTools() {
  const token = await getExpoMcpAccessToken();

  const client = new Client({ name: 'expo-docs-sync', version: '1.0.0' });

  const transport = new StreamableHTTPClientTransport(new URL(EXPO_MCP_URL), {
    requestInit: {
      headers: { Authorization: `Bearer ${token}` },
    },
  });

  await client.connect(transport);

  const allTools = [];
  let toolCursor;
  do {
    const { tools, nextCursor } = await client.listTools({ cursor: toolCursor });
    allTools.push(...tools);
    toolCursor = nextCursor;
  } while (toolCursor);

  await client.close();

  return allTools
    .filter(tool => !SERVER_TOOLS_EXCLUDE.has(tool.name))
    .map(tool => ({
      name: tool.name,
      description: ensureTrailingPeriod(tool.description),
      examplePrompt: SERVER_EXAMPLE_PROMPTS[tool.name] ?? '',
      availability: 'Server',
      ...(SERVER_REQUIREMENTS[tool.name] && { requirements: SERVER_REQUIREMENTS[tool.name] }),
    }));
}

/**
 * Parses registerTool/registerPrompt calls from TypeScript source files.
 * Extracts name and description from the registration config object.
 *
 * Matches patterns like:
 *   server.registerTool(
 *     'tool_name',
 *     {
 *       title: 'Tool title',
 *       description: 'Tool description',
 */
function parseRegistrations(content, method) {
  const results = [];
  const regex = new RegExp(
    `server\\.${method}\\(\\s*'([^']+)',[\\s\\S]*?description:\\s*(?:'([^']*(?:\\\\'[^']*)*)'|"([^"]*)")`,
    'g'
  );

  let match;
  while ((match = regex.exec(content)) !== null) {
    const description = match[2] ?? match[3];
    results.push({
      name: match[1],
      description: ensureTrailingPeriod(description.replace(/\\'/g, "'")),
    });
  }
  return results;
}

/**
 * Fetches a source file from the expo-mcp GitHub repo and parses registrations.
 */
async function fetchAndParseRegistrations(file, method) {
  const url = `${GITHUB_RAW_BASE}/${file}`;
  console.log(`  Fetching ${file}...`);
  const content = await fetchText(url);
  return parseRegistrations(content, method);
}

function writeOutput(data) {
  const outputDir = path.dirname(OUTPUT_FILE);
  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(data, null, 2) + '\n');
}

async function main() {
  try {
    console.log('Fetching server tools from mcp.expo.dev...');
    const serverTools = await fetchServerTools();

    console.log('Fetching local tools from expo/expo-mcp repo...');
    const localToolResults = await Promise.all(
      TOOL_SOURCE_FILES.map(file => fetchAndParseRegistrations(file, 'registerTool'))
    );
    const localTools = localToolResults.flat().map(tool => ({
      ...tool,
      examplePrompt: LOCAL_EXAMPLE_PROMPTS[tool.name] ?? '',
      availability: 'Local',
      ...(LOCAL_REQUIREMENTS[tool.name] && { requirements: LOCAL_REQUIREMENTS[tool.name] }),
    }));

    console.log('Fetching prompts from expo/expo-mcp repo...');
    const localPromptResults = await Promise.all(
      PROMPT_SOURCE_FILES.map(file => fetchAndParseRegistrations(file, 'registerPrompt'))
    );
    const localPrompts = localPromptResults.flat().map(prompt => ({
      ...prompt,
      availability: 'Local',
    }));

    const allTools = [...serverTools, ...localTools];

    writeOutput({
      source: {
        server: EXPO_MCP_URL,
        localRepo: 'expo/expo-mcp',
        fetchedAt: new Date().toISOString(),
      },
      totalTools: allTools.length,
      totalPrompts: localPrompts.length,
      tools: allTools,
      prompts: localPrompts,
    });

    console.log(
      `Saved ${serverTools.length} server tools + ${localTools.length} local tools + ${localPrompts.length} prompts to ${path.relative(process.cwd(), OUTPUT_FILE)}`
    );
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

main();
