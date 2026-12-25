import { DiscordIcon } from '@expo/styleguide-icons/custom/DiscordIcon';
import { GithubIcon } from '@expo/styleguide-icons/custom/GithubIcon';
import { Edit05Icon } from '@expo/styleguide-icons/outline/Edit05Icon';
import { File02Icon } from '@expo/styleguide-icons/outline/File02Icon';
import { MessageTextSquare02Icon } from '@expo/styleguide-icons/outline/MessageTextSquare02Icon';
import * as Dialog from '@radix-ui/react-dialog';
import type { ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';

import { A, CALLOUT, LI } from '../Text';
import { FeedbackDialog } from './FeedbackDialog';
import { githubUrl } from './utils';

const LINK_CLASSES = 'inline-flex items-center mb-1 focus-visible:outline-offset-4';
const ICON_CLASSES = 'flex items-center mr-2.5 text-icon-secondary shrink-0';
const EXPO_REPOSITORY_URL = 'https://github.com/expo/expo';
const GITHUB_REPOSITORY_URL = /^https:\/\/github\.com\/[^/?#]+\/[^/?#]+/i;
const EXTRA_ISSUE_LABELS = new Map<string, string[]>([['expo-ai', ['📦 expo-ai (preview)']]]);

type IssuesLinkProps = {
  title: string;
  packageName?: string;
  sourceCodeUrl?: string;
};

function getRepositoryUrl(sourceCodeUrl?: string) {
  if (!sourceCodeUrl) {
    return undefined;
  }

  const githubRepoUrl = sourceCodeUrl.match(GITHUB_REPOSITORY_URL)?.[0];
  if (githubRepoUrl) {
    return githubRepoUrl;
  }

  return sourceCodeUrl.split(/[?#]/)[0].replace(/\/+$/, '');
}

function getIssuesUrl({ packageName, sourceCodeUrl }: Omit<IssuesLinkProps, 'title'>) {
  const repositoryUrl = getRepositoryUrl(sourceCodeUrl);
  if (repositoryUrl && repositoryUrl.toLowerCase() !== EXPO_REPOSITORY_URL) {
    return `${repositoryUrl}/issues`;
  }

  if (!packageName || packageName === 'expo') {
    return `${EXPO_REPOSITORY_URL}/issues`;
  }

  const issueTitleTerm = packageName.replace(/^@expo\//, '');
  const labelFilters = [`📦 ${packageName}`, ...(EXTRA_ISSUE_LABELS.get(packageName) ?? [])].map(
    label => `label:"${label}"`
  );
  const query = `is:issue is:open (${labelFilters.join(' OR ')} OR "${issueTitleTerm}" in:title)`;
  return `${EXPO_REPOSITORY_URL}/issues?q=${encodeURIComponent(query)}`;
}

export const IssuesLink = ({ title, packageName, sourceCodeUrl }: IssuesLinkProps) => (
  <LI>
    <A
      isStyled
      openInNewTab
      href={getIssuesUrl({ packageName, sourceCodeUrl })}
      className={LINK_CLASSES}>
      <GithubIcon aria-hidden="true" className={ICON_CLASSES} />
      <CALLOUT theme="secondary">View open bug reports for {title}</CALLOUT>
    </A>
  </LI>
);

export const ForumsLink = ({ isAPIPage, title }: { isAPIPage: boolean; title: string }) => {
  const intl = useIntl();
  return isAPIPage ? (
    <LI>
      <A isStyled openInNewTab href="https://chat.expo.dev/" className={LINK_CLASSES}>
        <DiscordIcon aria-hidden="true" className={ICON_CLASSES} />
        <CALLOUT theme="secondary">Ask a question on the forums about {title}</CALLOUT>
      </A>
    </LI>
  ) : (
    <LI>
      <A
        isStyled
        openInNewTab
        href="https://chat.expo.dev/"
        className={LINK_CLASSES}
        shouldLeakReferrer>
        <DiscordIcon aria-hidden="true" className={ICON_CLASSES} />
        <CALLOUT theme="secondary">{intl.formatMessage({ id: 'footerAskOnForums' })}</CALLOUT>
      </A>
    </LI>
  );
};

export const EditPageLink = ({ pathname }: { pathname: string }) => {
  const intl = useIntl();
  return (
    <LI>
      <A isStyled openInNewTab href={githubUrl(pathname)} className={LINK_CLASSES}>
        <Edit05Icon aria-hidden="true" className={ICON_CLASSES} />
        <CALLOUT theme="secondary">{intl.formatMessage({ id: 'footerEditPage' })}</CALLOUT>
      </A>
    </LI>
  );
};

export const LlmsTxtLink = () => (
  <LI className="flex items-center">
    <File02Icon aria-hidden="true" className={ICON_CLASSES} />
    <CALLOUT theme="secondary" tag="span">
      <FormattedMessage
        id="footerLlmsView"
        values={{
          llmsLink: (chunks: ReactNode) => (
            <A openInNewTab href="/llms.txt" className="focus-visible:outline-offset-4">
              {chunks}
            </A>
          ),
        }}
      />
    </CALLOUT>
  </LI>
);

export const ShareFeedbackLink = ({ pathname }: { pathname?: string }) => {
  const intl = useIntl();
  return (
    <LI>
      <Dialog.Root>
        <Dialog.Trigger className="h-5.5 focus-visible:outline-offset-4">
          <A isStyled className={LINK_CLASSES}>
            <MessageTextSquare02Icon aria-hidden="true" className={ICON_CLASSES} />
            <CALLOUT theme="secondary">{intl.formatMessage({ id: 'footerShareFeedback' })}</CALLOUT>
          </A>
        </Dialog.Trigger>
        <FeedbackDialog pathname={pathname} />
      </Dialog.Root>
    </LI>
  );
};
