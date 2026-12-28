import { expectTypeOf } from 'expect-type';

import { useGlobalSearchParams, type UnknownOutputParams } from '../../exports';

it('defaults unknown parameter keys to the output value union', () => {
  const useParams = () => useGlobalSearchParams();

  expectTypeOf<ReturnType<typeof useParams>>().toEqualTypeOf<
    Record<string, string | string[] | undefined>
  >();
});

it('preserves required and optional literal keys from an explicit parameter type', () => {
  const useParams = () => useGlobalSearchParams<{ a: string; tab?: 'overview' | 'activity' }>();

  expectTypeOf<ReturnType<typeof useParams>>().toEqualTypeOf<{
    a: string;
    tab?: 'overview' | 'activity';
  }>();
});

it('preserves an optional property declared on an output interface', () => {
  interface SearchParams extends UnknownOutputParams {
    id?: string;
  }

  const useParams = () => useGlobalSearchParams<SearchParams>();

  expectTypeOf<ReturnType<typeof useParams>>().toEqualTypeOf<SearchParams>();
  expectTypeOf<ReturnType<typeof useParams>['id']>().toEqualTypeOf<string | undefined>();
});

it('rejects a function-valued parameter type', () => {
  expectTypeOf(function useParams() {
    // @ts-expect-error Search parameter values cannot be functions.
    return useGlobalSearchParams<{ callback: () => void }>();
  }).toBeFunction();
});

it('falls back to unknown output parameters for a route without generated types', () => {
  const useParams = () => useGlobalSearchParams<'/x'>();

  expectTypeOf<ReturnType<typeof useParams>>().toEqualTypeOf<UnknownOutputParams>();
});
