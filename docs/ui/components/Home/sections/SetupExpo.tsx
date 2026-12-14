import { copyToClipboardAsync, mergeClasses } from '@expo/styleguide';
import { CheckIcon } from '@expo/styleguide-icons/outline/CheckIcon';
import { Copy03Icon } from '@expo/styleguide-icons/outline/Copy03Icon';
import { useState } from 'react';

import { SectionHeader } from '~/ui/components/Home/components';
import { A } from '~/ui/components/Text';

type Mode = 'agent' | 'terminal';

const MODES: { value: Mode; label: string }[] = [
  { value: 'agent', label: 'Agent' },
  { value: 'terminal', label: 'Terminal' },
];

type Step = {
  title: string;
  // A prompt for an AI agent. It wraps and uses the body font.
  prompt: string;
  // The same step as a terminal command. It stays on one line in a mono font.
  command: string;
  note: string;
  href: string;
};

// The steps run in order, and a user does all three. Each step has an agent prompt and the same
// step as a terminal command. The toggle switches between them; the agent comes first.
const STEPS: Step[] = [
  {
    title: 'Give your agent Expo',
    prompt: 'Add Expo Skills to this project with npx skills add expo/skills.',
    command: 'npx skills add expo/skills',
    note: 'Teaches your agent the Expo SDK, Expo Router, and EAS.',
    href: '/skills/',
  },
  {
    title: 'Create your app',
    prompt: 'Create a new Expo app and tell me how to run it on my phone.',
    command: 'npx create-expo-app@latest',
    note: 'Creates a new project that you can open on your phone.',
    href: '/get-started/create-a-project/',
  },
  {
    title: 'Connect Expo services',
    prompt: 'Install EAS CLI and sign me in to my Expo account.',
    command: 'npm install --global eas-cli && eas login',
    note: 'Lets you and your agent build, submit, and update your app in the cloud.',
    href: '/eas/',
  },
];

export function SetupExpo() {
  const [mode, setMode] = useState<Mode>('agent');
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const isAgent = mode === 'agent';

  async function onCopyAsync(index: number) {
    await copyToClipboardAsync(isAgent ? STEPS[index].prompt : STEPS[index].command);
    setCopiedIndex(index);
    setTimeout(() => {
      setCopiedIndex(current => (current === index ? null : current));
    }, 1500);
  }

  return (
    <>
      <SectionHeader
        title="Set up Expo"
        description="Three steps, with your agent or in a terminal"
        action={
          <div
            role="group"
            aria-label="Show steps for"
            className="flex shrink-0 rounded-full border-[0.5px] border-default bg-subtle p-0.5">
            {MODES.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                onClick={() => {
                  setMode(value);
                  setCopiedIndex(null);
                }}
                className={mergeClasses(
                  'rounded-full px-3 py-1 text-xs leading-[1.4] font-medium text-secondary transition max-md:h-11 max-md:px-4',
                  'hocus:text-default',
                  mode === value && 'bg-default text-default shadow-xs'
                )}>
                {label}
              </button>
            ))}
          </div>
        }
      />
      <ol className="m-0! list-none overflow-hidden rounded-lg border-[0.5px] border-default bg-screen p-0">
        {STEPS.map((step, index) => (
          <li
            key={step.title}
            className="m-0! flex gap-4 border-b-[0.5px] border-secondary p-4 last:border-b-0 max-sm:gap-3">
            <span
              aria-hidden="true"
              className="flex size-6 shrink-0 items-center justify-center rounded-full bg-element text-xs font-semibold text-default">
              {index + 1}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <span className="text-sm leading-6 font-semibold text-default">{step.title}</span>
              <div className="flex items-center gap-2 rounded-md border-[0.5px] border-default bg-subtle py-1 pr-1 pl-3">
                <span
                  className={mergeClasses(
                    'min-w-0 flex-1 text-sm leading-[1.4] text-default',
                    isAgent
                      ? 'py-1 font-medium'
                      : 'overflow-x-auto py-1 font-mono tracking-[-0.42px] whitespace-nowrap'
                  )}>
                  {isAgent ? step.prompt : step.command}
                </span>
                <button
                  type="button"
                  onClick={() => onCopyAsync(index)}
                  aria-label={`${isAgent ? 'Copy prompt' : 'Copy command'}: ${step.title}`}
                  className="shrink-0 self-start rounded-sm p-2 transition hocus:bg-element">
                  {copiedIndex === index ? (
                    <CheckIcon aria-hidden="true" className="icon-xs text-success" />
                  ) : (
                    <Copy03Icon aria-hidden="true" className="icon-xs text-icon-default" />
                  )}
                </button>
              </div>
              <p className="text-sm leading-[1.4] font-medium text-secondary">
                {step.note}{' '}
                <A
                  href={step.href}
                  isStyled
                  className="text-secondary underline hocus:text-link hocus:opacity-100">
                  Learn more
                </A>
              </p>
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}
