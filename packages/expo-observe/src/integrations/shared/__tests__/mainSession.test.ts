const mockGetMainSession = jest.fn();

jest.mock('../../../app-metrics', () => ({
  __esModule: true,
  default: { getMainSession: () => mockGetMainSession() },
}));

const staleError = new Error(
  'Cannot return shared object: its JavaScript instance is no longer available.'
);

function loadGetMainSession(): typeof import('../mainSession').getMainSession {
  let getMainSession!: typeof import('../mainSession').getMainSession;
  jest.isolateModules(() => {
    ({ getMainSession } = require('../mainSession'));
  });
  return getMainSession;
}

let warnSpy: jest.SpyInstance;

beforeEach(() => {
  mockGetMainSession.mockReset();
  warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  warnSpy.mockRestore();
});

describe('getMainSession', () => {
  it('returns the main session from app-metrics', () => {
    const session = { id: 'session-1' };
    mockGetMainSession.mockReturnValue(session);

    expect(loadGetMainSession()()).toBe(session);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('asks app-metrics on every call', () => {
    const getMainSession = loadGetMainSession();
    mockGetMainSession.mockReturnValue({ id: 'session-1' });

    getMainSession();
    getMainSession();

    expect(mockGetMainSession).toHaveBeenCalledTimes(2);
  });

  it('returns null instead of throwing when no session was read yet', () => {
    mockGetMainSession.mockImplementation(() => {
      throw staleError;
    });

    expect(loadGetMainSession()()).toBeNull();
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it('returns the session it already holds when app-metrics throws', () => {
    const getMainSession = loadGetMainSession();
    const session = { id: 'session-1' };
    mockGetMainSession.mockReturnValueOnce(session).mockImplementationOnce(() => {
      throw staleError;
    });

    expect(getMainSession()).toBe(session);
    expect(getMainSession()).toBe(session);
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });
});
