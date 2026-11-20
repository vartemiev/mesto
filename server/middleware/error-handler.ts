import type { ErrorRequestHandler } from 'express';
import { AppError } from '../errors.ts';

const statuses = { validation: 400, notFound: 404, conflict: 409 } as const;

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof AppError) {
    res.status(statuses[error.code]).json({ error: error.message });
  } else if (error?.type === 'entity.parse.failed' || error?.type === 'entity.too.large') {
    res.status(error.status).json({ error: 'Некорректный JSON или слишком большой запрос.' });
  } else {
    console.error(error);
    res.status(500).json({ error: 'Не удалось выполнить запрос. Попробуйте ещё раз.' });
  }
};
