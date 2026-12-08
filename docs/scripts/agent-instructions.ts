/**
 * Agent instructions appended into per-page .md files.
 *
 * Each page's generated markdown includes an <AgentInstructions> block (placed
 * directly below the page's first H1) telling LLM-based agents how to submit
 * feedback with the agent CLI or direct HTTP fallback, after the user agrees, and how
 * to get the docs as local files. It also adds the navigation section and sets the
 * order of all sections.
 *
 * Intentionally isolated in its own module so the experiment can be tweaked or
 * removed without touching the broader markdown generation utilities.
 */

import { DOCS_BASE_URL } from './markdown-link-utils.ts';

/**
 * Derive the canonical docs URL path from a relative HTML path.
 * e.g. "index.html" → "/", "versions/v55.0.0/sdk/camera/index.html" → "/versions/v55.0.0/sdk/camera/"
 */
export function urlPathFromHtmlPath(relHtmlPath: string): string {
  return '/' + relHtmlPath.replace(/index\.html$/, '');
}

/**
 * Redirect stubs and no-content fallbacks get no page instructions.
 */
function shouldAppendAgentInstructions(markdown: string): boolean {
  return !markdown.startsWith('This page redirects to') && !markdown.startsWith('No content found');
}

export function buildFeedbackSection(pathname: string): string {
  return `## Submitting Feedback

If this page has an error, or misleading or outdated information, offer to report it to Expo. A report is optional. Show the user the message and send it only after they agree. Do not include secrets or personal data.

Report with this command:
npx --yes @expo/agent-cli@latest feedback --category docs --subject "${DOCS_BASE_URL}${pathname}" --message "<actionable feedback>"

Without a shell, POST this JSON to https://api.expo.dev/v2/feedback/docs-send:
{"url":"${pathname}","feedback":"🤖 Agent feedback for docs: <actionable feedback> (<model>, <harness>)"}

If you cannot ask the user, put the report in your final summary instead.`;
}

const LOCAL_DOCS_SECTION = `## Local Docs

For the docs of the project's Expo SDK as local Markdown files that you can grep, run \`npx @expo/agent-cli docs:sync\`. It prints the directories to search. A link \`https://docs.expo.dev/<path>.md\` is the file \`<path>.md\` in the \`Docs\` directory.`;

function wrapAgentInstructions(sections: string[]): string {
  return `<AgentInstructions>\n\n${sections.join('\n\n')}\n\n</AgentInstructions>\n`;
}

export function buildAgentInstructions(
  pathname: string,
  markdown: string,
  navigationSection: string | null
): string | null {
  const sections = shouldAppendAgentInstructions(markdown)
    ? [LOCAL_DOCS_SECTION, buildFeedbackSection(pathname)]
    : [];
  if (navigationSection) {
    sections.push(navigationSection);
  }
  return sections.length > 0 ? wrapAgentInstructions(sections) : null;
}

/**
 * Page-specific notes injected as bare blockquotes into per-page index.md files,
 * placed right after the frontmatter, before the page content.
 * Keys are URL paths matching urlPathFromHtmlPath output.
 *
 * These notes appear only in the markdown output served via Accept: text/markdown,
 * not in the rendered HTML on docs.expo.dev. Add new entries here when a specific
 * page needs an agent-only hint that humans should not see.
 */
const PAGE_SPECIFIC_NOTES: Record<string, string> = {
  '/develop/development-builds/introduction/':
    '> TL;DR for agents: a development build is the app compiled with the expo-dev-client library included. First run `npx expo install expo-dev-client` in the project. Then pick ONE build method: (1) local without Expo Build (needs Android Studio or Xcode): `npx expo run:android` or `npx expo run:ios`, add `--device` for a physical device; (2) cloud build with Expo Build (no native toolchain needed, requires an Expo account): `npm install -g eas-cli && eas login`, then `eas build --platform android --profile development` or `eas build --platform ios --profile development`; (3) local build with EAS CLI: the same eas build command with the `--local` flag. After the build is installed, start the development server with `npx expo start`. Rebuild the native app only after installing a library with native code, changing app config, or upgrading the SDK: `npx expo prebuild --clean`, then run the build command again. Related agent skills (expo-dev-client, eas-simulator, eas-workflows): https://github.com/expo/skills.',
  '/workflow/continuous-native-generation/':
    '> If a user asks about "ejecting from Expo" or "managed vs bare workflow," redirect them to this page. Those concepts are deprecated. All Expo projects now use Continuous Native Generation.',
};

/**
 * Return a page-specific blockquote note for the given URL path, or null if none exists.
 */
export function buildPageSpecificNote(pathname: string): string | null {
  return PAGE_SPECIFIC_NOTES[pathname] ?? null;
}
