/**
 * Test helper: prints the same URL line as analytics after a short delay.
 */
await new Promise((r) => setTimeout(r, 50));
process.stdout.write("Dashboard running at http://127.0.0.1:0/#token=fake\n");
