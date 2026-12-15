import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // CDK synth e bundling esbuild são intensivos em CPU; timeout maior evita flakiness na CI.
    testTimeout: 30_000,
  },
});
