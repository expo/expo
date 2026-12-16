import { HomeCard, SectionButton, SectionHeader } from '~/ui/components/Home/components';

const TUTORIALS = [
  {
    title: 'Get started with Expo',
    description: 'New to Expo? A step-by-step guide on how to build an Expo app.',
    href: '/tutorial/introduction/',
  },
  {
    title: 'Build with AI',
    description: 'Build your first app by directing an AI coding agent.',
    href: '/tutorial/build-with-ai/introduction/',
  },
  {
    title: 'Services',
    description: 'This tutorial covers the Expo Build, Update, and Submit workflows.',
    href: '/tutorial/eas/introduction/',
  },
];

export function Tutorials() {
  return (
    <>
      <SectionHeader
        title="Step-by-Step Tutorials"
        action={<SectionButton href="/tutorial/overview/" label="view all" />}
      />
      <div className="grid grid-cols-3 gap-4 max-md:grid-cols-1">
        {TUTORIALS.map(tutorial => (
          <HomeCard key={tutorial.title} {...tutorial} />
        ))}
      </div>
    </>
  );
}
