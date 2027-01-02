import { LoaderSuspenseStore } from '../LoaderSuspenseStore';

describe(LoaderSuspenseStore, () => {
  it('keeps one wakeable through a refresh and writes its value before waking', async () => {
    const store = new LoaderSuspenseStore();
    const pending = store.suspend('/p');
    expect(store.suspend('/p')).toBe(pending);
    expect(store.seed('/p', 'late hydration')).toBe(false);

    store.settle('/p', { data: 'fresh' });
    expect(store.ready('/p')).toBe(pending);
    expect(store.ready('/p')).toMatchObject({ status: 'fulfilled', value: undefined });
    await pending;

    expect(store.value('/p')).toEqual({ data: 'fresh' });
    expect(store.pending('/p')).toBeUndefined();
  });

  it('clears its value and wakeable before waking released readers', async () => {
    const store = new LoaderSuspenseStore();
    store.seed('/p', 'old');
    const pending = store.suspend('/p');
    const observed = pending.then(() => {
      expect(store.value('/p')).toBeUndefined();
      expect(store.pending('/p')).toBeUndefined();
    });

    store.release('/p');
    await observed;
  });

  it('drops the released version and assigns a fresh version on recreation', () => {
    const store = new LoaderSuspenseStore();
    store.seed('/p', 'old');
    const original = store.version('/p');
    store.release('/p');
    expect(store.version('/p')).toBe(0);

    store.seed('/other', 'other');
    const other = store.version('/other');
    store.seed('/p', 'new');

    expect(other).toBeGreaterThan(original);
    expect(store.version('/p')).toBeGreaterThan(other);
  });
});
