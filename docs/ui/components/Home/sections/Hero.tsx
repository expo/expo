import { copyToClipboardAsync, mergeClasses } from '@expo/styleguide';
import { CheckIcon } from '@expo/styleguide-icons/outline/CheckIcon';
import { Copy02Icon } from '@expo/styleguide-icons/outline/Copy02Icon';
import { useState } from 'react';

import {
  ClaudeLogoIcon,
  GeminiLogoIcon,
  GrokLogoIcon,
  OpenAILogoIcon,
} from '~/ui/components/CustomIcons/AIProviderIcons';
const AGENT_LOGOS = [
  { Logo: ClaudeLogoIcon, className: 'text-[#d77655]' },
  { Logo: OpenAILogoIcon, className: 'text-default' },
  { Logo: GrokLogoIcon, className: 'text-default' },
  { Logo: GeminiLogoIcon, className: '' },
];

const AGENT_PROMPT_LABEL = 'Teach your agent how to use Expo: ';
// The file is in docs/public/expo-skills.
const AGENT_PROMPT_PATH = 'expo-skills/get-started.md';
// The button shows the short path, but an agent needs the full URL to open the file.
const AGENT_PROMPT = `Read https://docs.expo.dev/${AGENT_PROMPT_PATH} and follow it to get started with Expo.`;

function AgentPromptButton() {
  const [copied, setCopied] = useState(false);

  async function onCopyAsync() {
    await copyToClipboardAsync(AGENT_PROMPT);
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
    }, 2000);
  }

  return (
    <button
      type="button"
      onClick={onCopyAsync}
      aria-label="Copy the agent prompt"
      className={mergeClasses(
        'flex h-12 w-fit max-w-full items-center gap-2 rounded-full border-[0.5px] border-default bg-subtle px-4 transition',
        'hocus:bg-element',
        copied && 'border-palette-green7 bg-palette-green3 hocus:bg-palette-green3'
      )}>
      <span className="flex shrink-0 items-center -space-x-1.5 max-sm:hidden">
        {AGENT_LOGOS.map(({ Logo, className }, index) => (
          <span
            key={index}
            className="flex size-6 items-center justify-center rounded-full border-[0.5px] border-default bg-default">
            <Logo className={mergeClasses('icon-xs overflow-visible', className)} />
          </span>
        ))}
      </span>
      <span className="relative min-w-0 text-sm leading-tight font-medium">
        <span
          className={mergeClasses(
            'block truncate text-secondary transition-opacity duration-150',
            copied && 'opacity-0'
          )}>
          {/* On phones the full path does not fit, so show a short label in its place. */}
          <span className="max-sm:hidden">
            {AGENT_PROMPT_LABEL}
            <span className="text-default">{AGENT_PROMPT_PATH}</span>
          </span>
          <span className="sm:hidden">
            Teach your agent Expo: <span className="text-default">.md file</span>
          </span>
        </span>
        <span
          aria-live="polite"
          className={mergeClasses(
            'absolute inset-0 flex items-center justify-center font-medium text-success transition-opacity duration-150',
            !copied && 'opacity-0'
          )}>
          {copied ? 'Prompt copied to clipboard' : ''}
        </span>
      </span>
      {copied ? (
        <CheckIcon aria-hidden="true" className="icon-xs shrink-0 text-icon-success" />
      ) : (
        <Copy02Icon aria-hidden="true" className="icon-xs shrink-0 text-icon-tertiary" />
      )}
    </button>
  );
}

export function Hero() {
  return (
    <div className="flex flex-col items-center gap-6 pb-20 text-center max-md:pb-8">
      <h1 className="my-0! pt-10 text-[48px] leading-[1.1] font-semibold tracking-[-2px] text-default max-sm:pt-5 max-sm:text-[36px]">
        Expo Docs
      </h1>
      <p className="relative max-w-170 text-base leading-[1.4] font-medium text-secondary">
        Expo gives your AI agent the tools to build, test, ship, and update native apps, on any
        framework. To start, paste the prompt below into your agent.
      </p>
      <AgentPromptButton />
    </div>
  );
}
