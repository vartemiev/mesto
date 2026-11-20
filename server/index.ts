import express from 'express';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.ts';
import { createServices } from './container.ts';
import { openDatabase } from './database/connection.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const dbPath = resolve(root, process.env.MESTO_DB || 'data/mesto.sqlite');
mkdirSync(dirname(dbPath), { recursive: true });
const db = openDatabase(dbPath);
const app = createApp(createServices(db));
const production = process.argv.includes('--production');
const port = Number(process.env.PORT || 3000);

if (production) {
  app.use(express.static(resolve(root, 'dist')));
  app.get('/{*path}', (_req, res) => res.sendFile(resolve(root, 'dist/index.html')));
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({ root, server: { middlewareMode: true } });
  app.use(vite.middlewares);
}

const server = app.listen(port, '127.0.0.1', () => {
  console.log(`Место → http://localhost:${port}${production ? '' : ' (разработка)'}`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
