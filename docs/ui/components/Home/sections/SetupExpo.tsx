import { copyToClipboardAsync, mergeClasses } from '@expo/styleguide';
import { CheckIcon } from '@expo/styleguide-icons/outline/CheckIcon';
import { Copy03Icon } from '@expo/styleguide-icons/outline/Copy03Icon';
import { useState } from 'react';

import { SectionHeader } from '~/ui/components/Home/components';

type Line = {
  command: string;
  comment: string;
};

const TABS: { label: string; lines: Line[] }[] = [
  {
    label: 'CLI',
    lines: [
      {
        command: 'npx create-expo-app@latest --template default@sdk-58',
        comment: 'Get a new project started',
      },
      { command: 'npx expo start', comment: 'Start your project' },
      { command: 'npx testflight', comment: 'Deploy to TestFlight' },
    ],
  },
  {
    label: 'Agent prompts',
    lines: [
      {
        command: 'claude plugin install expo@claude-plugins-official',
        comment: 'Add Expo to Claude Code',
      },
      {
        command: 'codex plugin add expo2@openai-curated-remote',
        comment: 'Add Expo to Codex',
      },
      {
        command: "devin plugins install 'expo/skills#plugins/expo'",
        comment: 'Add Expo to Devin',
      },
    ],
  },
  {
    label: 'Services',
    lines: [
      { command: 'npm install --global eas-cli', comment: 'Install EAS CLI' },
      { command: 'eas build', comment: 'Build your app in the cloud' },
      { command: 'eas submit', comment: 'Submit your app to the app stores' },
      { command: 'eas update', comment: 'Send an over-the-air update' },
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
        title="Setup Expo"
        description="Get started with Expo in a few commands and prompts"
      />
      <div className="overflow-hidden rounded-lg border-[0.5px] border-default bg-screen">
        <div className="flex items-center gap-4 border-b-[0.5px] border-secondary px-4">
          <div role="tablist" aria-label="Setup Expo" className="flex gap-4 overflow-x-auto">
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
            aria-label="Copy commands"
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
          className="flex flex-col gap-5 overflow-x-auto p-4 font-mono text-sm leading-[1.4] tracking-[-0.42px] whitespace-pre">
          {activeTab.lines.map(line => (
            <div key={line.command}>
              <span className="text-default">{line.command}</span>{' '}
              <span className="text-secondary">{`// ${line.comment}`}</span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
