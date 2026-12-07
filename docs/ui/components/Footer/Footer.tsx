import { LinkBase, mergeClasses } from '@expo/styleguide';
import { PrivacyChoicesButton } from '@expo/styleguide-cookie-consent';
import { ChevronLeftIcon } from '@expo/styleguide-icons/outline/ChevronLeftIcon';
import { ChevronRightIcon } from '@expo/styleguide-icons/outline/ChevronRightIcon';
import { useRouter } from 'next/compat/router';
import { useIntl } from 'react-intl';

import { NavigationRouteWithSection } from '~/types/common';
import { A } from '~/ui/components/Text';

import { BlogAndChangelogLink, IssuesLink, ShareFeedbackLink } from './Links';
import { PageVote } from './PageVote';
import { SystemStatusLink } from './SystemStatusLink';
import { ThemeSwitch } from './ThemeSwitch';

type Props = {
  title?: string;
  sourceCodeUrl?: string;
  packageName?: string;
  previousPage?: NavigationRouteWithSection;
  nextPage?: NavigationRouteWithSection;
  modificationDate?: string;
  className?: string;
};

const isDev = process.env.NODE_ENV === 'development';

const PAGE_LINK_LABEL_CLASSES =
  'flex items-center gap-1 font-mono text-xs leading-none font-medium tracking-[-0.5px] text-tertiary uppercase';

function PageLink({
  page,
  label,
  direction,
}: {
  page: NavigationRouteWithSection;
  label: string;
  direction: 'previous' | 'next';
}) {
  const isNext = direction === 'next';
  return (
    <LinkBase
      href={page.href}
      className={mergeClasses(
        'flex w-full flex-col gap-1 rounded-lg border-[0.5px] border-default p-6 transition',
        'hocus:bg-subtle',
        isNext && 'items-end text-right'
      )}>
      <span className={PAGE_LINK_LABEL_CLASSES}>
        {!isNext && <ChevronLeftIcon aria-hidden="true" className="icon-sm text-icon-tertiary" />}
        {label}
        {isNext && <ChevronRightIcon aria-hidden="true" className="icon-sm text-icon-tertiary" />}
      </span>
      <span className="text-sm leading-[1.4] font-medium text-default">
        {page.sidebarTitle ?? page.name}
      </span>
    </LinkBase>
  );
}

export const Footer = ({
  title,
  sourceCodeUrl,
  packageName,
  previousPage,
  nextPage,
  modificationDate,
  className,
}: Props) => {
  const router = useRouter();
  const intl = useIntl();
  const isAPIPage = router?.pathname.includes('/sdk/') ?? false;
  const isTutorial = router?.pathname.includes('/tutorial/') ?? false;
  const isExpoPackage = packageName ? packageName.startsWith('expo-') : isAPIPage;
  const shouldShowModifiedDate = !isExpoPackage && !isTutorial && title;
  // The homepage has no title, but it links to the first page of the docs.
  const shouldShowPageLinks = (title || router?.pathname === '/') && (previousPage || nextPage);

  return (
    <footer
      className={mergeClasses(
        'flex flex-col gap-8 px-14 pb-8',
        title ? 'pt-10' : 'pt-6',
        'max-lg:px-4 max-lg:pb-12',
        className
      )}>
      {shouldShowPageLinks && (
        <div className={mergeClasses('flex gap-4', 'max-md:flex-col-reverse')} data-nosnippet>
          {previousPage ? (
            <PageLink
              page={previousPage}
              label={intl.formatMessage({ id: 'footerPrevious' })}
              direction="previous"
            />
          ) : (
            <div className="w-full max-md:hidden" />
          )}
          {nextPage ? (
            <PageLink
              page={nextPage}
              label={intl.formatMessage({ id: 'footerNext' })}
              direction="next"
            />
          ) : (
            <div className="w-full max-md:hidden" />
          )}
        </div>
      )}
      <div>
        {title && <PageVote />}
        <ul className="m-0! flex list-none! flex-col gap-2 p-0">
          <ShareFeedbackLink pathname={router?.pathname} />
          <BlogAndChangelogLink />
          {/* Discord, the newsletter, and page editing are in the sidebar and the page header. */}
          {title && isAPIPage && (
            <IssuesLink title={title} repositoryUrl={isExpoPackage ? undefined : sourceCodeUrl} />
          )}
          {!isDev && shouldShowModifiedDate && modificationDate && (
            <li className="m-0! mt-2! text-xs text-tertiary">
              Last updated on <time dateTime={modificationDate}>{modificationDate}</time>
            </li>
          )}
          {isDev && shouldShowModifiedDate && (
            <li className="m-0! mt-2! text-xs text-tertiary">
              Last updated data is not available in dev mode
            </li>
          )}
        </ul>
      </div>
      <div
        className={mergeClasses(
          'flex items-center justify-between gap-4 border-t-[0.5px] border-default pt-6',
          'max-md:flex-col max-md:items-start'
        )}>
        <div className="flex flex-wrap items-center gap-4 text-xs leading-[1.6] font-medium text-secondary">
          <span>
            ©{new Date().getFullYear()}{' '}
            <A
              href="https://expo.dev"
              isStyled
              className="text-secondary hocus:text-default hocus:opacity-100">
              Expo
            </A>
          </span>
          <SystemStatusLink />
          {/* The shared button has fixed styles. Match the size of the other footer text. */}
          <span className="flex *:gap-2 *:text-xs *:leading-[1.6] **:font-medium">
            <PrivacyChoicesButton fallbackHref="https://expo.dev/privacy/cookies" />
          </span>
        </div>
        <ThemeSwitch />
      </div>
    </footer>
  );
};
