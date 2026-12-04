/** @jest-environment jsdom */

import '@testing-library/jest-dom';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';

import Head, { Head as NamedHead } from '..';
import { ExpoRoot } from '../../ExpoRoot';
import { useRouter } from '../../hooks';
import Stack from '../../layouts/Stack';
import { getMockContext } from '../../testing-library/mock-config';

// The Node Jest project also matches web files.
const describeClient = process.env.EXPO_SERVER ? describe.skip : describe;

describeClient('Head on web', () => {
  const resizeObserverDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');
  const originalTitle = document.title;

  beforeAll(() => {
    Object.defineProperty(globalThis, 'ResizeObserver', {
      configurable: true,
      value: class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    });
  });

  afterAll(() => {
    if (resizeObserverDescriptor) {
      Object.defineProperty(globalThis, 'ResizeObserver', resizeObserverDescriptor);
    } else {
      Reflect.deleteProperty(globalThis, 'ResizeObserver');
    }
  });

  beforeEach(() => {
    jest.replaceProperty(process, 'env', { ...process.env, EXPO_ROUTER_IMPORT_MODE: 'sync' });
  });

  afterEach(() => {
    cleanup();
    document.head.querySelector('meta[name="application-name"]')?.remove();
    document.title = originalTitle;
    window.history.replaceState(null, '', '/');
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('updates the title and replaces route metadata on push and Back', async () => {
    const applicationName = document.createElement('meta');
    applicationName.name = 'application-name';
    applicationName.content = 'Book club';
    document.head.append(applicationName);

    const context = getMockContext({
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      index: function Home() {
        const router = useRouter();
        return (
          <>
            <Head>
              <title>Home</title>
              <meta name="description" content="Browse the library" />
              <meta property="og:site_name" content="Book club" />
            </Head>
            <h1>Library</h1>
            <button onClick={() => router.push('/detail')}>Open details</button>
          </>
        );
      },
      detail: function Details() {
        const router = useRouter();
        return (
          <>
            <Head>
              <title>Details</title>
              <meta name="description" content="Read the book details" />
              <meta property="og:image" content="https://example.test/cover.png" />
            </Head>
            <h1>Book details</h1>
            <button onClick={() => router.back()}>Back to library</button>
          </>
        );
      },
    });
    render(<ExpoRoot context={context} location="/" wrapper={Head.Provider} />);

    expect(screen.getByRole('heading', { name: 'Library' })).toBeVisible();
    await waitFor(() => {
      expect(document.title).toBe('Home');
      expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1);
      expect(document.head.querySelector('meta[name="description"]')).toHaveAttribute(
        'content',
        'Browse the library'
      );
      expect(document.head.querySelector('meta[property="og:site_name"]')).toHaveAttribute(
        'content',
        'Book club'
      );
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Open details' }));
    });

    expect(screen.getByRole('heading', { name: 'Book details' })).toBeVisible();
    await waitFor(() => {
      expect(document.title).toBe('Details');
      expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1);
      expect(document.head.querySelector('meta[name="description"]')).toHaveAttribute(
        'content',
        'Read the book details'
      );
      expect(document.head.querySelector('meta[property="og:site_name"]')).toBeNull();
      expect(document.head.querySelector('meta[property="og:image"]')).toHaveAttribute(
        'content',
        'https://example.test/cover.png'
      );
      expect(document.head.querySelector('meta[name="application-name"]')).toBe(applicationName);
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Back to library' }));
    });

    expect(screen.getByRole('heading', { name: 'Library' })).toBeVisible();
    await waitFor(() => {
      expect(document.title).toBe('Home');
      expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1);
      expect(document.head.querySelector('meta[name="description"]')).toHaveAttribute(
        'content',
        'Browse the library'
      );
      expect(document.head.querySelector('meta[property="og:site_name"]')).toHaveAttribute(
        'content',
        'Book club'
      );
      expect(document.head.querySelector('meta[property="og:image"]')).toBeNull();
      expect(document.head.querySelector('meta[name="application-name"]')).toBe(applicationName);
    });
  });

  it('restores layout metadata after leaving a route that overrides it', async () => {
    const context = getMockContext({
      _layout: () => (
        <>
          <Head>
            <title>Travel guide</title>
            <meta name="description" content="Plan your trip" />
            <meta name="author" content="Travel team" />
          </Head>
          <Stack screenOptions={{ headerShown: false }} />
        </>
      ),
      index: function Home() {
        const router = useRouter();
        return <button onClick={() => router.push('/lakes')}>Open lakes</button>;
      },
      lakes: function Lakes() {
        const router = useRouter();
        return (
          <>
            <NamedHead>
              <title>Lakes</title>
              <meta name="description" content="Find lakes to visit" />
            </NamedHead>
            <button onClick={() => router.back()}>Back to guide</button>
          </>
        );
      },
    });
    render(<ExpoRoot context={context} location="/" wrapper={Head.Provider} />);

    await waitFor(() => {
      expect(document.title).toBe('Travel guide');
      expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1);
      expect(document.head.querySelector('meta[name="description"]')).toHaveAttribute(
        'content',
        'Plan your trip'
      );
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Open lakes' }));
    });

    expect(screen.getByRole('button', { name: 'Back to guide' })).toBeVisible();
    await waitFor(() => {
      expect(document.title).toBe('Lakes');
      expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1);
      expect(document.head.querySelector('meta[name="description"]')).toHaveAttribute(
        'content',
        'Find lakes to visit'
      );
      expect(document.head.querySelector('meta[name="author"]')).toHaveAttribute(
        'content',
        'Travel team'
      );
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Back to guide' }));
    });

    expect(screen.getByRole('button', { name: 'Open lakes' })).toBeVisible();
    await waitFor(() => {
      expect(document.title).toBe('Travel guide');
      expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1);
      expect(document.head.querySelector('meta[name="description"]')).toHaveAttribute(
        'content',
        'Plan your trip'
      );
      expect(document.head.querySelector('meta[name="author"]')).toHaveAttribute(
        'content',
        'Travel team'
      );
    });
  });

  it('keeps the later Head in control when an earlier Head updates', async () => {
    const context = getMockContext({
      index: function Home() {
        const [earlier, setEarlier] = useState({
          title: 'Library',
          description: 'Browse books',
          author: 'Library team',
        });
        const [showLater, setShowLater] = useState(true);
        return (
          <>
            <Head>
              <title>{earlier.title}</title>
              <meta name="description" content={earlier.description} />
              <meta name="author" content={earlier.author} />
            </Head>
            {showLater && (
              <Head>
                <title>Reading list</title>
                <meta name="description" content="See your saved books" />
              </Head>
            )}
            <button
              onClick={() =>
                setEarlier({
                  title: 'New library',
                  description: 'Browse the updated catalog',
                  author: 'Catalog team',
                })
              }>
              Update library
            </button>
            <button onClick={() => setShowLater(false)}>Close reading list</button>
          </>
        );
      },
    });
    render(<ExpoRoot context={context} location="/" wrapper={Head.Provider} />);

    await waitFor(() => {
      expect(document.title).toBe('Reading list');
      expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1);
      expect(document.head.querySelector('meta[name="description"]')).toHaveAttribute(
        'content',
        'See your saved books'
      );
    });

    fireEvent.click(screen.getByRole('button', { name: 'Update library' }));

    await waitFor(() => {
      expect(document.head.querySelector('meta[name="author"]')).toHaveAttribute(
        'content',
        'Catalog team'
      );
      expect(document.title).toBe('Reading list');
      expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1);
      expect(document.head.querySelector('meta[name="description"]')).toHaveAttribute(
        'content',
        'See your saved books'
      );
    });

    fireEvent.click(screen.getByRole('button', { name: 'Close reading list' }));

    await waitFor(() => {
      expect(document.title).toBe('New library');
      expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1);
      expect(document.head.querySelector('meta[name="description"]')).toHaveAttribute(
        'content',
        'Browse the updated catalog'
      );
    });
  });

  it('updates metadata when the children of a mounted Head change', async () => {
    const context = getMockContext({
      index: function Draft() {
        const [title, setTitle] = useState('Draft article');
        const [description, setDescription] = useState('Preview the article');
        return (
          <>
            <Head>
              <title>{title}</title>
              <meta name="description" content={description} />
            </Head>
            <button
              onClick={() => {
                setTitle('Published article');
                setDescription('Read the article');
              }}>
              Publish
            </button>
            <button
              onClick={() => {
                setTitle('Draft article');
                setDescription('Preview the article');
              }}>
              Revert
            </button>
          </>
        );
      },
    });
    render(<ExpoRoot context={context} location="/" wrapper={Head.Provider} />);

    await waitFor(() => {
      expect(document.title).toBe('Draft article');
      expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1);
      expect(document.head.querySelector('meta[name="description"]')).toHaveAttribute(
        'content',
        'Preview the article'
      );
    });

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));

    await waitFor(() => {
      expect(document.title).toBe('Published article');
      expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1);
      expect(document.head.querySelector('meta[name="description"]')).toHaveAttribute(
        'content',
        'Read the article'
      );
    });

    fireEvent.click(screen.getByRole('button', { name: 'Revert' }));

    await waitFor(() => {
      expect(document.title).toBe('Draft article');
      expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1);
      expect(document.head.querySelector('meta[name="description"]')).toHaveAttribute(
        'content',
        'Preview the article'
      );
    });
  });
});
