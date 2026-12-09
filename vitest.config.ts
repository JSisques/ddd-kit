import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.spec.ts'],
    // 0.0.0 ships no building blocks yet; drop this once the first spec lands.
    passWithNoTests: true,
  },
});
