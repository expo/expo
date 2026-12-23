import { screen } from '@testing-library/react';

import { axe, renderWithTestRouter } from '~/common/test-utilities';
import { PageMetadataContext } from '~/providers/page-metadata';

import { Footer } from './Footer';

describe('Footer', () => {
  test('displays default links', () => {
    const router = { pathname: '/example/' };
    renderWithTestRouter(<Footer title="test-title" />, router);

    screen.getByText('Ask a question on the forums');
    expect(screen.queryByRole('link', { name: 'Edit this page' })).not.toBeInTheDocument();
  });

  test('links to the source file of a directory index page', () => {
    renderWithTestRouter(
      <PageMetadataContext.Provider value={{ filePath: 'eas/metadata/index.mdx' }}>
        <Footer title="test-title" />
      </PageMetadataContext.Provider>,
      { pathname: '/eas/metadata' }
    );

    expect(screen.getByRole('link', { name: 'Edit this page' })).toHaveAttribute(
      'href',
      'https://github.com/expo/expo/edit/main/docs/pages/eas/metadata/index.mdx'
    );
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

  test('has no axe violations', async () => {
    const router = { pathname: '/sdk/' };
    const { container } = renderWithTestRouter(
      <PageMetadataContext.Provider value={{ filePath: 'versions/unversioned/sdk/camera.mdx' }}>
        <Footer title="test-title" />
      </PageMetadataContext.Provider>,
      router
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
