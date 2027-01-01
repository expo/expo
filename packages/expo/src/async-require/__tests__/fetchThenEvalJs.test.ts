const originalNodeEnv = process.env.NODE_ENV;

beforeEach(() => {
  jest.resetModules();
});

afterEach(() => {
  process.env.NODE_ENV = originalNodeEnv;
});

it('does not load ./errors in production', async () => {
  process.env.NODE_ENV = 'production';
  let loadedErrors = false;

  jest.doMock('../errors', () => {
    loadedErrors = true;
    return jest.requireActual('../errors');
  });
  jest.doMock('../fetchAsync', () => ({
    fetchAsync: jest.fn(async () => ({
      status: 500,
      headers: {},
      body: JSON.stringify({ message: 'missing module' }),
    })),
  }));

  const { fetchThenEvalAsync } =
    require('../fetchThenEvalJs') as typeof import('../fetchThenEvalJs');

  await expect(fetchThenEvalAsync('https://example.com/chunk.js')).rejects.toThrow(
    'Failed to load split bundle from URL: https://example.com/chunk.js'
  );
  expect(loadedErrors).toBe(false);
});

it('lazily loads ./errors and throws MetroServerError in development', async () => {
  process.env.NODE_ENV = 'development';
  let loadedErrors = false;

  jest.doMock('../errors', () => {
    loadedErrors = true;
    return jest.requireActual('../errors');
  });
  jest.doMock('../fetchAsync', () => ({
    fetchAsync: jest.fn(async () => ({
      status: 500,
      headers: {},
      body: JSON.stringify({ message: 'missing module' }),
    })),
  }));

  const { fetchThenEvalAsync } =
    require('../fetchThenEvalJs') as typeof import('../fetchThenEvalJs');

  expect(loadedErrors).toBe(false);

  await expect(fetchThenEvalAsync('https://example.com/chunk.js')).rejects.toMatchObject({
    name: 'MetroServerError',
    code: 'METRO_SERVER_ERROR',
    message: 'missing module',
    url: 'https://example.com/chunk.js',
  });
  expect(loadedErrors).toBe(true);
});
