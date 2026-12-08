// Тестовые файлы делятся между двумя раннерами по расширению (см. CLAUDE.md, раздел Tests).
// Файл, не попавший ни в один glob, молча не запускается, и `npm test` остаётся зелёным.
// Этот скрипт падает на таких файлах, чтобы соглашение проверялось, а не только описывалось.
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative, sep } from 'node:path';
import process from 'node:process';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SKIP = new Set(['node_modules', 'dist', 'data', '.git']);
const IS_TEST = /\.test\.[cm]?[jt]sx?$/;

// `npm run test:node` и `include` из vitest.config.ts.
const RUNNERS = [
  { name: 'node:test', pattern: /^(server|client)\/tests\/[^/]+\.test\.ts$/ },
  { name: 'vitest', pattern: /^client\/.+\.test\.tsx$/ },
];

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || SKIP.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (IS_TEST.test(entry.name)) yield relative(ROOT, path).split(sep).join('/');
  }
}

const orphans = [...walk(ROOT)].filter((file) =>
  RUNNERS.every(({ pattern }) => !pattern.test(file)),
);

if (orphans.length) {
  console.error('Эти тестовые файлы не запускает ни один раннер:');
  for (const file of orphans) console.error(`  ${file}`);
  console.error(
    '\nПоложите тест без DOM в server/tests/ или client/tests/ с расширением .test.ts,' +
      '\nа тест с DOM — внутрь client/ с расширением .test.tsx.',
  );
  process.exit(1);
}
