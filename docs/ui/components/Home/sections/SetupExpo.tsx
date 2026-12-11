import { copyToClipboardAsync, mergeClasses } from '@expo/styleguide';
import { CheckIcon } from '@expo/styleguide-icons/outline/CheckIcon';
import { Copy03Icon } from '@expo/styleguide-icons/outline/Copy03Icon';
import { type ReactNode, useState } from 'react';

import { SectionHeader } from '~/ui/components/Home/components';
import { A } from '~/ui/components/Text';

type Step = {
  title: string;
  // The text to copy: a terminal command, or a prompt for an AI agent.
  code: string;
  // A prompt wraps and uses the body font. A command stays on one line in a mono font.
  isPrompt?: boolean;
  note: ReactNode;
  href: string;
};

function InlineCommand({ children }: { children: string }) {
  return <span className="font-mono text-[13px] text-default">{children}</span>;
}

// The steps run in order. Each one names both the agent and the CLI, because a user does all
// three, with an agent and with the CLI. They are not separate paths.
const STEPS: Step[] = [
  {
    title: 'Give your agent Expo',
    code: 'npx skills add expo/skills',
    note: 'Teaches your agent the Expo SDK, Expo Router, and EAS.',
    href: '/skills/',
  },
  {
    title: 'Create your app',
    code: 'Create a new Expo app and tell me how to run it on my phone.',
    isPrompt: true,
    note: (
      <>
        Paste this prompt into your agent. It runs{' '}
        <InlineCommand>npx create-expo-app@latest</InlineCommand> for you.
      </>
    ),
    href: '/get-started/create-a-project/',
  },
  {
    title: 'Connect Expo services',
    code: 'npm install --global eas-cli && eas login',
    note: 'Lets you and your agent build, submit, and update your app in the cloud.',
    href: '/eas/',
  },
];

export function SetupExpo() {
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  async function onCopyAsync(index: number) {
    await copyToClipboardAsync(STEPS[index].code);
    setCopiedIndex(index);
    setTimeout(() => {
      setCopiedIndex(current => (current === index ? null : current));
    }, 1500);
  }

  return (
    <>
      <SectionHeader title="Set up Expo" description="Three steps to set up Expo with your agent" />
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
                    step.isPrompt
                      ? 'py-1 font-medium'
                      : 'overflow-x-auto py-1 font-mono tracking-[-0.42px] whitespace-nowrap'
                  )}>
                  {step.code}
                </span>
                <button
                  type="button"
                  onClick={() => onCopyAsync(index)}
                  aria-label={step.isPrompt ? 'Copy prompt' : 'Copy command'}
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
