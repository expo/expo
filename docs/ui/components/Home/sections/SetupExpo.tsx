import { copyToClipboardAsync, mergeClasses } from '@expo/styleguide';
import { CheckIcon } from '@expo/styleguide-icons/outline/CheckIcon';
import { Copy03Icon } from '@expo/styleguide-icons/outline/Copy03Icon';
import { useState } from 'react';

import { SectionHeader } from '~/ui/components/Home/components';
import { A } from '~/ui/components/Text';

type Line = {
  command: string;
  comment: string;
  href: string;
  // A prompt is text for an AI agent. It wraps, and its link goes on the next line.
  isPrompt?: boolean;
};

// Keep each tab short: the commands that get a new project running, not every command.
const TABS: { label: string; description: string; lines: Line[] }[] = [
  {
    label: 'CLI',
    description: 'Create a project, run it, and ship a first build with Expo CLI.',
    lines: [
      {
        command: 'npx create-expo-app@latest',
        comment: 'Create a new project',
        href: '/get-started/create-a-project/',
      },
      {
        command: 'npx expo start',
        comment: 'Start the development server',
        href: '/get-started/start-developing/',
      },
      {
        command: 'npx testflight',
        comment: 'Build and upload to TestFlight in one command',
        href: '/build-reference/npx-testflight/',
      },
    ],
  },
  {
    label: 'AI agents',
    description: 'Paste this prompt into your AI agent to create a new Expo app.',
    lines: [
      {
        command:
          'Add Expo Skills with npx skills add expo/skills. Then create a new Expo app with npx create-expo-app@latest and tell me how to run it on my phone.',
        comment: 'Set up your agent',
        href: '/agents/',
        isPrompt: true,
      },
    ],
  },
  {
    label: 'Services',
    description: 'Build, submit, and update your app in the cloud with EAS CLI.',
    lines: [
      {
        command: 'npm install --global eas-cli && eas login',
        comment: 'Install EAS CLI and sign in',
        href: '/build/setup/',
      },
      {
        command: 'eas build --platform all',
        comment: 'Build Android and iOS apps in the cloud',
        href: '/build/introduction/',
      },
      {
        command: 'eas submit --platform ios',
        comment: 'Submit to the app stores',
        href: '/deploy/submit-to-app-stores/',
      },
      {
        command: 'eas update --channel production',
        comment: 'Send an over-the-air update',
        href: '/eas-update/introduction/',
      },
    ],
  },
];

export function SetupExpo() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [copied, setCopied] = useState(false);
  const activeTab = TABS[activeIndex];

  async function onCopyAsync() {
    await copyToClipboardAsync(activeTab.lines.map(line => line.command).join('\n'));
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
    }, 1500);
  }

  return (
    <>
      <SectionHeader
        title="Set up Expo"
        description="Get started with Expo in a few commands and prompts"
      />
      <div className="overflow-hidden rounded-lg border-[0.5px] border-default bg-screen">
        <div className="flex items-center gap-4 border-b-[0.5px] border-secondary px-4">
          <div role="tablist" aria-label="Set up Expo" className="flex gap-4 overflow-x-auto">
            {TABS.map((tab, index) => (
              <button
                key={tab.label}
                type="button"
                role="tab"
                id={`setup-expo-tab-${index}`}
                aria-selected={index === activeIndex}
                aria-controls="setup-expo-panel"
                onClick={() => {
                  setActiveIndex(index);
                }}
                className={mergeClasses(
                  'border-b-2 border-transparent py-3 text-sm leading-[1.4] font-medium whitespace-nowrap text-secondary transition',
                  'hocus:text-default',
                  index === activeIndex && 'border-[currentColor] text-default'
                )}>
                {tab.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onCopyAsync}
            aria-label={
              activeTab.lines.some(line => line.isPrompt) ? 'Copy prompt' : 'Copy commands'
            }
            className="ml-auto rounded-sm p-2 transition hocus:bg-element">
            {copied ? (
              <CheckIcon aria-hidden="true" className="icon-xs text-success" />
            ) : (
              <Copy03Icon aria-hidden="true" className="icon-xs text-icon-default" />
            )}
          </button>
        </div>
        <div
          role="tabpanel"
          id="setup-expo-panel"
          aria-labelledby={`setup-expo-tab-${activeIndex}`}
          className="flex flex-col gap-4 overflow-x-auto p-4">
          <p className="text-sm leading-[1.4] font-medium text-secondary">
            {activeTab.description}
          </p>
          <ul className="m-0! flex list-none flex-col gap-4 p-0 font-mono text-sm leading-[1.4] tracking-[-0.42px] whitespace-pre">
            {activeTab.lines.map(line => (
              <li
                key={line.command}
                className={mergeClasses(
                  'm-0!',
                  line.isPrompt && 'flex flex-col gap-4 whitespace-normal'
                )}>
                <span className="text-default">{line.command}</span>{' '}
                <A
                  href={line.href}
                  isStyled
                  className="text-secondary hocus:text-link hocus:underline hocus:opacity-100">
                  {`// ${line.comment}`}
                </A>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}
