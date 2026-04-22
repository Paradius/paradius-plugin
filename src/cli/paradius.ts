import { recoverCli } from "./recover-cmd.js";

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const cmd = argv[0];
  if (cmd === "recover") {
    await recoverCli(argv.slice(1));
    return;
  }
  if (cmd === "metrics") {
    const { metricsMain } = await import("./metrics-cmd.js");
    await metricsMain(argv.slice(1));
    return;
  }
  if (cmd === "analytics") {
    const { analyticsMain } = await import("./analytics-cmd.js");
    process.exitCode = await analyticsMain(argv.slice(1), process.env);
    return;
  }
  if (cmd === "cost-report") {
    const { costReportMain } = await import("./cost-report-cmd.js");
    process.exitCode = await costReportMain(argv.slice(1));
    return;
  }
  if (cmd === "models") {
    const { modelsMain } = await import("./models-cmd.js");
    process.exitCode = await modelsMain(argv.slice(1));
    return;
  }
  process.stderr.write(
    "paradius: usage: paradius recover <sessionId> | paradius metrics … | paradius analytics … | paradius cost-report … | paradius models [--json]\n",
  );
  process.exitCode = 1;
}

void main();
