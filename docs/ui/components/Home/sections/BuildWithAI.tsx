import { ArrowNarrowRightIcon } from '@expo/styleguide-icons/outline/ArrowNarrowRightIcon';
import { Asterisk02Icon } from '@expo/styleguide-icons/outline/Asterisk02Icon';
import { type ComponentType, type SVGProps } from 'react';

import { HomeCard, SectionButton, SectionHeader } from '~/ui/components/Home/components';
import {
  AgenticWorkflowsIllustration,
  EnterpriseIllustration,
  MobileDevIllustration,
  StudentsIllustration,
} from '~/ui/components/Home/resources';

const CARDS: {
  title: string;
  description: string;
  href: string;
  Illustration: ComponentType<SVGProps<SVGSVGElement>>;
}[] = [
  {
    title: 'Mobile Development',
    description: 'Build with the latest tools',
    href: '/versions/latest/',
    Illustration: MobileDevIllustration,
  },
  {
    title: 'Agentic Workflows',
    description: 'Expo at machine speed',
    href: '/agents/',
    Illustration: AgenticWorkflowsIllustration,
  },
  {
    title: 'Students',
    description: 'Learn mobile development',
    href: '/tutorial/introduction/',
    Illustration: StudentsIllustration,
  },
  {
    title: 'Enterprise',
    description: 'Cloud services at scale',
    href: '/eas/',
    Illustration: EnterpriseIllustration,
  },
];

export function BuildWithAI() {
  return (
    <>
      <SectionHeader
        title="Quick Links"
        className="pt-0 max-md:pt-0"
        action={
          <SectionButton
            href="/agents/"
            label="Agent mode"
            leftSlot={<Asterisk02Icon aria-hidden="true" className="icon-2xs" />}
            rightSlot={<ArrowNarrowRightIcon aria-hidden="true" className="icon-2xs" />}
          />
        }
      />
      <div className="grid grid-cols-4 gap-4 max-lg:grid-cols-2">
        {CARDS.map(({ title, description, href, Illustration }) => (
          <HomeCard
            key={title}
            href={href}
            title={title}
            description={description}
            // On small screens, the titles start at the same height when a description wraps.
            className="h-[273px] flex-col-reverse justify-between gap-4 p-4 max-lg:justify-end max-sm:h-auto">
            <Illustration
              aria-hidden="true"
              className="h-[150px] max-w-full shrink-0 self-center overflow-visible text-palette-gray6"
            />
          </HomeCard>
        ))}
      </div>
    </>
  );
}
