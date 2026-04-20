/**
 * Test helper: stays alive until SIGTERM, then exits 0.
 */
process.on("SIGTERM", () => {
  process.exit(0);
});
setInterval(() => {}, 60_000);
