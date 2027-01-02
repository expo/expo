import { BlueskyIcon } from '@expo/styleguide-icons/custom/BlueskyIcon';
import { DiscordIcon } from '@expo/styleguide-icons/custom/DiscordIcon';
import { GithubIcon } from '@expo/styleguide-icons/custom/GithubIcon';
import { LinkedinIcon } from '@expo/styleguide-icons/custom/LinkedinIcon';
import { RedditIcon } from '@expo/styleguide-icons/custom/RedditIcon';
import { XLogoIcon } from '@expo/styleguide-icons/custom/XLogoIcon';
import { PaperclipIcon } from '@expo/styleguide-icons/outline/PaperclipIcon';
import { YoutubeIcon } from '@expo/styleguide-icons/outline/YoutubeIcon';
import { type ComponentType, type SVGProps } from 'react';

import { A } from '~/ui/components/Text';

const LINKS: {
  label: string;
  href: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  shouldLeakReferrer?: boolean;
}[] = [
  { label: 'Discord', href: 'https://chat.expo.dev', Icon: DiscordIcon, shouldLeakReferrer: true },
  {
    label: 'YouTube',
    href: 'https://www.youtube.com/channel/UCx_YiR733cfqVPRsQ1n8Fag',
    Icon: YoutubeIcon,
  },
  { label: 'LinkedIn', href: 'https://www.linkedin.com/company/expo-dev/', Icon: LinkedinIcon },
  { label: 'X', href: 'https://x.com/expo', Icon: XLogoIcon },
  { label: 'Reddit', href: 'https://www.reddit.com/r/expo', Icon: RedditIcon },
  { label: 'Bluesky', href: 'https://bsky.app/profile/expo.dev', Icon: BlueskyIcon },
  { label: 'GitHub', href: 'https://github.com/expo/expo', Icon: GithubIcon },
  { label: 'Feature requests on Canny', href: 'https://expo.canny.io/', Icon: PaperclipIcon },
];

export function Community() {
  return (
    <div className="flex flex-col items-center gap-4 py-24 max-md:py-10">
      <p className="text-base leading-[1.4] font-medium text-secondary">Join the community</p>
      <ul className="m-0! flex list-none flex-wrap justify-center gap-3 p-2">
        {LINKS.map(({ label, href, Icon, shouldLeakReferrer }) => (
          <li key={label} className="m-0!">
            <A
              href={href}
              aria-label={label}
              title={label}
              shouldLeakReferrer={shouldLeakReferrer}
              isStyled
              className="flex rounded-3xl p-2 transition hocus:bg-element hocus:opacity-100">
              <Icon aria-hidden className="icon-lg text-icon-secondary" />
            </A>
          </li>
        ))}
      </ul>
    </div>
  );
}
