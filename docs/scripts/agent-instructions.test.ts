import { buildFeedbackSection, buildPageInstructionSections } from './agent-instructions.ts';

describe('buildFeedbackSection', () => {
  it('asks for consent and prints the agent CLI command and HTTP fallback for the page', () => {
    expect(buildFeedbackSection('/skills/')).toBe(`## Submitting Feedback

If this page has an error, or misleading or outdated information, offer to report it to Expo. A report is optional. Show the user the message and send it only after they agree. Do not include secrets or personal data.

Report with this command:
npx --yes @expo/agent-cli@latest feedback --category docs --subject "https://docs.expo.dev/skills/" --message "<actionable feedback>"

Without a shell, POST this JSON to https://api.expo.dev/v2/feedback/docs-send:
{"url":"/skills/","feedback":"🤖 Agent feedback for docs: <actionable feedback> (<model>, <harness>)"}

If you cannot ask the user, put the report in your final summary instead.`);
  });
});

describe('buildPageInstructionSections', () => {
  it('puts the local docs section before the feedback section', () => {
    const sections = buildPageInstructionSections('/skills/', '# Skills');
    expect(sections).toHaveLength(2);
    expect(sections[0]).toContain('npx @expo/agent-cli docs:sync');
    expect(sections[1]).toBe(buildFeedbackSection('/skills/'));
  });

  it('returns no sections for a redirect stub', () => {
    expect(buildPageInstructionSections('/old/', 'This page redirects to /new/')).toEqual([]);
  });
});
