import { EasBuildIcon } from '@expo/styleguide-icons/custom/EasBuildIcon';
import { EasSubmitIcon } from '@expo/styleguide-icons/custom/EasSubmitIcon';
import { ActivityIcon } from '@expo/styleguide-icons/outline/ActivityIcon';
import { Cloud01Icon } from '@expo/styleguide-icons/outline/Cloud01Icon';
import { Dataflow01Icon } from '@expo/styleguide-icons/outline/Dataflow01Icon';
import { LayersTwo01Icon } from '@expo/styleguide-icons/outline/LayersTwo01Icon';
import { Phone01Icon } from '@expo/styleguide-icons/outline/Phone01Icon';
import { TerminalSquareIcon } from '@expo/styleguide-icons/outline/TerminalSquareIcon';
import { type ComponentType, type SVGProps } from 'react';

import { HomeCard, SectionHeader } from '~/ui/components/Home/components';
import { ExactIcon, SdkIcon } from '~/ui/components/Home/resources';

const PRODUCTS: {
  title: string;
  description: string;
  href: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  openInNewTab?: boolean;
  badge?: string;
}[] = [
  {
    title: 'Expo Framework',
    description: 'The React Native framework for building universal Android, iOS, and web apps.',
    href: '/versions/latest/',
    Icon: SdkIcon,
  },
  {
    title: 'Exact',
    description:
      'Write an app once and run it natively on the web, macOS, iOS, and Linux, with your coding agent.',
    href: 'https://exact.expo.dev',
    Icon: ExactIcon,
    openInNewTab: true,
    badge: 'New',
  },
  {
    title: 'Connectors',
    description: 'Connect your AI agent to your Expo projects in Claude, Cursor, Grok, and more.',
    href: '/mcp/',
    Icon: TerminalSquareIcon,
  },
  {
    title: 'Simulator',
    description: "Put a screen in your agent's hands. Spin up secure cloud simulators on demand.",
    href: '/eas/simulators/introduction/',
    Icon: Phone01Icon,
  },
  {
    title: 'Build',
    description:
      'Create signed iOS and Android builds for Expo and React Native apps without managing build infrastructure.',
    href: '/build/introduction/',
    Icon: EasBuildIcon,
  },
  {
    title: 'Submit',
    description: 'Ship to the app stores without the busywork',
    href: '/deploy/submit-to-app-stores/',
    Icon: EasSubmitIcon,
  },
  {
    title: 'Hosting',
    description: 'Deploy your app to the web and host API routes in one command.',
    href: '/eas/hosting/introduction/',
    Icon: Cloud01Icon,
  },
  {
    title: 'Updates',
    description:
      'Instantly deliver live updates, bug fixes, content changes, beta features, and more',
    href: '/eas-update/introduction/',
    Icon: LayersTwo01Icon,
  },
  {
    title: 'Observe',
    description: 'Monitoring that knows your build pipeline to measure how your app feels.',
    href: '/eas/observe/',
    Icon: ActivityIcon,
  },
  {
    title: 'Workflows',
    description: 'Mobile CI/CD built for React Native',
    href: '/eas/workflows/get-started/',
    Icon: Dataflow01Icon,
  },
];

export function Ecosystem() {
  return (
    <>
      <SectionHeader
        title="Ecosystem"
        description="Build with the Expo Framework, Exact, or your own React Native setup."
      />
      <div className="grid auto-rows-fr grid-cols-3 gap-x-4 gap-y-6 max-lg:grid-cols-2 max-sm:grid-cols-1">
        {PRODUCTS.map(({ title, description, href, Icon, openInNewTab, badge }) => (
          <HomeCard
            key={title}
            href={href}
            openInNewTab={openInNewTab}
            badge={badge}
            title={title}
            description={description}
            icon={<Icon aria-hidden className="icon-lg text-icon-default" />}
          />
        ))}
      </div>
    </>
  );
}
