import type { RequestHandler } from 'express';
import type { ResourceService } from '../services/resource-service.ts';
import { pathId } from './path-id.ts';

export function createResourceController(service: ResourceService) {
  const list: RequestHandler = (req, res) => {
    res.json(service.list(req.query));
  };
  const create: RequestHandler = (req, res) => {
    res.status(201).json(service.create(req.body));
  };
  const archive: RequestHandler<{ id: string }> = (req, res) => {
    res.json(service.setArchived(pathId(req.params.id), req.body));
  };
  return { list, create, archive };
}
