import type { RequestHandler } from 'express';
import type { BookingService } from '../services/booking-service.ts';

// Путь `:id` — только десятичные цифры; остальное становится NaN и отклоняется сервисом как 400.
function routeId(param: string): number {
  return /^\d+$/.test(param) ? Number(param) : NaN;
}

export function createBookingController(service: BookingService) {
  const list: RequestHandler = (req, res) => {
    res.json(service.list(req.query));
  };
  const create: RequestHandler = (req, res) => {
    res.status(201).json(service.create(req.body));
  };
  const series: RequestHandler = (req, res) => {
    res.status(201).json(service.createSeries(req.body));
  };
  const cancel: RequestHandler<{ id: string }> = (req, res) => {
    service.cancel(routeId(req.params.id));
    res.status(204).end();
  };
  const updateNote: RequestHandler<{ id: string }> = (req, res) => {
    res.json(service.updateNote(routeId(req.params.id), req.body));
  };
  return { list, create, series, cancel, updateNote };
}
