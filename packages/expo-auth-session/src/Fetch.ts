import { CodedError } from 'expo-modules-core';

export type Headers = Record<string, string> & {
  'Content-Type': string;
  Authorization?: string;
  Accept?: string;
};

export type FetchRequest = {
  headers?: Headers;
  body?: Record<string, string>;
  dataType?: string;
  method?: string;
};

/**
 * Thrown by `requestAsync` when the server responds with a non-2xx status and the
 * response body is empty or not valid JSON. JSON error bodies are returned to the
 * caller instead of throwing, so OAuth protocol error handling keeps working.
 */
export class RequestError extends CodedError {
  /**
   * HTTP status code of the failed response.
   */
  status: number;

  /**
   * Raw response body, empty when the body could not be read.
   */
  body: string;

  constructor(message: string, status: number, body: string) {
    super('ERR_UNEXPECTED_RESPONSE', message);
    this.status = status;
    this.body = body;
  }
}

export async function requestAsync<T>(requestUrl: string, fetchRequest: FetchRequest): Promise<T> {
  const url = new URL(requestUrl);

  const headers: Record<string, string> = {};
  const request: RequestInit = {
    body: undefined,
    method: fetchRequest.method,
    mode: 'cors',
    headers,
  };

  const isJsonDataType = fetchRequest.dataType?.toLowerCase() === 'json';

  if (fetchRequest.headers) {
    for (const i in fetchRequest.headers) {
      if (i in fetchRequest.headers) {
        const header = fetchRequest.headers[i];

        if (header != null) {
          headers[i] = header;
        }
      }
    }
  }

  if (fetchRequest.body) {
    if (fetchRequest.method?.toUpperCase() === 'POST') {
      request.body = new URLSearchParams(fetchRequest.body).toString();
    } else {
      for (const [key, value] of Object.entries(fetchRequest.body)) {
        url.searchParams.append(key, value);
      }
    }
  }

  if (isJsonDataType && !headers.Accept && !headers.accept) {
    // NOTE: Github authentication will return XML if this includes the standard `*/*`
    headers['Accept'] = 'application/json, text/javascript; q=0.01';
  }

  // Fix a problem with React Native `URL` causing a trailing slash to be added.
  const correctedUrl = url.toString().replace(/\/$/, '');

  const response = await fetch(correctedUrl, request);

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    let parsed: unknown;

    try {
      parsed = body ? JSON.parse(body) : undefined;
    } catch {
      // Not JSON, fall through to the error below.
    }

    if (parsed !== undefined) {
      // Return JSON error bodies so callers can detect OAuth protocol errors.
      return parsed as T;
    }

    const statusText = response.statusText ? ` (${response.statusText})` : '';
    const bodyPreview = body ? `: ${body.length > 200 ? `${body.slice(0, 200)}…` : body}` : '';

    throw new RequestError(
      `Request failed with status ${response.status}${statusText} for ${correctedUrl}${bodyPreview}`,
      response.status,
      body
    );
  }

  const contentType = response.headers.get('content-type');
  if (isJsonDataType || contentType?.includes('application/json')) {
    return response.json();
  }
  // @ts-ignore: Type 'string' is not assignable to type 'T'.
  return response.text();
}
