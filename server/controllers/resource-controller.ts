import type { RequestHandler } from 'express';
import type { ResourceService } from '../services/resource-service.ts';

export function createResourceController(service: ResourceService) {
  const list: RequestHandler = (req, res) => {
    res.json(service.list(req.query));
  };
  const create: RequestHandler = (req, res) => {
    res.status(201).json(service.create(req.body));
  };
  const archive: RequestHandler<{ id: string }> = (req, res) => {
    res.json(
      service.setArchived(/^\d+$/.test(req.params.id) ? Number(req.params.id) : NaN, req.body),
    );
  };
  return { list, create, archive };
}
