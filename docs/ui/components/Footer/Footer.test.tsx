import { screen } from '@testing-library/react';

import { axe, renderWithTestRouter } from '~/common/test-utilities';

import { Footer } from './Footer';
import { githubUrl } from './utils';

describe('Footer', () => {
  test('displays default links', () => {
    const router = { pathname: '/example/' };
    renderWithTestRouter(<Footer title="test-title" />, router);

    screen.getByText('Ask a question on the forums');
    screen.getByText('Edit this page');
  });

  test('displays forums link with tag', () => {
    const router = { pathname: '/sdk/' };
    renderWithTestRouter(<Footer title="test-title" />, router);

    screen.getByText('Ask a question on the forums about test-title');
  });

  test('displays issues link', () => {
    const router = { pathname: '/sdk/' };
    renderWithTestRouter(<Footer title="test-title" />, router);

    screen.getByText('View open bug reports for test-title');
  });

  test('displays correct issues link for 3rd-party package', () => {
    const router = { pathname: '/sdk/' };
    renderWithTestRouter(
      <Footer
        title="GestureHandler"
        sourceCodeUrl="https://github.com/software-mansion/react-native-gesture-handler"
        packageName="react-native-gesture-handler"
      />,
      router
    );

    const link = screen.getByRole('link', {
      name: 'View open bug reports for GestureHandler',
    });
    expect(link.getAttribute('href')).toBe(
      'https://github.com/software-mansion/react-native-gesture-handler/issues'
    );
  });

  test.each([
    ['expo-camera', 'expo-camera', 'expo-camera'],
    ['@expo/ui', 'expo-ui/src/State/useNativeState.ts', 'ui'],
    ['@expo/fingerprint', '@expo/fingerprint', 'fingerprint'],
  ])('searches expo/expo issues for %s', (packageName, folder, titleTerm) => {
    renderWithTestRouter(
      <Footer
        title="test-title"
        sourceCodeUrl={`https://github.com/expo/expo/tree/sdk-58/packages/${folder}`}
        packageName={packageName}
      />,
      { pathname: '/sdk/' }
    );

    const link = screen.getByRole<HTMLAnchorElement>('link', {
      name: 'View open bug reports for test-title',
    });
    const { origin, pathname, searchParams } = new URL(link.href);
    expect(origin + pathname).toBe('https://github.com/expo/expo/issues');
    expect(searchParams.get('q')).toBe(
      `is:issue is:open (label:"📦 ${packageName}" OR "${titleTerm}" in:title)`
    );
  });

  test('links to all expo/expo issues for the expo package', () => {
    renderWithTestRouter(
      <Footer
        title="Expo"
        sourceCodeUrl="https://github.com/expo/expo/tree/sdk-58/packages/expo"
        packageName="expo"
      />,
      { pathname: '/sdk/' }
    );

    expect(screen.getByRole('link', { name: 'View open bug reports for Expo' })).toHaveAttribute(
      'href',
      'https://github.com/expo/expo/issues'
    );
  });

  test('has no axe violations', async () => {
    const router = { pathname: '/sdk/' };
    const { container } = renderWithTestRouter(<Footer title="test-title" />, router);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('githubUrl', () => {
  const EDIT_URL_PREFIX = 'https://github.com/expo/expo/edit/main/docs/pages';

  test('non-versioned page', () => {
    expect(githubUrl('/guides')).toBe(EDIT_URL_PREFIX + '/guides.mdx');
  });

  test('nested non-versioned page', () => {
    expect(githubUrl('/build/introduction')).toBe(EDIT_URL_PREFIX + '/build/introduction.mdx');
  });

  test('versioned index page', () => {
    expect(githubUrl('/versions/v42.0.0')).toBe(EDIT_URL_PREFIX + '/versions/v42.0.0/index.mdx');
  });

  test('nested versioned page', () => {
    expect(githubUrl('/versions/v42.0.0/sdk/av')).toBe(
      EDIT_URL_PREFIX + '/versions/v42.0.0/sdk/av.mdx'
    );
  });

  test('latest index page', () => {
    expect(githubUrl('/versions/latest')).toBe(EDIT_URL_PREFIX + '/versions/unversioned/index.mdx');
  });

  test('nested latest page', () => {
    expect(githubUrl('/versions/latest/sdk/av')).toBe(
      EDIT_URL_PREFIX + '/versions/unversioned/sdk/av.mdx'
    );
  });

  test('unversioned index page', () => {
    expect(githubUrl('/versions/unversioned')).toBe(
      EDIT_URL_PREFIX + '/versions/unversioned/index.mdx'
    );
  });

  test('nested unversioned page', () => {
    expect(githubUrl('/versions/unversioned/sdk/av')).toBe(
      EDIT_URL_PREFIX + '/versions/unversioned/sdk/av.mdx'
    );
  });
});
