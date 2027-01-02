import { Link, mergeClasses } from '@expo/styleguide';
import { PrivacyChoicesButton } from '@expo/styleguide-cookie-consent';
import { ArrowLeftIcon } from '@expo/styleguide-icons/outline/ArrowLeftIcon';
import { ArrowRightIcon } from '@expo/styleguide-icons/outline/ArrowRightIcon';
import { useRouter } from 'next/compat/router';
import { useIntl } from 'react-intl';

import { usePageMetadata } from '~/providers/page-metadata';
import { NavigationRouteWithSection } from '~/types/common';
import { NewsletterSignUp } from '~/ui/components/Footer/NewsletterSignUp';
import { P, FOOTNOTE, UL, LI } from '~/ui/components/Text';

import { ForumsLink, EditPageLink, IssuesLink, LlmsTxtLink, ShareFeedbackLink } from './Links';
import { PageVote } from './PageVote';

type Props = {
  title?: string;
  sourceCodeUrl?: string;
  packageName?: string;
  previousPage?: NavigationRouteWithSection;
  nextPage?: NavigationRouteWithSection;
  modificationDate?: string;
};

const isDev = process.env.NODE_ENV === 'development';

export const Footer = ({
  title,
  sourceCodeUrl,
  packageName,
  previousPage,
  nextPage,
  modificationDate,
}: Props) => {
  const router = useRouter();
  const intl = useIntl();
  const { filePath } = usePageMetadata();
  const isAPIPage = router?.pathname.includes('/sdk/') ?? false;
  const isTutorial = router?.pathname.includes('/tutorial/') ?? false;
  const isExpoPackage = packageName ? packageName.startsWith('expo-') : isAPIPage;
  const shouldShowModifiedDate = !isExpoPackage && !isTutorial && title;

  return (
    <footer
      className={mergeClasses(
        'flex flex-col gap-10 px-14 pb-10',
        title ? 'pt-10' : 'pt-6',
        'max-lg:px-4 max-lg:pb-12'
      )}>
      {title && (previousPage || nextPage) && (
        <div
          className={mergeClasses(
            'flex gap-4',
            'max-xl:flex-col-reverse',
            'max-lg:flex-row',
            'max-md:flex-col-reverse'
          )}
          data-nosnippet>
          {previousPage ? (
            <Link
              unstyled
              href={previousPage.href}
              className={mergeClasses(
                'flex w-full items-center gap-3 rounded-3xl border border-solid border-default px-4 py-3 transition',
                'hocus:bg-subtle hocus:shadow-xs'
              )}>
              <ArrowLeftIcon aria-hidden="true" className="shrink-0 text-icon-secondary" />
              <div>
                <FOOTNOTE theme="secondary">
                  {intl.formatMessage({ id: 'footerPrevious' })}
                  {previousPage.section ? ` (${previousPage.section})` : ''}
                </FOOTNOTE>
                <P weight="medium">{previousPage.sidebarTitle ?? previousPage.name}</P>
              </div>
            </Link>
          ) : (
            <div className="w-full" />
          )}
          {nextPage ? (
            <Link
              unstyled
              href={nextPage.href}
              className={mergeClasses(
                'flex w-full items-center justify-between gap-3 rounded-3xl border border-solid border-default px-4 py-3 transition',
                'hocus:bg-subtle hocus:shadow-xs'
              )}>
              <div>
                <FOOTNOTE theme="secondary">
                  {intl.formatMessage({ id: 'footerNext' })}
                  {nextPage?.section ? ` (${nextPage.section})` : ''}
                </FOOTNOTE>
                <P weight="medium">{nextPage.sidebarTitle ?? nextPage.name}</P>
              </div>
              <ArrowRightIcon aria-hidden="true" className="shrink-0 text-icon-secondary" />
            </Link>
          ) : (
            <div className="w-full" />
          )}
        </div>
      )}
      <div className={mergeClasses('flex flex-row justify-between gap-4', 'max-md:flex-col')}>
        <div>
          <PageVote />
          <UL className="mt-0! ml-0! flex-1 list-none!">
            <ShareFeedbackLink pathname={router?.pathname} />
            {title && <ForumsLink isAPIPage={isAPIPage} title={title} />}
            {title && isAPIPage && (
              <IssuesLink title={title} repositoryUrl={isExpoPackage ? undefined : sourceCodeUrl} />
            )}
            {title && filePath && <EditPageLink filePath={filePath} />}
            <LlmsTxtLink />
            {!isDev && shouldShowModifiedDate && modificationDate && (
              <LI className="mt-4! text-xs! text-tertiary!">
                Last updated on <time dateTime={modificationDate}>{modificationDate}</time>
              </LI>
            )}
            {isDev && shouldShowModifiedDate && (
              <LI className="mt-4! text-xs! text-tertiary!">
                Last updated data is not available in dev mode
              </LI>
            )}
          </UL>
        </div>
        <NewsletterSignUp />
      </div>
      <PrivacyChoicesButton fallbackHref="https://expo.dev/privacy/cookies" />
    </footer>
  );
};
