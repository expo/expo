import { LinkBase, mergeClasses } from '@expo/styleguide';
import { PrivacyChoicesButton } from '@expo/styleguide-cookie-consent';
import { ArrowUpRightIcon } from '@expo/styleguide-icons/outline/ArrowUpRightIcon';
import { ChevronLeftIcon } from '@expo/styleguide-icons/outline/ChevronLeftIcon';
import { ChevronRightIcon } from '@expo/styleguide-icons/outline/ChevronRightIcon';
import { useRouter } from 'next/compat/router';
import { useIntl } from 'react-intl';

import { NavigationRouteWithSection } from '~/types/common';
import { A } from '~/ui/components/Text';

import {
  BlogAndChangelogLink,
  EditPageLink,
  ForumsLink,
  IssuesLink,
  LlmsTxtLink,
  NewsletterLink,
  ShareFeedbackLink,
} from './Links';
import { PageVote } from './PageVote';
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
        {page.section ? ` (${page.section})` : ''}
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

  return (
    <footer
      className={mergeClasses(
        'flex flex-col gap-8 px-14 pb-8',
        title ? 'pt-10' : 'pt-6',
        'max-lg:px-4 max-lg:pb-12',
        className
      )}>
      {title && (previousPage || nextPage) && (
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
          <NewsletterLink />
          {title && <ForumsLink isAPIPage={isAPIPage} title={title} />}
          {title && isAPIPage && (
            <IssuesLink title={title} repositoryUrl={isExpoPackage ? undefined : sourceCodeUrl} />
          )}
          {title && router?.pathname && <EditPageLink pathname={router.pathname} />}
          <LlmsTxtLink />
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
          <span>©{new Date().getFullYear()} Expo</span>
          <A
            href="https://status.expo.dev"
            openInNewTab
            isStyled
            className="flex items-center gap-1 rounded-3xl px-2 py-1 text-xs text-default hocus:bg-element hocus:opacity-100">
            System status
            <ArrowUpRightIcon aria-hidden="true" className="icon-sm text-icon-tertiary" />
          </A>
          <PrivacyChoicesButton fallbackHref="https://expo.dev/privacy/cookies" />
        </div>
        <ThemeSwitch />
      </div>
    </footer>
  );
};
