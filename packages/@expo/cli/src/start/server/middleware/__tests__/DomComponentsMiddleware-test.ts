import { createDomComponentsMiddleware } from '../DomComponentsMiddleware';
import type { ServerRequest, ServerResponse } from '../server.types';

jest.mock('resolve-from', () =>
  jest.fn((fromDirectory: string, moduleId: string) =>
    require('path').join(fromDirectory, 'node_modules', moduleId)
  )
);

const projectRoot = '/repo/app';

function request(
  file: string,
  {
    url = `/_expo/@dom/my%20dom.tsx?file=${file}`,
    method = 'GET',
    host = 'localhost:8081',
    serverRoot,
  }: {
    url?: string;
    method?: string;
    host?: string;
    serverRoot?: string;
  } = {}
) {
  const middleware = createDomComponentsMiddleware({ projectRoot, serverRoot }, {
    mode: 'development',
  } as Parameters<typeof createDomComponentsMiddleware>[1]);
  const res = {
    statusCode: 0,
    statusMessage: undefined as string | undefined,
    setHeader: jest.fn(),
    end: jest.fn(),
  };
  const next = jest.fn();
  middleware(
    {
      method,
      url,
      headers: { host },
    } as unknown as ServerRequest,
    res as unknown as ServerResponse,
    next
  );
  const html: string | undefined = res.end.mock.calls[0]?.[0];
  return {
    statusCode: res.statusCode,
    statusMessage: res.statusMessage,
    nextCalled: next.mock.calls.length > 0,
    html,
    bundleUrl: html?.match(/src="([^"]+)"/)?.[1],
  };
}

describe(createDomComponentsMiddleware, () => {
  it('resolves project-relative references with a root-relative script URL', () => {
    const res = request('./components/my%20dom.tsx', { host: 'evil.example' });
    expect(res.nextCalled).toBe(false);
    expect(res.statusCode).toBe(200);
    expect(res.bundleUrl).toMatch(/^\/node_modules\/expo\/dom\/entry\.bundle\?/);
    expect(res.bundleUrl).not.toContain('evil.example');
    expect(res.bundleUrl).toContain(
      encodeURIComponent(encodeURI('./../../../components/my dom.tsx'))
    );
  });

  it('allows relative references within serverRoot and rejects paths outside', () => {
    expect(request('./../shared/my%20dom.tsx').statusCode).toBe(403);
    expect(request('/etc/passwd').statusCode).toBe(403);

    const inServerRoot = request('./../shared/my%20dom.tsx', { serverRoot: '/repo' });
    expect(inServerRoot.statusCode).toBe(200);
    expect(inServerRoot.bundleUrl).toContain(
      encodeURIComponent(encodeURI('./../../../../shared/my dom.tsx'))
    );
  });

  it('escapes HTML in the title', () => {
    const res = request(encodeURIComponent('./components/<img onerror="alert(1)">.tsx'));
    expect(res.statusCode).toBe(200);
    expect(res.html).not.toContain('<img onerror="alert(1)">');
    expect(res.html).toContain('<title>&lt;img onerror=&quot;alert(1)&quot;&gt;.tsx</title>');
  });

  it('rejects missing file without reflecting input into statusMessage', () => {
    const res = request('');
    expect(res.statusCode).toBe(400);
    expect(res.statusMessage).toBeUndefined();
  });

  it('ignores non-GET/HEAD requests and unrelated pathname prefixes', () => {
    expect(request('./components/dom.tsx', { method: 'POST' }).nextCalled).toBe(true);
    expect(request('./components/dom.tsx', { url: '/_expo/@domfoo?file=./a.tsx' }).nextCalled).toBe(
      true
    );
  });
});
