import { Router } from 'express';
import { createBookingController } from '../controllers/booking-controller.ts';
import { createResourceController } from '../controllers/resource-controller.ts';
import type { Services } from '../container.ts';
import { AppError } from '../errors.ts';

export function createApiRouter(services: Services) {
  const router = Router();
  const resources = createResourceController(services.resources);
  const bookings = createBookingController(services.bookings);
  router.get('/resources', resources.list);
  router.post('/resources', resources.create);
  router.patch('/resources/:id', resources.archive);
  router.get('/bookings', bookings.list);
  router.post('/bookings', bookings.create);
  router.post('/bookings/series', bookings.series);
  router.patch('/bookings/:id', bookings.updateNote);
  router.delete('/bookings/:id', bookings.cancel);
  router.use((_req, _res, next) => next(new AppError('notFound', 'API-маршрут не найден.')));
  return router;
}
