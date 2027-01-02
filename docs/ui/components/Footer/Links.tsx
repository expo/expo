import { mergeClasses } from '@expo/styleguide';
import { GithubIcon } from '@expo/styleguide-icons/custom/GithubIcon';
import { File04Icon } from '@expo/styleguide-icons/outline/File04Icon';
import { MessageCircle02Icon } from '@expo/styleguide-icons/outline/MessageCircle02Icon';
import * as Dialog from '@radix-ui/react-dialog';
import type { ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';

import { A, LI } from '../Text';
import { FeedbackDialog } from './FeedbackDialog';

const LINK_CLASSES =
  'inline-flex items-center gap-1 text-sm leading-[1.4] font-medium text-secondary focus-visible:outline-offset-4 hocus:text-default hocus:opacity-100';
const ICON_CLASSES = 'icon-sm text-icon-secondary shrink-0';
const LI_CLASSES = 'm-0! flex items-center';
const EMPHASIS_CLASSES = 'font-medium text-default focus-visible:outline-offset-4 hocus:underline';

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

export const ShareFeedbackLink = ({ pathname }: { pathname?: string }) => {
  const intl = useIntl();
  return (
    <LI className={LI_CLASSES}>
      <Dialog.Root>
        <Dialog.Trigger className="h-5 focus-visible:outline-offset-4">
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
