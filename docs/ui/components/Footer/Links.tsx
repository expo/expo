import { mergeClasses } from '@expo/styleguide';
import { DiscordIcon } from '@expo/styleguide-icons/custom/DiscordIcon';
import { GithubIcon } from '@expo/styleguide-icons/custom/GithubIcon';
import { Edit05Icon } from '@expo/styleguide-icons/outline/Edit05Icon';
import { File02Icon } from '@expo/styleguide-icons/outline/File02Icon';
import { File04Icon } from '@expo/styleguide-icons/outline/File04Icon';
import { Mail01Icon } from '@expo/styleguide-icons/outline/Mail01Icon';
import { MessageCircle02Icon } from '@expo/styleguide-icons/outline/MessageCircle02Icon';
import * as Dialog from '@radix-ui/react-dialog';
import type { ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';

import { A, LI } from '../Text';
import { FeedbackDialog } from './FeedbackDialog';
import { githubUrl } from './utils';

const LINK_CLASSES =
  'inline-flex items-center gap-1 text-sm leading-[1.4] font-medium text-secondary focus-visible:outline-offset-4 hocus:text-default hocus:opacity-100';
const ICON_CLASSES = 'icon-sm text-icon-secondary shrink-0';
const LI_CLASSES = 'm-0! flex items-center';
const EMPHASIS_CLASSES = 'text-default focus-visible:outline-offset-4 hocus:underline';

export const IssuesLink = ({ title, repositoryUrl }: { title: string; repositoryUrl?: string }) => (
  <LI className={LI_CLASSES}>
    <A
      isStyled
      openInNewTab
      href={
        repositoryUrl ? `${repositoryUrl}/issues` : `https://github.com/expo/expo/labels/${title}`
      }
      className={LINK_CLASSES}>
      <GithubIcon aria-hidden="true" className={ICON_CLASSES} />
      <span>View open bug reports for {title}</span>
    </A>
  </LI>
);

export const ForumsLink = ({ isAPIPage, title }: { isAPIPage: boolean; title: string }) => {
  const intl = useIntl();
  return isAPIPage ? (
    <LI className={LI_CLASSES}>
      <A isStyled openInNewTab href="https://chat.expo.dev/" className={LINK_CLASSES}>
        <DiscordIcon aria-hidden="true" className={ICON_CLASSES} />
        <span>Ask a question on the forums about {title}</span>
      </A>
    </LI>
  ) : (
    <LI className={LI_CLASSES}>
      <A
        isStyled
        openInNewTab
        href="https://chat.expo.dev/"
        className={LINK_CLASSES}
        shouldLeakReferrer>
        <DiscordIcon aria-hidden="true" className={ICON_CLASSES} />
        <span>{intl.formatMessage({ id: 'footerAskOnForums' })}</span>
      </A>
    </LI>
  );
};

export const EditPageLink = ({ pathname }: { pathname: string }) => {
  const intl = useIntl();
  return (
    <LI className={LI_CLASSES}>
      <A isStyled openInNewTab href={githubUrl(pathname)} className={LINK_CLASSES}>
        <Edit05Icon aria-hidden="true" className={ICON_CLASSES} />
        <span>{intl.formatMessage({ id: 'footerEditPage' })}</span>
      </A>
    </LI>
  );
};

export const LlmsTxtLink = () => (
  <LI
    className={mergeClasses(LI_CLASSES, 'gap-1 text-sm leading-[1.4] font-medium text-secondary')}>
    <File02Icon aria-hidden="true" className={ICON_CLASSES} />
    <span>
      <FormattedMessage
        id="footerLlmsView"
        values={{
          llmsLink: (chunks: ReactNode) => (
            <A openInNewTab href="/llms.txt" className={EMPHASIS_CLASSES}>
              {chunks}
            </A>
          ),
        }}
      />
    </span>
  </LI>
);

export const ShareFeedbackLink = ({ pathname }: { pathname?: string }) => {
  const intl = useIntl();
  return (
    <LI className={LI_CLASSES}>
      <Dialog.Root>
        <Dialog.Trigger className="h-5.5 focus-visible:outline-offset-4">
          <A isStyled className={LINK_CLASSES}>
            <MessageCircle02Icon aria-hidden="true" className={ICON_CLASSES} />
            <span>{intl.formatMessage({ id: 'footerShareFeedback' })}</span>
          </A>
        </Dialog.Trigger>
        <FeedbackDialog pathname={pathname} />
      </Dialog.Root>
    </LI>
  );
};

const TEXT_LINK_CLASSES = mergeClasses(
  LI_CLASSES,
  'gap-1 text-sm leading-[1.4] font-medium text-secondary'
);

export const BlogAndChangelogLink = () => (
  <LI className={TEXT_LINK_CLASSES}>
    <File04Icon aria-hidden="true" className={ICON_CLASSES} />
    <span>
      <FormattedMessage
        id="footerReadBlogAndChangelog"
        values={{
          blogLink: (chunks: ReactNode) => (
            <A openInNewTab href="https://expo.dev/blog" className={EMPHASIS_CLASSES}>
              {chunks}
            </A>
          ),
          changelogLink: (chunks: ReactNode) => (
            <A openInNewTab href="https://expo.dev/changelog" className={EMPHASIS_CLASSES}>
              {chunks}
            </A>
          ),
        }}
      />
    </span>
  </LI>
);

export const NewsletterLink = () => (
  <LI className={TEXT_LINK_CLASSES}>
    <Mail01Icon aria-hidden="true" className={ICON_CLASSES} />
    <span>
      <FormattedMessage
        id="footerNewsletterLink"
        values={{
          newsletterLink: (chunks: ReactNode) => (
            <A
              openInNewTab
              href="https://expo.dev/mailing-list/signup"
              className={EMPHASIS_CLASSES}>
              {chunks}
            </A>
          ),
        }}
      />
    </span>
  </LI>
);
