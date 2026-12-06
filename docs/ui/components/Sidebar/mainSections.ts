import { DocsLogo } from '@expo/styleguide';
import { PlanEnterpriseIcon } from '@expo/styleguide-icons/custom/PlanEnterpriseIcon';
import { BookOpen01Icon } from '@expo/styleguide-icons/outline/BookOpen01Icon';
import { GraduationHat02Icon } from '@expo/styleguide-icons/outline/GraduationHat02Icon';
import { Home02Icon } from '@expo/styleguide-icons/outline/Home02Icon';
import type { ComponentType, HTMLAttributes } from 'react';

import { buildLocalePath, hasJapaneseTranslation } from '~/common/i18n';

type MainSection = {
  group: string;
  messageId: string;
  href: string;
  Icon: ComponentType<HTMLAttributes<SVGSVGElement>>;
};

export const MAIN_SECTIONS: MainSection[] = [
  { group: 'home', messageId: 'navHome', href: '/', Icon: Home02Icon },
  {
    group: 'general',
    messageId: 'navGuides',
    href: '/guides/overview/',
    Icon: BookOpen01Icon,
  },
  {
    group: 'eas',
    messageId: 'navEas',
    href: '/eas/',
    Icon: PlanEnterpriseIcon,
  },
  {
    group: 'reference',
    messageId: 'navReference',
    href: '/versions/latest/',
    Icon: DocsLogo,
  },
  {
    group: 'learn',
    messageId: 'navLearn',
    href: '/tutorial/overview/',
    Icon: GraduationHat02Icon,
  },
];

export function localizeSectionHref(href: string, locale: string) {
  return locale === 'ja' && hasJapaneseTranslation(href) ? `${buildLocalePath(href, 'ja')}/` : href;
}
