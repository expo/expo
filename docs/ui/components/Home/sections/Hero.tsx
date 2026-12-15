import { copyToClipboardAsync, mergeClasses } from '@expo/styleguide';
import { ExpoIcon } from '@expo/styleguide-icons/custom/ExpoIcon';
import { CheckIcon } from '@expo/styleguide-icons/outline/CheckIcon';
import { Copy02Icon } from '@expo/styleguide-icons/outline/Copy02Icon';
import { useState } from 'react';

import {
  ClaudeLogoIcon,
  GeminiLogoIcon,
  GrokLogoIcon,
  OpenAILogoIcon,
} from '~/ui/components/CustomIcons/AIProviderIcons';
import {
  HERO_PATTERN_HEIGHT,
  HERO_PATTERN_ICONS,
  HERO_PATTERN_WIDTH,
} from '~/ui/components/Home/resources';

const AGENT_LOGOS = [
  { Logo: ClaudeLogoIcon, className: 'text-[#d77655]' },
  { Logo: OpenAILogoIcon, className: 'text-default' },
  { Logo: GrokLogoIcon, className: 'text-default' },
  { Logo: GeminiLogoIcon, className: '' },
];

const AGENT_PROMPT_LABEL = 'Teach your agent how to use Expo: ';
const AGENT_PROMPT_PATH = 'expo-skills/get-started.md';

const PATTERN_CENTER_X = HERO_PATTERN_WIDTH / 2;
const PATTERN_CENTER_Y = HERO_PATTERN_HEIGHT / 2;
const PATTERN_MAX_DISTANCE = Math.hypot(PATTERN_CENTER_X, PATTERN_CENTER_Y);
const REVEAL_STAGGER_MS = 700;

function HeroPattern() {
  return (
    <div
      aria-hidden="true"
      className="relative w-full overflow-hidden"
      style={{ aspectRatio: `${HERO_PATTERN_WIDTH} / ${HERO_PATTERN_HEIGHT}` }}>
      <svg
        viewBox={`0 0 ${HERO_PATTERN_WIDTH} ${HERO_PATTERN_HEIGHT}`}
        fill="none"
        stroke="currentColor"
        className="absolute inset-0 size-full overflow-visible text-default opacity-30 dark:opacity-20">
        {HERO_PATTERN_ICONS.map(({ x, y, size, opacity, blur, viewBox, paths }, index) => {
          // Icons nearer to the center of the pattern appear first.
          const distance = Math.hypot(
            x + size / 2 - PATTERN_CENTER_X,
            y + size / 2 - PATTERN_CENTER_Y
          );
          const delay = Math.round((distance / PATTERN_MAX_DISTANCE) * REVEAL_STAGGER_MS);
          return (
            <g
              key={index}
              data-hero-icon={index}
              className="[transform-box:fill-box] origin-center motion-safe:animate-[hero-icon-reveal_600ms_cubic-bezier(0.2,0.8,0.2,1)_both]"
              style={{ animationDelay: `${delay}ms` }}>
              <svg
                x={x}
                y={y}
                width={size}
                height={size}
                viewBox={viewBox}
                opacity={opacity}
                overflow="visible"
                style={blur ? { filter: `blur(${blur}px)` } : undefined}>
                {paths}
              </svg>
            </g>
          );
        })}
      </svg>
      <div className="absolute inset-x-0 top-0 h-[28.6%] bg-linear-to-t from-default/0 to-default" />
      <div className="absolute inset-x-0 bottom-0 h-[28.6%] bg-linear-to-b from-default/0 to-default to-80%" />
      <div className="absolute inset-y-0 left-0 w-[6.5%] bg-linear-to-l from-default/0 to-default" />
      <div className="absolute inset-y-0 right-0 w-[6%] bg-linear-to-r from-default/0 to-default" />
    </div>
  );
}

function AgentPromptButton() {
  const [copied, setCopied] = useState(false);

  async function onCopyAsync() {
    await copyToClipboardAsync(AGENT_PROMPT_LABEL + AGENT_PROMPT_PATH);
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
      <div className="relative -mx-14 -mt-10 self-stretch max-lg:-mx-4 max-lg:-mt-5">
        <HeroPattern />
        <div className="absolute inset-0 flex items-center justify-center">
          <h1 className="my-0! grid place-items-center">
            <span className="home-hero-title col-start-1 row-start-1 text-[48px] leading-[1.1] font-semibold tracking-[-2px] text-default max-sm:text-[36px]">
              Expo Docs
            </span>
            <ExpoIcon
              aria-hidden
              className="home-hero-logo col-start-1 row-start-1 size-16! text-default max-sm:size-7!"
            />
          </h1>
        </div>
      </div>
      <p className="relative max-w-170 text-base leading-[1.4] font-medium text-secondary">
        Expo gives your AI agent the tools to build, test, ship, and update native apps, on any
        framework. To start, paste the prompt below into your agent.
      </p>
      <AgentPromptButton />
    </div>
  );
}
