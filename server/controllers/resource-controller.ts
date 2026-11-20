import type { RequestHandler } from 'express';
import type { ResourceService } from '../services/resource-service.ts';

export function createResourceController(service: ResourceService) {
  const list: RequestHandler = (_req, res) => {
    res.json(service.list());
  };
  const create: RequestHandler = (req, res) => {
    res.status(201).json(service.create(req.body));
  };
  return { list, create };
}
