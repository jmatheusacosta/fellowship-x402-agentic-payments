import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: ['packages/*', 'infra', 'scripts'],
    // CDK synth e bundling esbuild são intensivos em CPU; timeout maior evita flakiness na CI.
    testTimeout: 30_000,
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts', 'packages/web/src/**/*.tsx', 'infra/lib/**/*.ts'],
      // Entrypoint DOM trivial e declarações de tipos do Vite não contêm lógica de negócio testável.
      exclude: ['packages/web/src/main.tsx', 'packages/web/src/vite-env.d.ts'],
      reporter: ['text', 'lcov'],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
