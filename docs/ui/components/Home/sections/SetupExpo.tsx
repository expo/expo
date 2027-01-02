import { copyToClipboardAsync, mergeClasses } from '@expo/styleguide';
import { CheckIcon } from '@expo/styleguide-icons/outline/CheckIcon';
import { Copy03Icon } from '@expo/styleguide-icons/outline/Copy03Icon';
import { useState } from 'react';

import { SectionHeader } from '~/ui/components/Home/components';
import { A } from '~/ui/components/Text';

type Line = {
  text: string;
  comment: string;
  href: string;
};

// One view holds every step, because a user runs all of them in order. The tabs only switch
// between doing the steps with an agent or in a terminal. The agent comes first.
const TABS: { label: string; isPrompt: boolean; lines: Line[] }[] = [
  {
    label: 'Agent',
    isPrompt: true,
    lines: [
      {
        text: 'Add Expo Skills with npx skills add expo/skills. Then create a new Expo app with npx create-expo-app@latest and tell me how to run it on my phone. Then install EAS CLI and sign me in to my Expo account.',
        comment: 'Set up your agent',
        href: '/agents/',
      },
    ],
  },
  {
    label: 'Terminal',
    isPrompt: false,
    lines: [
      {
        text: 'npx skills add expo/skills',
        comment: 'Give your agent Expo',
        href: '/skills/',
      },
      {
        text: 'npx create-expo-app@latest',
        comment: 'Create your app',
        href: '/get-started/create-a-project/',
      },
      {
        text: 'npm install --global eas-cli && eas login',
        comment: 'Connect Expo services',
        href: '/eas/',
      },
    ],
  },
];

export function SetupExpo() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [copied, setCopied] = useState(false);
  const activeTab = TABS[activeIndex];

  async function onCopyAsync() {
    await copyToClipboardAsync(activeTab.lines.map(line => line.text).join('\n'));
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
    }, 1500);
  }

  return (
    <>
      <SectionHeader
        title="Set up Expo"
        description="Three steps, with your agent or in a terminal"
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
                  setCopied(false);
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
            aria-label={activeTab.isPrompt ? 'Copy prompt' : 'Copy commands'}
            className="ml-auto rounded-sm p-2 transition hocus:bg-element">
            {copied ? (
              <CheckIcon aria-hidden="true" className="icon-xs text-success" />
            ) : (
              <Copy03Icon aria-hidden="true" className="icon-xs text-icon-default" />
            )}
          </button>
        </div>
        <ul
          role="tabpanel"
          id="setup-expo-panel"
          aria-labelledby={`setup-expo-tab-${activeIndex}`}
          className="m-0! flex list-none flex-col gap-4 overflow-x-auto p-4 font-mono text-sm leading-[1.4] tracking-[-0.42px] whitespace-pre">
          {activeTab.lines.map(line => (
            <li
              key={line.text}
              className={mergeClasses(
                'm-0!',
                activeTab.isPrompt && 'flex flex-col gap-4 whitespace-normal'
              )}>
              <span className="text-default">{line.text}</span>{' '}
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
    </>
  );
}
