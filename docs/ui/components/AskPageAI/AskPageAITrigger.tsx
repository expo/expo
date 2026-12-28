import {
  Button,
  mergeClasses,
  TooltipContent,
  TooltipRoot,
  TooltipTrigger,
} from '@expo/styleguide';
import { Star06Icon } from '@expo/styleguide-icons/outline/Star06Icon';

import { FOOTNOTE } from '../Text';

type AskPageAITriggerProps = {
  onClick: () => void;
  isActive?: boolean;
};

export function AskPageAITrigger({ onClick, isActive = false }: AskPageAITriggerProps) {
  return (
    <TooltipRoot delayDuration={500}>
      <TooltipTrigger asChild>
        <Button
          type="button"
          theme="quaternary"
          className="justify-center px-2.5"
          onClick={onClick}
          aria-pressed={isActive}
          aria-label="Ask AI about this page">
          <div className="flex items-center gap-1.5">
            <Star06Icon aria-hidden="true" className="icon-sm text-palette-purple11" />
            <FOOTNOTE crawlable={false} className="text-palette-purple11">
              Ask AI
            </FOOTNOTE>
          </div>
        </Button>
      </TooltipTrigger>
      <TooltipContent sideOffset={8}>
        <FOOTNOTE>Open the contextual AI assistant for this SDK page</FOOTNOTE>
      </TooltipContent>
    </TooltipRoot>
  );
}

export function AskPageAIConfigTrigger({ onClick, isActive = false }: AskPageAITriggerProps) {
  return (
    <TooltipRoot delayDuration={500}>
      <TooltipTrigger asChild>
        <Button
          type="button"
          theme="quaternary"
          className={mergeClasses('min-h-9 justify-center px-2.5')}
          onClick={onClick}
          aria-pressed={isActive}
          aria-label="Ask AI about this configuration page">
          <div className="flex items-center gap-2">
            <Star06Icon aria-hidden="true" className="icon-sm text-palette-purple11" />
            <FOOTNOTE crawlable={false} className="text-palette-purple11">
              Ask AI
            </FOOTNOTE>
          </div>
        </Button>
      </TooltipTrigger>
      <TooltipContent sideOffset={8}>
        <FOOTNOTE>Open the contextual AI assistant for this configuration reference</FOOTNOTE>
      </TooltipContent>
    </TooltipRoot>
  );
}
