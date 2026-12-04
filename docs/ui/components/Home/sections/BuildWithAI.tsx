import { mergeClasses } from '@expo/styleguide';
import { ArrowNarrowRightIcon } from '@expo/styleguide-icons/outline/ArrowNarrowRightIcon';
import { Asterisk02Icon } from '@expo/styleguide-icons/outline/Asterisk02Icon';
import { type ComponentType, type SVGProps } from 'react';

import { HomeCard, SectionButton, SectionHeader } from '~/ui/components/Home/components';
import {
  AgenticWorkflowsIllustration,
  EnterpriseIllustration,
  GetStartedIllustration,
  MobileDevIllustration,
  StudentsIllustration,
} from '~/ui/components/Home/resources';

const CARDS: {
  title: string;
  description: string;
  href: string;
  Illustration: ComponentType<SVGProps<SVGSVGElement>>;
  illustrationClassName: string;
  className?: string;
}[] = [
  {
    title: 'Get started',
    description:
      'New to Expo? A step-by-step guide on how to build an Expo app for you, your agent or a friend with an app idea.',
    href: '/get-started/create-a-project/',
    Illustration: GetStartedIllustration,
    illustrationClassName: 'w-full max-w-146.5',
    className: 'col-span-2 gap-12 max-md:col-span-1 [&>div:first-of-type]:max-w-[392px]',
  },
  {
    title: 'Mobile dev',
    description: 'Get the latest and greatest',
    href: '/versions/latest/',
    Illustration: MobileDevIllustration,
    illustrationClassName: 'h-50 w-auto',
  },
  {
    title: 'Enterprise',
    description: 'Cloud service provider at scale',
    href: '/eas/',
    Illustration: EnterpriseIllustration,
    illustrationClassName: 'h-50 w-auto',
  },
  {
    title: 'Students',
    description: 'Learning to build mobile apps',
    href: '/tutorial/introduction/',
    Illustration: StudentsIllustration,
    illustrationClassName: 'h-50 w-auto',
  },
  {
    title: 'Agentic workflows',
    description: 'Interact with Expo at machine speed',
    href: '/agents/',
    Illustration: AgenticWorkflowsIllustration,
    illustrationClassName: 'h-50 w-auto',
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
        {CARDS.map(
          ({ title, description, href, Illustration, illustrationClassName, className }) => (
            <HomeCard
              key={title}
              href={href}
              title={title}
              description={description}
              className={mergeClasses('h-80 gap-6', className)}>
              <Illustration
                aria-hidden="true"
                className={mergeClasses(
                  'max-w-full shrink-0 self-center text-palette-gray6',
                  illustrationClassName
                )}
              />
            </HomeCard>
          )
        )}
      </div>
    </>
  );
}
