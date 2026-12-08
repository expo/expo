import { screen } from '@testing-library/react';

import { renderWithTestRouter } from '~/common/test-utilities';
import { type NavigationRoute } from '~/types/common';

import { Sidebar } from './Sidebar';

const routes: NavigationRoute[] = [
  {
    type: 'section',
    name: 'Expo Router',
    href: '',
    children: [
      { type: 'page', name: 'Introduction', href: '/router/introduction' },
      {
        type: 'group',
        name: 'Reference',
        href: '',
        children: [{ type: 'page', name: 'Testing', href: '/router/reference/testing' }],
      },
    ],
  },
  {
    type: 'section',
    name: 'Integrations',
    href: '',
    children: [
      {
        type: 'group',
        name: 'Analytics and error reports',
        href: '',
        children: [
          {
            type: 'group',
            name: 'Using PostHog',
            href: '',
            children: [
              {
                type: 'group',
                name: 'Advanced',
                href: '',
                children: [
                  { type: 'page', name: 'Recipes', href: '/guides/using-posthog/recipes' },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
  {
    type: 'section',
    name: 'Expo tutorial',
    href: '',
    children: [{ type: 'page', name: 'Introduction', href: '/tutorial/introduction' }],
  },
];

function getCrawlerValues(container: HTMLElement, attribute: string) {
  return Array.from(container.querySelectorAll(`[${attribute}]`), el => el.getAttribute(attribute));
}

describe(Sidebar, () => {
  beforeEach(() => {
    window.sidebarState = {};
  });

  it('marks only the active section and group for a grouped page', () => {
    const { container } = renderWithTestRouter(<Sidebar routes={routes} />, {
      pathname: '/router/reference/testing',
      asPath: '/router/reference/testing/',
    });

    expect(getCrawlerValues(container, 'data-section-name')).toEqual(['Expo Router']);
    expect(getCrawlerValues(container, 'data-group-name')).toEqual(['Reference']);
  });

  it('marks only the active section and no group for a top-level section page', () => {
    const { container } = renderWithTestRouter(<Sidebar routes={routes} />, {
      pathname: '/router/introduction',
      asPath: '/router/introduction/',
    });

    expect(getCrawlerValues(container, 'data-section-name')).toEqual(['Expo Router']);
    expect(getCrawlerValues(container, 'data-group-name')).toEqual([]);
  });

  it('expands ancestor groups and marks only the innermost group for nested group pages', () => {
    const { container } = renderWithTestRouter(<Sidebar routes={routes} />, {
      pathname: '/guides/using-posthog/recipes',
      asPath: '/guides/using-posthog/recipes/',
    });

    expect(getCrawlerValues(container, 'data-section-name')).toEqual(['Integrations']);
    expect(getCrawlerValues(container, 'data-group-name')).toEqual(['Advanced']);
    expect(screen.getByRole('button', { name: 'Analytics and error reports' })).toHaveAttribute(
      'data-collapsible-active',
      'true'
    );
    expect(screen.getByRole('button', { name: 'Using PostHog' })).toHaveAttribute(
      'data-collapsible-active',
      'true'
    );
    expect(screen.getByRole('button', { name: 'Advanced' })).toHaveAttribute(
      'data-collapsible-active',
      'true'
    );
  });

  it('marks only the active tutorial track section', () => {
    const { container } = renderWithTestRouter(<Sidebar routes={routes} />, {
      pathname: '/tutorial/introduction',
      asPath: '/tutorial/introduction/',
    });

    expect(getCrawlerValues(container, 'data-section-name')).toEqual(['Expo tutorial']);
    expect(getCrawlerValues(container, 'data-group-name')).toEqual([]);
  });
});
