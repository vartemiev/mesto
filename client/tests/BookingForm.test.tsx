import { expect, test, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { normalizeNote } from '../../shared/note.ts';
import { NOTE_MAX, ORGANIZER_MAX, TITLE_MAX } from '../../shared/types.ts';
import type { Booking, Resource } from '../../shared/types.ts';
import { inputTime } from '../lib/date.ts';
import { BookingForm } from '../features/bookings/BookingForm.tsx';
import { stubFetch } from './stub-fetch.ts';

const resources: Resource[] = [
  {
    id: 1,
    name: 'Переговорная «Север»',
    kind: 'room',
    capacity: 6,
    location: 'Этаж 3',
    description: '',
    archived: false,
  },
];

// Times are built from the current day, so the form never sees a date that has already passed.
function dayAt(hours: number, minutes = 0, dayOffset = 1): number {
  const date = new Date();
  date.setDate(date.getDate() + dayOffset);
  date.setHours(hours, minutes, 0, 0);
  return date.getTime();
}

function renderForm() {
  const onSaved = vi.fn();
  const onClose = vi.fn();
  const { container } = render(
    <BookingForm
      resources={resources}
      initial={{ resourceId: 1, start: dayAt(10) }}
      onClose={onClose}
      onSaved={onSaved}
    />,
  );
  fireEvent.change(screen.getByLabelText('Название встречи'), {
    target: { value: 'Планирование недели' },
  });
  fireEvent.change(screen.getByLabelText('Организатор'), { target: { value: 'Анна' } });
  const form = container.querySelector('form') as HTMLFormElement;
  return {
    onSaved,
    onClose,
    title: screen.getByLabelText('Название встречи'),
    organizer: screen.getByLabelText('Организатор'),
    note: screen.getByLabelText('Заметка'),
    start: screen.getByLabelText('Начало'),
    end: screen.getByLabelText('Окончание'),
    button: screen.getByRole('button', { name: /Забронировать/ }),
    // Submitting the form itself keeps the test on the component's own validation
    // instead of the browser constraints that jsdom applies to a button click.
    submit: () => fireEvent.submit(form),
  };
}

const alert = () => screen.findByRole('alert');

void test('не принимает название и организатора из одних пробелов', async () => {
  const calls = stubFetch(() => ({}));
  const form = renderForm();
  fireEvent.change(form.title, { target: { value: '   ' } });
  form.submit();
  expect(await alert()).toHaveTextContent(`Название встречи: от 1 до ${TITLE_MAX} символов.`);

  fireEvent.change(form.title, { target: { value: 'Планирование недели' } });
  fireEvent.change(form.organizer, { target: { value: ' \t ' } });
  form.submit();
  expect(await alert()).toHaveTextContent(`Организатор: от 1 до ${ORGANIZER_MAX} символов.`);
  expect(calls).toHaveLength(0);
});

void test('не отправляет бронирование на прошедшее время', async () => {
  const calls = stubFetch(() => ({}));
  const form = renderForm();
  fireEvent.change(form.start, { target: { value: inputTime(dayAt(10, 0, -1)) } });
  form.submit();
  expect(await alert()).toHaveTextContent('Выберите время в будущем.');
  expect(calls).toHaveLength(0);
});

void test('требует шаг в 15 минут', async () => {
  const calls = stubFetch(() => ({}));
  const form = renderForm();
  fireEvent.change(form.start, { target: { value: inputTime(dayAt(10, 7)) } });
  form.submit();
  expect(await alert()).toHaveTextContent('Выберите время с шагом 15 минут.');
  expect(calls).toHaveLength(0);
});

void test('не разрешает интервал длиннее 12 часов', async () => {
  const calls = stubFetch(() => ({}));
  const form = renderForm();
  fireEvent.change(form.end, { target: { value: inputTime(dayAt(23)) } });
  form.submit();
  expect(await alert()).toHaveTextContent('Длительность бронирования — от 15 минут до 12 часов.');
  expect(calls).toHaveLength(0);
});

void test(`не разрешает заметку длиннее ${NOTE_MAX} символов`, async () => {
  const calls = stubFetch(() => ({}));
  const form = renderForm();
  fireEvent.change(form.note, {
    target: { value: 'я'.repeat(NOTE_MAX + 1) },
  });
  expect(form.button).toBeDisabled();
  form.submit();
  expect(await alert()).toHaveTextContent(`Заметка: не более ${NOTE_MAX} символов.`);
  expect(calls).toHaveLength(0);
});

void test('считает длину заметки так же, как сервер', async () => {
  const calls = stubFetch(() => ({ status: 201, body: {} }));
  const form = renderForm();
  // Управляющие символы и обрамляющие пробелы сервер убирает до проверки длины,
  // поэтому такая заметка укладывается в лимит и форма не должна её блокировать.
  const note = `  \u0007${'я'.repeat(NOTE_MAX)}\r\n  `;
  fireEvent.change(form.note, { target: { value: note } });
  expect(form.button).not.toBeDisabled();
  expect(screen.getByText('осталось 0')).toBeInTheDocument();
  form.submit();

  // Нормализацию делает сервер, клиент лишь не мешает отправке.
  await waitFor(() => expect(calls).toHaveLength(1));
  expect(normalizeNote(String(calls[0].body?.note))).toBe('я'.repeat(NOTE_MAX));
});

void test('отправляет одиночное бронирование со всеми полями', async () => {
  const booking: Partial<Booking> = { id: 7, resourceId: 1, title: 'Планирование недели' };
  const calls = stubFetch(() => ({ status: 201, body: booking }));
  const form = renderForm();
  fireEvent.change(form.note, { target: { value: 'Нужен проектор' } });
  form.submit();

  await waitFor(() => expect(form.onSaved).toHaveBeenCalledWith([booking]));
  expect(calls).toHaveLength(1);
  expect(calls[0].url).toBe('/api/bookings');
  expect(calls[0].method).toBe('POST');
  expect(calls[0].body).toMatchObject({
    resourceId: 1,
    title: 'Планирование недели',
    organizer: 'Анна',
    note: 'Нужен проектор',
    start: dayAt(10),
    end: dayAt(11),
  });
});

void test('серия уходит на отдельный эндпоинт вместе с количеством встреч', async () => {
  const calls = stubFetch(() => ({ status: 201, body: [] }));
  const form = renderForm();
  fireEvent.click(screen.getByLabelText('Повторять каждую неделю'));
  fireEvent.change(screen.getByLabelText('Количество встреч'), { target: { value: '3' } });
  form.submit();

  await waitFor(() => expect(calls).toHaveLength(1));
  expect(calls[0].url).toBe('/api/bookings/series');
  expect(calls[0].body).toMatchObject({ count: 3, start: dayAt(10), end: dayAt(11) });
});

void test('количество встреч вне допустимого диапазона не уходит на сервер', async () => {
  const calls = stubFetch(() => ({}));
  const form = renderForm();
  fireEvent.click(screen.getByLabelText('Повторять каждую неделю'));
  fireEvent.change(screen.getByLabelText('Количество встреч'), { target: { value: '9' } });
  form.submit();
  expect(await alert()).toHaveTextContent('Количество встреч в серии — от 2 до 8.');
  expect(calls).toHaveLength(0);
});

void test('показывает сообщение сервера при конфликте', async () => {
  stubFetch(() => ({ status: 409, body: { error: 'Это время уже занято.' } }));
  const form = renderForm();
  form.submit();
  expect(await alert()).toHaveTextContent('Это время уже занято.');
  expect(form.onSaved).not.toHaveBeenCalled();
});
