import type { ChildProcessWithoutNullStreams } from "node:child_process";

const spawnedChildren = new Set<ChildProcessWithoutNullStreams>();

export function trackChild(child: ChildProcessWithoutNullStreams): void {
  spawnedChildren.add(child);
  child.once("exit", () => {
    spawnedChildren.delete(child);
  });
}

export function killAllSpawned(signal: NodeJS.Signals = "SIGTERM"): void {
  for (const child of spawnedChildren) {
    try {
      if (child.pid == null) continue;
      if (process.platform === "win32") {
        child.kill(signal);
      } else {
        process.kill(-child.pid, signal);
      }
    } catch {
      /* ignore */
    }
  }
}

/**
 * Installs SIGTERM/SIGINT(/SIGHUP on POSIX) handlers that gracefully kill any tracked children
 * before the current process exits. Used by the MCP server and by the integration test harness.
 * Idempotent: calling twice installs the handlers once per signal (Node's default behavior).
 * Returns a teardown fn useful in tests that want to avoid keeping the process alive.
 */
export function installCleanupSignals(
  opts: { sigkillAfterMs?: number; onExit?: () => void } = {},
): () => void {
  const sigkillAfterMs = opts.sigkillAfterMs ?? 500;
  const signals: NodeJS.Signals[] =
    process.platform === "win32" ? ["SIGTERM", "SIGINT"] : ["SIGTERM", "SIGINT", "SIGHUP"];
  const onSignal = (): void => {
    killAllSpawned("SIGTERM");
    setTimeout(() => {
      killAllSpawned("SIGKILL");
    }, sigkillAfterMs).unref?.();
    opts.onExit?.();
    process.exit(0);
  };
  const onBeforeExit = (): void => {
    killAllSpawned("SIGTERM");
  };
  for (const sig of signals) process.on(sig, onSignal);
  process.on("beforeExit", onBeforeExit);
  return () => {
    for (const sig of signals) process.off(sig, onSignal);
    process.off("beforeExit", onBeforeExit);
  };
}
