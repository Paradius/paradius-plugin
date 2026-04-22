/**
 * Test harness: isolate NDJSON from production `.cursor-session/logs/`.
 * See `log-scope-isolation.test.mjs` and `resolveLogScope` in `src/lib/logger.ts`.
 */
process.env.PARADIUS_LOG_SCOPE = "test";
