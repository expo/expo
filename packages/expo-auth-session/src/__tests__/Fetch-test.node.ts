import { RequestError, requestAsync } from '../Fetch';

const fetchMock = jest.spyOn(global, 'fetch');

beforeEach(() => {
  fetchMock.mockReset();
});

const jsonResponse = (overrides: Record<string, unknown> = {}): Response =>
  ({
    ok: true,
    status: 200,
    statusText: 'OK',
    headers: { get: () => 'application/json' },
    json: () => Promise.resolve({ name: 'test-user' }),
    text: () => Promise.resolve('{"name":"test-user"}'),
    ...overrides,
  }) as unknown as Response;

describe('requestAsync', () => {
  it('returns the parsed JSON body of a successful response', async () => {
    fetchMock.mockResolvedValue(jsonResponse());
    await expect(
      requestAsync('https://example.com/userinfo', { dataType: 'json', method: 'GET' })
    ).resolves.toEqual({ name: 'test-user' });
  });

  it('throws a RequestError for a non-2xx response with an empty body', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
        text: () => Promise.resolve(''),
      })
    );

    const error = (
      await requestAsync('https://example.com/userinfo', {
        dataType: 'json',
        method: 'GET',
      }).catch((e) => e)
    ) as RequestError;

    expect(error).toBeInstanceOf(RequestError);
    expect(error.status).toBe(401);
    expect(error.body).toBe('');
    expect(error.message).toBe(
      'Request failed with status 401 (Unauthorized) for https://example.com/userinfo'
    );
  });

  it('throws a RequestError for a non-2xx response with a text body', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        ok: false,
        status: 403,
        statusText: 'Forbidden',
        headers: { get: () => 'text/plain' },
        text: () => Promise.resolve('Access denied'),
      })
    );

    const error = (
      await requestAsync('https://example.com/resource', {
        dataType: 'json',
        method: 'GET',
      }).catch((e) => e)
    ) as RequestError;

    expect(error.status).toBe(403);
    expect(error.body).toBe('Access denied');
    expect(error.message).toBe(
      'Request failed with status 403 (Forbidden) for https://example.com/resource: Access denied'
    );
  });

  it('returns a JSON error body so callers can handle OAuth protocol errors', async () => {
    const errorResponse = { error: 'invalid_token', error_description: 'Token expired' };
    fetchMock.mockResolvedValue(
      jsonResponse({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
        text: () => Promise.resolve(JSON.stringify(errorResponse)),
      })
    );

    await expect(
      requestAsync('https://example.com/token', { dataType: 'json', method: 'POST' })
    ).resolves.toEqual(errorResponse);
  });

  it('throws a RequestError for a non-2xx response with a malformed JSON body', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        text: () => Promise.resolve('not valid json'),
      })
    );

    const error = (
      await requestAsync('https://example.com/api', {
        dataType: 'json',
        method: 'GET',
      }).catch((e) => e)
    ) as RequestError;

    expect(error.status).toBe(500);
    expect(error.body).toBe('not valid json');
    expect(error.message).toBe(
      'Request failed with status 500 (Internal Server Error) for https://example.com/api: not valid json'
    );
  });

  it('omits the status text when the server does not provide one', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        ok: false,
        status: 401,
        statusText: '',
        text: () => Promise.resolve(''),
      })
    );

    const error = (
      await requestAsync('https://example.com/userinfo', {
        dataType: 'json',
        method: 'GET',
      }).catch((e) => e)
    ) as RequestError;

    expect(error.message).toBe('Request failed with status 401 for https://example.com/userinfo');
  });

  it('clips long error bodies in the message but keeps the full body on the error', async () => {
    const body = 'a'.repeat(300);
    fetchMock.mockResolvedValue(
      jsonResponse({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        text: () => Promise.resolve(body),
      })
    );

    const error = (
      await requestAsync('https://example.com/api', {
        dataType: 'json',
        method: 'GET',
      }).catch((e) => e)
    ) as RequestError;

    expect(error.body).toBe(body);
    expect(error.message).toBe(
      `Request failed with status 500 (Internal Server Error) for https://example.com/api: ${'a'.repeat(200)}…`
    );
  });

  it('throws a RequestError with an empty body when the response body cannot be read', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
        text: () => Promise.reject(new Error('stream aborted')),
      })
    );

    const error = (
      await requestAsync('https://example.com/userinfo', {
        dataType: 'json',
        method: 'GET',
      }).catch((e) => e)
    ) as RequestError;

    expect(error).toBeInstanceOf(RequestError);
    expect(error.status).toBe(401);
    expect(error.body).toBe('');
  });
});
