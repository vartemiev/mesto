import { afterEach, expect, test, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useToast } from '../hooks/useToast.ts';

const HIDE_AFTER = 4500;

afterEach(() => {
  vi.useRealTimers();
});

void test('скрывает уведомление через 4,5 секунды', () => {
  vi.useFakeTimers();
  const { result } = renderHook(() => useToast());

  act(() => {
    result.current.setToast('Бронирование отменено. Время снова свободно.');
  });
  expect(result.current.toast).toBe('Бронирование отменено. Время снова свободно.');

  act(() => {
    vi.advanceTimersByTime(HIDE_AFTER - 1);
  });
  expect(result.current.toast).toBe('Бронирование отменено. Время снова свободно.');

  act(() => {
    vi.advanceTimersByTime(1);
  });
  expect(result.current.toast).toBe('');
});

void test('повторное такое же сообщение заново отсчитывает время показа', () => {
  vi.useFakeTimers();
  const { result } = renderHook(() => useToast());
  const message = 'Бронирование отменено. Время снова свободно.';

  act(() => {
    result.current.setToast(message);
  });
  act(() => {
    vi.advanceTimersByTime(HIDE_AFTER - 500);
  });

  act(() => {
    result.current.setToast(message);
  });
  act(() => {
    vi.advanceTimersByTime(HIDE_AFTER - 500);
  });
  expect(result.current.toast).toBe(message);

  act(() => {
    vi.advanceTimersByTime(500);
  });
  expect(result.current.toast).toBe('');
});
