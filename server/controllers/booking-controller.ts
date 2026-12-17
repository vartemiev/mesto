import type { RequestHandler } from 'express';
import type { BookingService } from '../services/booking-service.ts';
import { pathId } from './path-id.ts';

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
  const updateNote: RequestHandler<{ id: string }> = (req, res) => {
    res.json(service.updateNote(pathId(req.params.id), req.body));
  };
  const cancel: RequestHandler<{ id: string }> = (req, res) => {
    service.cancel(pathId(req.params.id));
    res.status(204).end();
  };
  return { list, create, series, updateNote, cancel };
}
