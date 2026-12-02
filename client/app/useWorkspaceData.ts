import { useCallback, useEffect, useState } from 'react';
import type { Booking, Resource } from '../../shared/types.ts';
import { api, errorMessage } from '../lib/api.ts';
import { dayBounds } from '../lib/date.ts';

export function useWorkspaceData(day: string) {
  const [data, setData] = useState<{
    resources: Resource[];
    bookings: Booking[];
    day: string | null;
    revision: number;
    error: string;
  }>({ resources: [], bookings: [], day: null, revision: -1, error: '' });
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    const [from, to] = dayBounds(day);
    Promise.all([
      api<Resource[]>('/resources?archived=all', { signal: controller.signal }),
      api<Booking[]>(`/bookings?from=${from}&to=${to}`, { signal: controller.signal }),
    ])
      .then(([resources, bookings]) => {
        if (controller.signal.aborted) return;
        setData({ resources, bookings, day, revision, error: '' });
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setData((previous) => ({ ...previous, day, revision, error: errorMessage(error) }));
        }
      });
    return () => controller.abort();
  }, [day, revision]);

  useEffect(() => {
    const onVisible = () => {
      if (!document.hidden) refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  // A different request is loading until its result arrives; no effect-triggered reset is needed.
  const loading = data.day !== day || data.revision !== revision;
  return {
    resources: data.resources,
    bookings: data.bookings,
    loading,
    error: loading ? '' : data.error,
    refresh,
  };
}
