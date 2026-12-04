import { mergeClasses } from '@expo/styleguide';
import { ArrowNarrowRightIcon } from '@expo/styleguide-icons/outline/ArrowNarrowRightIcon';
import { Asterisk02Icon } from '@expo/styleguide-icons/outline/Asterisk02Icon';

import { HomeCard, SectionButton, SectionHeader } from '~/ui/components/Home/components';

type Illustration = {
  src: string;
  width: number;
  height: number;
};

const CARDS: {
  title: string;
  description: string;
  href: string;
  illustration: Illustration;
  className?: string;
}[] = [
  {
    title: 'Get started',
    description:
      'New to Expo? A step-by-step guide on how to build an Expo app for you, your agent or a friend with an app idea.',
    href: '/get-started/create-a-project/',
    illustration: { src: 'get-started.png', width: 586, height: 186 },
    className: 'col-span-2 gap-12 max-md:col-span-1 [&>div:first-of-type]:max-w-[392px]',
  },
  {
    title: 'Mobile dev',
    description: 'Get the latest and greatest',
    href: '/versions/latest/',
    illustration: { src: 'mobile-dev.svg', width: 199, height: 200 },
  },
  {
    title: 'Enterprise',
    description: 'Cloud service provider at scale',
    href: '/eas/',
    illustration: { src: 'enterprise.svg', width: 260, height: 200 },
  },
  {
    title: 'Students',
    description: 'Learning to build mobile apps',
    href: '/tutorial/introduction/',
    illustration: { src: 'students.svg', width: 260, height: 200 },
  },
  {
    title: 'Agentic workflows',
    description: 'Interact with Expo at machine speed',
    href: '/agents/',
    illustration: { src: 'agentic-workflows.svg', width: 260, height: 200 },
  },
];

export function BuildWithAI() {
  return (
    <>
      <SectionHeader
        title="Build apps with AI"
        className="pt-0"
        action={
          <SectionButton
            href="/agents/"
            label="Agent mode"
            leftSlot={<Asterisk02Icon aria-hidden="true" className="icon-2xs" />}
            rightSlot={<ArrowNarrowRightIcon aria-hidden="true" className="icon-2xs" />}
          />
        }
      />
      <div className="grid grid-cols-3 gap-4 max-md:grid-cols-1">
        {CARDS.map(({ title, description, href, illustration, className }) => (
          <HomeCard
            key={title}
            href={href}
            title={title}
            description={description}
            className={mergeClasses('h-80 gap-6', className)}>
            <img
              src={`/static/images/home/illustrations/${illustration.src}`}
              alt=""
              aria-hidden="true"
              width={illustration.width}
              height={illustration.height}
              loading="lazy"
              className="max-w-full self-center object-contain dark:mix-blend-screen dark:invert"
            />
          </HomeCard>
        ))}
      </div>
    </>
  );
}
