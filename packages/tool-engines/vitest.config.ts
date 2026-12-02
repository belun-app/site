import { defineConfig } from "vitest/config";

// Kept deliberately light, so the tests can run on a busy machine: at most
// two worker threads and no coverage instrumentation unless asked for
// (`pnpm test:coverage`).
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    pool: "threads",
    poolOptions: { threads: { maxThreads: 2, minThreads: 1 } },
    // The engines are pure, so test files can share a worker without a fresh
    // module graph each time. With isolation on, worker set-up took ~85% of
    // the run (66 s of 82 s for ~170 files). Mocks, stubbed globals and env
    // vars are restored automatically so that nothing leaks between files;
    // tests that use fake timers must call vi.useRealTimers() in afterEach.
    isolate: false,
    restoreMocks: true,
    unstubGlobals: true,
    unstubEnvs: true,
    watch: false,
    // 30 s, not 5 s: on a loaded machine two heavy tests (65,535-file zip,
    // vinculum round-trip) took longer than 5 s. A real hang still fails.
    testTimeout: Number(process.env.VITEST_TEST_TIMEOUT) || 30_000,
  },
});
