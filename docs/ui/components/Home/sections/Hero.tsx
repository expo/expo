import { copyToClipboardAsync, mergeClasses } from '@expo/styleguide';
import { CheckIcon } from '@expo/styleguide-icons/outline/CheckIcon';
import { Copy02Icon } from '@expo/styleguide-icons/outline/Copy02Icon';
import { useState } from 'react';

const PATTERN_WIDTH = 1322;
const PATTERN_HEIGHT = 280;

// x, y and size are in px of the 1322 x 280 pattern frame in the design.
const PATTERN_ICONS = [
  { x: 500.45, y: -13, size: 97.81 },
  { x: 612.21, y: 79, size: 97.81 },
  { x: 1061.72, y: 82.95, size: 86.94 },
  { x: 173.45, y: 86.41, size: 86.94 },
  { x: 60.45, y: 189, size: 86.94 },
  { x: 60.45, y: -7, size: 86.94 },
  { x: 950.45, y: 183, size: 97.81 },
  { x: 950.45, y: -13, size: 97.81 },
  { x: 1175.45, y: -7, size: 86.94 },
  { x: 275.45, y: -13, size: 97.81 },
  { x: 275.45, y: 183, size: 97.81 },
  { x: 725.45, y: 183, size: 97.81 },
  { x: 1175.45, y: 189, size: 86.94 },
  { x: 837.02, y: 81.2, size: 97.7 },
  { x: 387.45, y: 79, size: 97.81 },
  { x: 725.45, y: -13, size: 97.81 },
  { x: 501.45, y: 183, size: 97.81 },
];

const AGENT_AVATARS = ['agent-1', 'agent-2', 'agent-3', 'agent-4'];

const AGENT_PROMPT_LABEL = 'Teach your agent how to use Expo: ';
const AGENT_PROMPT_PATH = 'expo-skills/get-started.md';

function HeroPattern() {
  return (
    <div
      aria-hidden="true"
      className="relative w-full overflow-hidden"
      style={{ aspectRatio: `${PATTERN_WIDTH} / ${PATTERN_HEIGHT}` }}>
      <div className="absolute inset-0 opacity-30 dark:opacity-20">
        {PATTERN_ICONS.map(({ x, y, size }, index) => (
          <img
            key={index}
            src={`/static/images/home/pattern/icon-${String(index).padStart(2, '0')}.svg`}
            alt=""
            className="absolute dark:invert"
            style={{
              left: `${(x / PATTERN_WIDTH) * 100}%`,
              top: `${(y / PATTERN_HEIGHT) * 100}%`,
              width: `${(size / PATTERN_WIDTH) * 100}%`,
            }}
          />
        ))}
      </div>
      <div className="absolute inset-x-0 top-0 h-[28.6%] bg-linear-to-t from-transparent to-default" />
      <div className="absolute inset-x-0 bottom-0 h-[28.6%] bg-linear-to-b from-transparent to-default to-80%" />
      <div className="absolute inset-y-0 left-0 w-[6.5%] bg-linear-to-l from-transparent to-default" />
      <div className="absolute inset-y-0 right-0 w-[6%] bg-linear-to-r from-transparent to-default" />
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
    }, 1500);
  }

  return (
    <button
      type="button"
      onClick={onCopyAsync}
      aria-label="Copy the agent prompt"
      className={mergeClasses(
        'flex h-12 w-fit max-w-full items-center gap-2 rounded-full border-[0.5px] border-default bg-subtle px-4 transition',
        'hocus:bg-element'
      )}>
      <span className="flex shrink-0 max-sm:hidden">
        {AGENT_AVATARS.map((name, index) => (
          <img
            key={name}
            src={`/static/images/home/agents/${name}.png`}
            alt=""
            width={20}
            height={20}
            className={mergeClasses('size-5 rounded-full', index > 0 && '-ml-1')}
          />
        ))}
      </span>
      <span className="min-w-0 truncate font-mono text-xs leading-tight text-secondary">
        {AGENT_PROMPT_LABEL}
        <span className="text-default">{AGENT_PROMPT_PATH}</span>
      </span>
      {copied ? (
        <CheckIcon aria-hidden="true" className="icon-xs shrink-0 text-success" />
      ) : (
        <Copy02Icon aria-hidden="true" className="icon-xs shrink-0 text-icon-tertiary" />
      )}
    </button>
  );
}

export function Hero() {
  return (
    <>
      <div className="-mx-14 -mt-10 max-lg:-mx-4 max-lg:-mt-5">
        <HeroPattern />
      </div>
      <div className="flex flex-col items-center gap-6 pb-20 text-center">
        <h1 className="my-0! text-[48px] leading-[1.1]! font-semibold tracking-[-2px] text-default max-sm:text-[36px]">
          Expo Docs
        </h1>
        <p className="max-w-140.5 text-base leading-[1.4] font-medium text-secondary">
          Expo provide agentic mobile infrastructure for application software. Build with our CLI
          and dev tools. Close the loop on agent-written code.
        </p>
        <AgentPromptButton />
      </div>
    </>
  );
}
