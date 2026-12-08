import { defineConfig } from 'vitest/config';

// Only `.test.tsx` files run here: `.test.ts` belongs to the node:test runner (`npm run test:node`).
// No React plugin: esbuild compiles JSX from tsconfig's `"jsx": "react-jsx"`, and Fast Refresh
// has nothing to refresh in tests. `scripts/check-test-files.mjs` guards the split.
export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['client/**/*.test.tsx'],
    setupFiles: ['client/tests/setup.ts'],
    restoreMocks: true,
    unstubGlobals: true,
  },
});
