import { DocsLogo } from '@expo/styleguide';
import { PlanEnterpriseIcon } from '@expo/styleguide-icons/custom/PlanEnterpriseIcon';
import { BookOpen02DuotoneIcon } from '@expo/styleguide-icons/duotone/BookOpen02DuotoneIcon';
import { GraduationHat02DuotoneIcon } from '@expo/styleguide-icons/duotone/GraduationHat02DuotoneIcon';
import { Home02DuotoneIcon } from '@expo/styleguide-icons/duotone/Home02DuotoneIcon';
import type { ComponentType, HTMLAttributes } from 'react';

import { buildLocalePath, hasJapaneseTranslation } from '~/common/i18n';

type MainSection = {
  group: string;
  messageId: string;
  href: string;
  Icon: ComponentType<HTMLAttributes<SVGSVGElement>>;
};

export const MAIN_SECTIONS: MainSection[] = [
  { group: 'home', messageId: 'navHome', href: '/', Icon: Home02DuotoneIcon },
  {
    group: 'general',
    messageId: 'navGuides',
    href: '/guides/overview/',
    Icon: BookOpen02DuotoneIcon,
  },
  { group: 'eas', messageId: 'navEas', href: '/eas/', Icon: PlanEnterpriseIcon },
  { group: 'reference', messageId: 'navReference', href: '/versions/latest/', Icon: DocsLogo },
  {
    group: 'learn',
    messageId: 'navLearn',
    href: '/tutorial/overview/',
    Icon: GraduationHat02DuotoneIcon,
  },
];

export function localizeSectionHref(href: string, locale: string) {
  return locale === 'ja' && hasJapaneseTranslation(href) ? `${buildLocalePath(href, 'ja')}/` : href;
}
