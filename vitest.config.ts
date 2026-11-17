import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Planner templates are copied into tests/ before execution by the verifier.
    // Keep every default exclusion and collect the executable copies, including holdouts.
    exclude: [...configDefaults.exclude, 'harness/task-tests/**'],
  },
});
