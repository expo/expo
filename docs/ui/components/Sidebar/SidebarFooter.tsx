import { SnackLogo } from '@expo/styleguide';
import { ChangelogIcon } from '@expo/styleguide-icons/custom/ChangelogIcon';
import { DiscordIcon } from '@expo/styleguide-icons/custom/DiscordIcon';
import { GithubIcon } from '@expo/styleguide-icons/custom/GithubIcon';
import { Mail01Icon } from '@expo/styleguide-icons/outline/Mail01Icon';
import { useRouter } from 'next/compat/router';

import { getPageSection } from '~/common/routes';
import { ExactLogoIcon } from '~/ui/components/CustomIcons/ExactLogoIcon';

import { SidebarSingleEntry } from './SidebarSingleEntry';
import { ArchiveIcon } from './icons/Archive';

type SideBarFooterProps = {
  isMobileMenuVisible?: boolean;
};

export const SidebarFooter = ({ isMobileMenuVisible }: SideBarFooterProps) => {
  const router = useRouter();
  const isArchive = router?.pathname ? getPageSection(router.pathname) === 'archive' : false;
  return (
    <div className="flex flex-col gap-0.5 pb-4 max-lg:border-t max-lg:border-t-default max-lg:bg-default max-lg:p-4">
      <SidebarSingleEntry
        secondary
        href="/archive"
        title="Archive"
        Icon={ArchiveIcon}
        isActive={isArchive}
      />
      <SidebarSingleEntry
        secondary
        href="https://github.com/expo/expo"
        title="GitHub"
        Icon={GithubIcon}
        isExternal
      />
      <SidebarSingleEntry
        secondary
        href="https://snack.expo.dev"
        title="Expo Snack"
        Icon={SnackLogo}
        isExternal
      />
      <SidebarSingleEntry
        secondary
        href="https://exact.expo.dev/"
        title="Exact Docs"
        Icon={ExactLogoIcon}
        isExternal
        shouldLeakReferrer
      />
      <SidebarSingleEntry
        secondary
        href="https://chat.expo.dev"
        title="Discord and forums"
        Icon={DiscordIcon}
        isExternal
        shouldLeakReferrer
      />
      <SidebarSingleEntry
        secondary
        href="https://expo.dev/mailing-list/signup"
        title="Newsletter"
        Icon={Mail01Icon}
        isExternal
      />
      {isMobileMenuVisible && (
        <SidebarSingleEntry
          secondary
          href="https://expo.dev/changelog"
          title="Changelog"
          Icon={ChangelogIcon}
          isExternal
        />
      )}
    </div>
  );
};
