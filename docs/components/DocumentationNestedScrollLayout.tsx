import { Button, mergeClasses } from '@expo/styleguide';
import { LayoutLeftIcon } from '@expo/styleguide-icons/outline/LayoutLeftIcon';
import {
  cloneElement,
  type PropsWithChildren,
  type ReactElement,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
} from 'react';

import { ScrollContainer, type ScrollContainerHandle } from '~/components/ScrollContainer';
import { Search } from '~/ui/components/Search';
import { SidebarFooter } from '~/ui/components/Sidebar/SidebarFooter';
import { SidebarHead } from '~/ui/components/Sidebar/SidebarHead';
import { TableOfContentsProps } from '~/ui/components/TableOfContents';
import * as Tooltip from '~/ui/components/Tooltip';

type Props = PropsWithChildren<{
  onContentScroll?: (scrollTop: number) => void;
  isMobileMenuVisible: boolean;
  hideTOC: boolean;
  header: ReactNode;
  sidebarScrollPosition?: number;
  sidebar: ReactNode;
  sidebarActiveGroup: string;
  sidebarRight: ReactElement<TableOfContentsProps>;
  onSidebarToggle?: () => void;
  isSidebarCollapsed?: boolean;
  isChatExpanded?: boolean;
  layoutRef?: { current: DocumentationNestedScrollLayoutHandles | null } | null;
}>;

export type DocumentationNestedScrollLayoutHandles = {
  getSidebarScrollTop: () => number;
  getContentScrollTop: () => number;
  contentRef: { current: ScrollContainerHandle | null };
};

export default function DocumentationNestedScrollLayout({
  header,
  sidebar,
  sidebarActiveGroup,
  sidebarRight,
  sidebarScrollPosition = 0,
  isMobileMenuVisible,
  hideTOC,
  children,
  onSidebarToggle,
  isSidebarCollapsed = false,
  isChatExpanded = false,
  onContentScroll,
  layoutRef,
}: Props) {
  const sidebarRef = useRef<ScrollContainerHandle | null>(null);
  const contentRef = useRef<ScrollContainerHandle | null>(null);
  const sidebarRightRef = useRef<ScrollContainerHandle | null>(null);
  const getSidebarScrollTop = useCallback(() => sidebarRef.current?.getScrollTop() ?? 0, []);
  const getContentScrollTop = useCallback(() => contentRef.current?.getScrollTop() ?? 0, []);

  useEffect(() => {
    if (!layoutRef) {
      return;
    }
    layoutRef.current = {
      getSidebarScrollTop,
      getContentScrollTop,
      contentRef,
    };
    return () => {
      layoutRef.current = null;
    };
  }, [layoutRef, getSidebarScrollTop, getContentScrollTop]);

  useEffect(() => {
    // pages/_document.tsx adds the ios-webkit class.
    if (!document.documentElement.classList.contains('ios-webkit')) {
      return;
    }
    // overflow: hidden on the root does not stop hash links and scrollIntoView from scrolling
    // the document and hiding the header. The keyboard and zoom need the document scroll.
    const resetDocumentScroll = () => {
      if (
        window.scrollY === 0 ||
        (window.visualViewport?.scale ?? 1) > 1 ||
        isEditableElement(document.activeElement)
      ) {
        return;
      }
      window.scrollTo(0, 0);
    };
    resetDocumentScroll();
    window.addEventListener('scroll', resetDocumentScroll);
    return () => {
      window.removeEventListener('scroll', resetDocumentScroll);
    };
  }, []);

  const scrollHandler = () => {
    if (onContentScroll) {
      onContentScroll(getContentScrollTop());
    }
  };

  return (
    <div
      data-nested-scroll-layout
      className="mx-auto flex h-(--nested-scroll-layout-height) w-full flex-col overflow-hidden lg:bg-subtle">
      <div className="lg:hidden max-lg:sticky">{header}</div>
      <div
        className={mergeClasses(
          'mx-auto flex h-[calc(100dvh-60px)] w-full items-center justify-between',
          'lg:[reading-flow:grid-rows] lg:grid lg:h-dvh lg:grid-cols-[auto_minmax(0,1fr)] lg:grid-rows-1'
        )}>
        <div
          className={mergeClasses(
            'relative flex h-[calc(var(--nested-scroll-layout-height)-60px)] w-full self-start overflow-hidden',
            'lg:col-start-2 lg:row-start-1 lg:mt-4 lg:mr-4 lg:h-[calc(100dvh-2rem)] lg:w-auto lg:rounded-lg lg:border-[0.5px] lg:border-default lg:bg-default',
            'max-lg:overflow-auto',
            isSidebarCollapsed && !onSidebarToggle && 'lg:ml-4',
            isMobileMenuVisible && 'hidden'
          )}>
          <div className="relative flex h-full min-w-0 flex-1">
            <ScrollContainer ref={contentRef} scrollHandler={scrollHandler}>
              <div
                className={mergeClasses(
                  'mx-auto max-w-screen-xl pb-[calc(var(--nested-scroll-layout-height)-100dvh)] transition-[padding,max-width,margin] duration-200 ease-out will-change-[padding,max-width,margin] lg:pb-0',
                  isChatExpanded && 'max-lg:max-w-screen-xl max-lg:px-0'
                )}>
                {children}
              </div>
            </ScrollContainer>
          </div>
          {!hideTOC && (
            <div
              className={mergeClasses(
                'flex h-full w-70 max-w-70 shrink-0 flex-col overflow-hidden border-l border-l-default',
                'max-xl:hidden'
              )}>
              <ScrollContainer ref={sidebarRightRef}>
                {cloneElement(sidebarRight, {
                  selfRef: sidebarRightRef,
                  contentRef,
                })}
              </ScrollContainer>
            </div>
          )}
        </div>
        <div className="relative flex h-full lg:col-start-1 lg:row-start-1 max-lg:hidden">
          {/* A narrow rail keeps the toggle at the height it has in the open sidebar, with search below it. */}
          {onSidebarToggle && isSidebarCollapsed ? (
            <div className="flex w-14 shrink-0 flex-col items-center gap-1 pt-3">
              <SidebarToggleButton isSidebarCollapsed onSidebarToggle={onSidebarToggle} />
              <Search isCompact />
            </div>
          ) : null}
          <div
            className={mergeClasses(
              // The sidebar has the same 16px gap on both sides, to match the gap at the right of the content card.
              'flex h-full max-w-70.5 flex-col overflow-hidden px-4 transition-[max-width,opacity,width] duration-200 ease-out will-change-[max-width,width,opacity]',
              isSidebarCollapsed ? 'w-0 max-w-0 px-0 opacity-0' : 'w-70.5 opacity-100'
            )}>
            {isSidebarCollapsed ? null : (
              <>
                <SidebarHead
                  sidebarActiveGroup={sidebarActiveGroup}
                  sidebarToggle={
                    onSidebarToggle ? (
                      <SidebarToggleButton
                        isSidebarCollapsed={false}
                        onSidebarToggle={onSidebarToggle}
                      />
                    ) : undefined
                  }
                />
                <ScrollContainer
                  ref={sidebarRef}
                  scrollPosition={sidebarScrollPosition}
                  className="pt-1.5">
                  {sidebar}
                  <SidebarFooter />
                </ScrollContainer>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function SidebarToggleButton({
  isSidebarCollapsed,
  onSidebarToggle,
}: {
  isSidebarCollapsed: boolean;
  onSidebarToggle: () => void;
}) {
  const label = isSidebarCollapsed ? 'Show navigation' : 'Hide navigation';
  return (
    <Tooltip.Root delayDuration={300}>
      <Tooltip.Trigger asChild>
        <Button
          type="button"
          theme="quaternary"
          size="xs"
          className={mergeClasses(
            'inline-flex size-8 items-center justify-center rounded-lg p-0! text-icon-secondary',
            'hover:bg-element focus-visible:ring-2 focus-visible:ring-palette-blue9 focus-visible:outline-none'
          )}
          aria-label={label}
          title={label}
          aria-pressed={!isSidebarCollapsed}
          onClick={onSidebarToggle}>
          <LayoutLeftIcon aria-hidden="true" className="icon-sm" />
          <span className="sr-only">{label}</span>
        </Button>
      </Tooltip.Trigger>
      <Tooltip.Content sideOffset={8} className="max-w-65 text-center text-sm">
        Use Cmd/Ctrl + Shift + Enter to toggle immersive mode.
      </Tooltip.Content>
    </Tooltip.Root>
  );
}

function isEditableElement(element: Element | null) {
  return (
    element instanceof HTMLElement &&
    (element.isContentEditable || element.matches('input, textarea, select'))
  );
}
