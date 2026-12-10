import { expectTypeOf } from 'expect-type';

import { useLocalSearchParams, type UnknownOutputParams } from '../../exports';

it('defaults to the unknown URL output type', () => {
  const useParams = () => useLocalSearchParams();

  expectTypeOf<ReturnType<typeof useParams>>().toEqualTypeOf<
    Record<string, string | string[] | undefined>
  >();
  expectTypeOf<ReturnType<typeof useParams>['q']>().toEqualTypeOf<string | string[] | undefined>();
});

it('preserves required and optional properties from an explicit parameter type', () => {
  const useParams = () => useLocalSearchParams<{ id: string; tab?: string }>();

  expectTypeOf<ReturnType<typeof useParams>>().toEqualTypeOf<{ id: string; tab?: string }>();
});

it('preserves an optional property declared on an output interface', () => {
  interface SearchParams extends UnknownOutputParams {
    id?: string;
  }

  const useParams = () => useLocalSearchParams<SearchParams>();

  expectTypeOf<ReturnType<typeof useParams>>().toEqualTypeOf<SearchParams>();
  expectTypeOf<ReturnType<typeof useParams>['id']>().toEqualTypeOf<string | undefined>();
});
