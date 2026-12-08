import { expect, test } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { Booking, Resource } from '../../shared/types.ts';
import { dayBounds } from '../lib/date.ts';
import { useWorkspaceData } from '../app/useWorkspaceData.ts';
import { stubFetch } from './stub-fetch.ts';
import type { ApiReply } from './stub-fetch.ts';

const resource: Partial<Resource> = { id: 1, name: 'Переговорная «Север»' };
const booking: Partial<Booking> = { id: 7, resourceId: 1, title: 'Планирование недели' };

const byPath =
  (resources: unknown, bookings: unknown) =>
  (url: string): ApiReply => ({
    body: url.startsWith('/api/resources') ? resources : bookings,
  });

void test('запрашивает ресурсы и брони за границы выбранного дня', async () => {
  const calls = stubFetch(byPath([resource], [booking]));
  const { result } = renderHook(() => useWorkspaceData('2030-02-03'));

  expect(result.current.loading).toBe(true);
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.resources).toEqual([resource]);
  expect(result.current.bookings).toEqual([booking]);
  expect(result.current.error).toBe('');

  const [from, to] = dayBounds('2030-02-03');
  expect(calls.map((call) => call.url)).toEqual([
    '/api/resources?archived=all',
    `/api/bookings?from=${from}&to=${to}`,
  ]);
});

void test('смена дня заново запрашивает данные и держит loading до ответа', async () => {
  const calls = stubFetch(byPath([], []));
  const { result, rerender } = renderHook(({ day }) => useWorkspaceData(day), {
    initialProps: { day: '2030-02-03' },
  });
  await waitFor(() => expect(result.current.loading).toBe(false));

  rerender({ day: '2030-02-04' });
  expect(result.current.loading).toBe(true);
  await waitFor(() => expect(result.current.loading).toBe(false));

  const [from] = dayBounds('2030-02-04');
  expect(calls).toHaveLength(4);
  expect(calls[3].url).toContain(`from=${from}`);
});

void test('refresh перезапрашивает тот же день', async () => {
  const calls = stubFetch(byPath([], []));
  const { result } = renderHook(() => useWorkspaceData('2030-02-03'));
  await waitFor(() => expect(result.current.loading).toBe(false));

  act(() => result.current.refresh());
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(calls).toHaveLength(4);
});

void test('возвращает сообщение сервера и не показывает его во время загрузки', async () => {
  stubFetch(() => ({ status: 500, body: { error: 'База данных недоступна.' } }));
  const { result } = renderHook(() => useWorkspaceData('2030-02-03'));

  expect(result.current.error).toBe('');
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.error).toBe('База данных недоступна.');
  expect(result.current.resources).toEqual([]);
});

void test('обновляет данные, когда вкладка снова становится видимой', async () => {
  const calls = stubFetch(byPath([], []));
  const { result } = renderHook(() => useWorkspaceData('2030-02-03'));
  await waitFor(() => expect(result.current.loading).toBe(false));

  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await waitFor(() => expect(calls).toHaveLength(4));
});
