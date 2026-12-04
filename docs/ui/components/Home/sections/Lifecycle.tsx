import { mergeClasses } from '@expo/styleguide';
import { RefreshCw04Icon } from '@expo/styleguide-icons/outline/RefreshCw04Icon';

import { A } from '~/ui/components/Text';

type Capability = {
  title: string;
  description?: string;
  href: string;
};

const STAGES: { title: string; capabilities: Capability[] }[] = [
  {
    title: 'Develop',
    capabilities: [
      { title: 'SDK', href: '/versions/latest/' },
      { title: 'Expo CLI', href: '/more/expo-cli/' },
      { title: 'Navigation', href: '/develop/app-navigation/' },
      { title: 'User interface', href: '/develop/user-interface/splash-screen-and-app-icon/' },
      { title: 'Dev build', href: '/develop/development-builds/introduction/' },
      { title: 'Config plugins', href: '/config-plugins/introduction/' },
      { title: 'Expo MCP', href: '/mcp/' },
    ],
  },
  {
    title: 'Build',
    capabilities: [
      { title: 'Build', description: 'iOS and Android', href: '/build/introduction/' },
      { title: 'Workflows', description: 'CI/CD', href: '/eas/workflows/get-started/' },
    ],
  },
  {
    title: 'Test',
    capabilities: [
      {
        title: 'Simulator',
        description: 'Cloud, agent-driven',
        href: '/eas/simulators/introduction/',
      },
      { title: 'Dev builds', href: '/develop/development-builds/introduction/' },
      {
        title: 'Agent session',
        description: 'Cloud, agent-driven',
        href: '/preview/agent-sessions/introduction/',
      },
    ],
  },
  {
    title: 'Deploy',
    capabilities: [
      { title: 'Submit', description: 'App stores', href: '/deploy/submit-to-app-stores/' },
      { title: 'Updates', description: 'Over-the-air', href: '/eas-update/introduction/' },
      { title: 'Hosting', description: 'Web and API routes', href: '/eas/hosting/introduction/' },
    ],
  },
  {
    title: 'Monitor',
    capabilities: [
      { title: 'Observe', description: 'Performance and errors', href: '/eas/observe/' },
    ],
  },
];

export function Lifecycle() {
  return (
    <div className="mt-4 overflow-hidden rounded-lg border-[0.5px] border-default bg-default">
      <div className="flex max-md:flex-col">
        {STAGES.map(({ title, capabilities }) => (
          <div
            key={title}
            className={mergeClasses(
              'flex flex-1 flex-col gap-6 border-r border-secondary p-4 last:border-r-0',
              'max-md:border-r-0 max-md:border-b max-md:last:border-b-0'
            )}>
            <h3 className="my-0! text-base leading-[1.4]! font-semibold text-default">{title}</h3>
            <ul className="m-0! flex list-none flex-col gap-5 p-0">
              {capabilities.map(capability => (
                <li key={capability.title} className="m-0!">
                  <A
                    href={capability.href}
                    isStyled
                    className="group flex flex-col gap-0.5 font-medium hocus:opacity-100">
                    <span className="text-base leading-[1.4] text-default group-hover:underline">
                      {capability.title}
                    </span>
                    {capability.description && (
                      <span className="text-sm leading-[1.4] text-tertiary">
                        {capability.description}
                      </span>
                    )}
                  </A>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2.5 border-t border-dashed border-secondary px-4 py-4.25 text-sm leading-[1.4] max-sm:flex-wrap">
        <RefreshCw04Icon aria-hidden="true" className="icon-sm shrink-0 text-icon-default" />
        <span className="font-semibold whitespace-nowrap text-default">
          observe → agent → develop
        </span>
        <span className="font-medium text-tertiary">
          Results from Observe go back to your agent to restart the development loop
        </span>
      </div>
    </div>
  );
}
