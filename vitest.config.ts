import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    passWithNoTests: true,
    projects: ['packages/*', 'infra'],
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts', 'infra/lib/**/*.ts'],
      reporter: ['text', 'lcov'],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
