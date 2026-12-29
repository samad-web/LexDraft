import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { parseFilter, toQuery, writeFilter, type FilterState } from './filters';

/** The analytics filter, read from and written to the URL. */
export function useFilterState() {
  const [params, setParams] = useSearchParams();
  const key = params.toString();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const state = useMemo(() => parseFilter(params), [key]);
  const query = useMemo(() => toQuery(state), [state]);
  const setState = useCallback(
    (next: FilterState) => setParams(writeFilter(next, params), { replace: true }),
    [params, setParams],
  );
  return { state, query, setState };
}
