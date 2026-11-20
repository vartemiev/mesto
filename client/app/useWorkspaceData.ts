import { useCallback, useEffect, useState } from 'react';
import type { Booking, Resource } from '../../shared/types.ts';
import { api, errorMessage } from '../lib/api.ts';
import { dayBounds } from '../lib/date.ts';

export function useWorkspaceData(day: string) {
  const [resources, setResources] = useState<Resource[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    const [from, to] = dayBounds(day);
    setLoading(true);
    setError('');
    Promise.all([
      api<Resource[]>('/resources', { signal: controller.signal }),
      api<Booking[]>(`/bookings?from=${from}&to=${to}`, { signal: controller.signal }),
    ])
      .then(([resources, bookings]) => {
        if (controller.signal.aborted) return;
        setResources(resources);
        setBookings(bookings);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(errorMessage(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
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

  return { resources, bookings, loading, error, refresh };
}
