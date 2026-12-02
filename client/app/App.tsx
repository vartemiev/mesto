import { useMemo, useState } from 'react';
import type { Booking } from '../../shared/types.ts';
import type { ResourceFilter, View } from './types.ts';
import { useWorkspaceData } from './useWorkspaceData.ts';
import { WorkspacePanel } from './WorkspacePanel.tsx';
import { Sidebar } from '../components/layout/Sidebar.tsx';
import { Topbar } from '../components/layout/Topbar.tsx';
import { PageHeading } from '../components/layout/PageHeading.tsx';
import { PageFooter } from '../components/layout/PageFooter.tsx';
import { Toast } from '../components/ui/Toast.tsx';
import { BookingForm } from '../features/bookings/BookingForm.tsx';
import { BookingDetails } from '../features/bookings/BookingDetails.tsx';
import { BookingList } from '../features/bookings/BookingList.tsx';
import { ResourceForm } from '../features/resources/ResourceForm.tsx';
import { ScheduleStats } from '../features/schedule/ScheduleStats.tsx';
import { useNow } from '../hooks/useNow.ts';
import { useToast } from '../hooks/useToast.ts';
import { dateKey, dayBounds, nextSlot } from '../lib/date.ts';

export function App() {
  const [view, setView] = useState<View>('schedule');
  const [day, setDay] = useState(() => dateKey());
  const [filter, setFilter] = useState<ResourceFilter>('all');
  const [query, setQuery] = useState('');
  const [bookingForm, setBookingForm] = useState<{ resourceId?: number; start: number } | null>(
    null,
  );
  const [resourceForm, setResourceForm] = useState(false);
  const [selected, setSelected] = useState<Booking | null>(null);
  const { resources, bookings, loading, error, refresh } = useWorkspaceData(day);
  const now = useNow();
  const { toast, setToast } = useToast();

  const visibleResources = useMemo(
    () =>
      resources.filter(
        (resource) =>
          (filter === 'all' || resource.kind === filter) &&
          `${resource.name} ${resource.location}`
            .toLocaleLowerCase('ru-RU')
            .includes(query.trim().toLocaleLowerCase('ru-RU')),
      ),
    [resources, filter, query],
  );
  const visibleBookings = bookings.filter((booking) =>
    visibleResources.some((resource) => resource.id === booking.resourceId),
  );
  const isToday = day === dateKey(now);
  const [, to] = dayBounds(day);

  function openBooking(resourceId?: number, start?: number) {
    const morning = new Date(`${day}T09:00`).getTime();
    setBookingForm({ resourceId, start: start ?? (isToday || to <= now ? nextSlot() : morning) });
  }

  function saved(created: Booking[]) {
    setBookingForm(null);
    setDay(dateKey(created[0].start));
    setView('schedule');
    setQuery('');
    setFilter('all');
    refresh();
    setToast(
      created.length > 1
        ? `Создано бронирований: ${created.length}`
        : 'Готово! Время забронировано.',
    );
  }

  return (
    <div className="app-shell">
      <Sidebar view={view} resourceCount={resources.length} onViewChange={setView} />
      <div className="main-shell">
        <Topbar view={view} />
        <main>
          <PageHeading
            view={view}
            disabled={loading || (view === 'schedule' && !resources.length)}
            onAction={() => (view === 'schedule' ? openBooking() : setResourceForm(true))}
          />
          {view === 'schedule' && (
            <ScheduleStats
              day={day}
              now={now}
              resources={resources}
              bookings={bookings}
              loading={loading}
            />
          )}
          <WorkspacePanel
            view={view}
            day={day}
            filter={filter}
            query={query}
            visibleResources={visibleResources}
            visibleBookings={visibleBookings}
            loading={loading}
            error={error}
            now={now}
            onDayChange={setDay}
            onFilterChange={setFilter}
            onQueryChange={setQuery}
            onRefresh={refresh}
            onCreate={openBooking}
            onSelect={setSelected}
          />
          {view === 'schedule' && !loading && !error && (
            <BookingList
              day={day}
              resources={resources}
              visibleResources={visibleResources}
              visibleBookings={visibleBookings}
              now={now}
              onCreate={openBooking}
              onSelect={setSelected}
            />
          )}
          <PageFooter />
        </main>
      </div>

      {bookingForm && (
        <BookingForm
          resources={resources}
          initial={bookingForm}
          onClose={() => setBookingForm(null)}
          onSaved={saved}
        />
      )}
      {resourceForm && (
        <ResourceForm
          onClose={() => setResourceForm(false)}
          onSaved={() => {
            setResourceForm(false);
            refresh();
            setFilter('all');
            setQuery('');
            setToast('Новый ресурс добавлен в пространство.');
          }}
        />
      )}
      {selected && (
        <BookingDetails
          booking={selected}
          now={now}
          resource={resources.find((item) => item.id === selected.resourceId)}
          onClose={() => setSelected(null)}
          onCancelled={() => {
            setSelected(null);
            refresh();
            setToast('Бронирование отменено. Время снова свободно.');
          }}
        />
      )}
      {toast && <Toast message={toast} onClose={() => setToast('')} />}
    </div>
  );
}
