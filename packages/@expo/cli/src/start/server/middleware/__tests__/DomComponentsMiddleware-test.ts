import { pathToFileURL } from 'url';

import { createDomComponentsMiddleware } from '../DomComponentsMiddleware';
import type { ServerRequest, ServerResponse } from '../server.types';

jest.mock('resolve-from', () =>
  jest.fn((fromDirectory: string, moduleId: string) =>
    require('path').join(fromDirectory, 'node_modules', moduleId)
  )
);

const projectRoot = '/app';

function request(file: string) {
  const middleware = createDomComponentsMiddleware({ projectRoot }, {
    mode: 'development',
  } as Parameters<typeof createDomComponentsMiddleware>[1]);
  const res = {
    statusCode: 0,
    setHeader: jest.fn(),
    end: jest.fn(),
  };
  const next = jest.fn();
  middleware(
    {
      url: `/_expo/@dom/my dom.tsx?file=${file}`,
      headers: { host: 'localhost:8081' },
    } as unknown as ServerRequest,
    res as unknown as ServerResponse,
    next
  );
  expect(next).not.toHaveBeenCalled();
  const html: string | undefined = res.end.mock.calls[0]?.[0];
  return { statusCode: res.statusCode, bundleUrl: html?.match(/src="([^"]+)"/)?.[1] };
}

describe(createDomComponentsMiddleware, () => {
  it('resolves a file reference relative to the project root', () => {
    const relative = request('components/my%20dom.tsx');
    const absolute = request(encodeURIComponent(pathToFileURL('/app/components/my dom.tsx').href));

    expect(relative.statusCode).toBe(200);
    expect(relative.bundleUrl).toMatch(
      encodeURIComponent(encodeURI('./../../../components/my dom.tsx'))
    );
    expect(relative.bundleUrl).toBe(absolute.bundleUrl);
  });

  it('rejects a request without a file', () => {
    expect(request('').statusCode).toBe(400);
  });
});
