import { vol } from 'memfs';

import { readDevServerInfo, removeDevServerInfo, writeDevServerInfo } from '../devServerInfo';

beforeEach(() => {
  jest.restoreAllMocks();
  vol.reset();
  vol.fromJSON({}, '/project');
});

test('keeps the record that another dev server wrote', () => {
  writeDevServerInfo('/project', { url: 'http://localhost:8081', pid: process.pid });
  writeDevServerInfo('/project', { url: 'http://localhost:8082', pid: process.pid });

  removeDevServerInfo('/project', 'http://localhost:8081');
  expect(readDevServerInfo('/project')).toEqual({ url: 'http://localhost:8082', pid: process.pid });

  removeDevServerInfo('/project', 'http://localhost:8082');
  expect(readDevServerInfo('/project')).toBeNull();
});

test('ignores the record of a dev server that is gone', () => {
  writeDevServerInfo('/project', { url: 'http://localhost:8081', pid: process.pid });
  jest.spyOn(process, 'kill').mockImplementation(() => {
    throw Object.assign(new Error('kill ESRCH'), { code: 'ESRCH' });
  });

  expect(readDevServerInfo('/project')).toBeNull();
});
