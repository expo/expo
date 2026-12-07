import { ChevronRightIcon } from '@expo/styleguide-icons/outline/ChevronRightIcon';
import { useIntl } from 'react-intl';

import { MAIN_SECTIONS, localizeSectionHref } from '~/ui/components/Sidebar/mainSections';
import { A } from '~/ui/components/Text';

type Props = {
  trail: { name: string; url?: string }[];
  pathname: string;
  section: string;
};

const withoutTrailingSlash = (path: string) => path.replace(/\/$/, '');

export function Breadcrumbs({ trail, pathname, section }: Props) {
  const intl = useIntl();
  const sectionRoot = MAIN_SECTIONS.find(({ group }) => group === section);
  const items = [
    ...(sectionRoot
      ? [
          {
            name: intl.formatMessage({ id: sectionRoot.messageId }),
            href: localizeSectionHref(sectionRoot.href, intl.locale),
          },
        ]
      : []),
    ...trail.flatMap(({ name, url }) => (url ? [{ name, href: new URL(url).pathname }] : [])),
  ];
  const isCurrentPage = (href: string) =>
    withoutTrailingSlash(href) === withoutTrailingSlash(pathname);

  if (items.length === 0 || (items.length === 1 && isCurrentPage(items[0].href))) {
    return null;
  }

  return (
    <nav aria-label="Breadcrumb" data-md="skip" className="mb-3">
      <ol className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[14px] leading-[1.5715] text-tertiary">
        {items.map(({ name, href }, index) => (
          <li key={`${name}-${href}`} className="flex items-center gap-1">
            {index > 0 && (
              <ChevronRightIcon aria-hidden="true" className="icon-xs text-icon-tertiary" />
            )}
            {isCurrentPage(href) ? (
              <span className="text-secondary">{name}</span>
            ) : (
              <A href={href} isStyled className="text-secondary hocus:text-default">
                {name}
              </A>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
