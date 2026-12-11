import { type ComponentType, type SVGProps } from 'react';

import { HomeCard, SectionHeader } from '~/ui/components/Home/components';
import {
  AgenticWorkflowsIllustration,
  GetStartedIllustration,
  MobileDevIllustration,
} from '~/ui/components/Home/resources';

const CARDS: {
  title: string;
  description: string;
  href: string;
  Illustration: ComponentType<SVGProps<SVGSVGElement>>;
}[] = [
  {
    title: 'Get started',
    description:
      'New to Expo? A step-by-step guide on how to build an Expo app for you, your agent or a friend with an app idea.',
    href: '/get-started/create-a-project/',
    Illustration: GetStartedIllustration,
  },
  {
    title: 'Mobile dev',
    description:
      'Unlock the power of Expo at any scale. From solo devs to startups, to enterprise, infra is the bread.',
    href: '/versions/latest/',
    Illustration: MobileDevIllustration,
  },
  {
    title: 'Agentic workflows',
    description:
      'Interact with Expo at machine speed. Student or corporation, agentic mobile infrastructure for everyone.',
    href: '/agents/',
    Illustration: AgenticWorkflowsIllustration,
  },
];

export function BuildWithAI() {
  return (
    <>
      <SectionHeader title="Discover the Expo ecosystem" className="pt-0" />
      <div className="grid grid-cols-3 gap-4 max-md:grid-cols-1">
        {CARDS.map(({ title, description, href, Illustration }) => (
          <HomeCard
            key={title}
            href={href}
            title={title}
            description={description}
            className="h-92 flex-col-reverse justify-between gap-6">
            <Illustration
              aria-hidden="true"
              className="h-50 max-w-full shrink-0 self-center text-palette-gray6"
            />
          </HomeCard>
        ))}
      </div>
    </>
  );
}
