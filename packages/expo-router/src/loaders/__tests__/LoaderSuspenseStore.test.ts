import { type LoaderEntry, LoaderSuspenseStore } from '../LoaderSuspenseStore';

describe(LoaderSuspenseStore, () => {
  it('stores a result as a settled promise and returns a pending read as it is', async () => {
    const store = new LoaderSuspenseStore();
    const error = new Error('boom');
    // The cast adds the `use()` fields; the next line sets the required one.
    const pending = new Promise<string>(() => {}) as LoaderEntry<string>;
    pending.status = 'pending';

    store.set('/data', { data: 'v1' });
    store.set('/error', { error });
    store.set('/pending', pending);

    expect(store.get('/data')).toMatchObject({ status: 'fulfilled', value: 'v1' });
    await expect(store.get('/data')).resolves.toBe('v1');
    expect(store.get('/error')).toMatchObject({ status: 'rejected', reason: error });
    await expect(store.get('/error')).rejects.toBe(error);
    expect(store.get('/pending')).toBe(pending);
    expect(store.get('/missing')).toBeUndefined();
  });

  it('seeds a key idempotently without replacing an existing entry', () => {
    const store = new LoaderSuspenseStore();
    store.seed('/p', 'seed');
    store.seed('/p', 'replacement');

    expect(store.get('/p')).toMatchObject({ status: 'fulfilled', value: 'seed' });
  });

  it('removes an entry on clear', () => {
    const store = new LoaderSuspenseStore();
    store.set('/p', { data: 'v1' });
    store.clear('/p');

    expect(store.get('/p')).toBeUndefined();
  });

  it('removes entries only after both disposal and teardown', () => {
    const store = new LoaderSuspenseStore();
    store.set('/disposed', { data: 'disposed' });
    store.set('/torn-down', { data: 'torn-down' });
    store.set('/reclaimed', { data: 'reclaimed' });

    store.dispose('/disposed');
    store.teardown('/torn-down');
    store.dispose('/reclaimed');
    store.teardown('/reclaimed');

    expect(store.get('/disposed')).toMatchObject({ status: 'fulfilled', value: 'disposed' });
    expect(store.get('/torn-down')).toMatchObject({ status: 'fulfilled', value: 'torn-down' });
    expect(store.get('/reclaimed')).toBeUndefined();
  });

  it('unmarks a disposed key when a new entry is set', () => {
    const store = new LoaderSuspenseStore();
    store.set('/p', { data: 'v1' });
    store.dispose('/p');

    store.set('/p', { data: 'v2' });
    store.teardown('/p');

    expect(store.get('/p')).toMatchObject({ status: 'fulfilled', value: 'v2' });
  });

  it('retains live entries and clears inactive entries', () => {
    const store = new LoaderSuspenseStore();
    store.set('/live', { data: 'fresh' });
    store.set('/inactive', { data: 'stale' });
    store.dispose('/inactive');

    store.retain(new Set(['/live']));

    expect(store.get('/live')).toMatchObject({ status: 'fulfilled', value: 'fresh' });
    expect(store.get('/inactive')).toBeUndefined();
    store.set('/inactive', { data: 'new' });
    store.teardown('/inactive');
    expect(store.get('/inactive')).toMatchObject({ status: 'fulfilled', value: 'new' });
  });
});
