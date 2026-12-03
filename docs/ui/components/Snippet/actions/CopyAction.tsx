import { copyToClipboardAsync } from '@expo/styleguide';
import { ClipboardIcon } from '@expo/styleguide-icons/outline/ClipboardIcon';
import { useState } from 'react';
import { useIntl } from 'react-intl';

import { SnippetAction, SnippetActionProps } from '../SnippetAction';

type CopyActionProps = SnippetActionProps & {
  text: string;
};

export const CopyAction = ({ text, ...rest }: CopyActionProps) => {
  const intl = useIntl();
  const [copyDone, setCopyDone] = useState(false);

  const onCopyClick = () => {
    void copyToClipboardAsync(text);
    setCopyDone(true);
    setTimeout(() => {
      setCopyDone(false);
    }, 1500);
  };

  return (
    <SnippetAction
      leftSlot={<ClipboardIcon aria-hidden="true" className="icon-sm text-icon-secondary" />}
      onClick={onCopyClick}
      disabled={copyDone}
      className="max-sm:gap-0 [&_p]:max-sm:hidden"
      aria-label="Copy content"
      {...rest}>
      {intl.formatMessage({ id: copyDone ? 'codeCopied' : 'codeCopy' })}
    </SnippetAction>
  );
};
