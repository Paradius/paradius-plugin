import { spawn } from "node:child_process";

/**
 * Detect environments that block signal delivery to our own children
 * (Cursor agent sandbox, seccomp, bubblewrap). Tests that exercise
 * signal-driven cleanup should skip when signals are filtered.
 */
let signalDeliveryBlocked = null;

export function canDeliverSignals() {
  if (signalDeliveryBlocked !== null) return !signalDeliveryBlocked;
  const probe = spawn(process.execPath, ["-e", "setTimeout(() => {}, 5000)"], {
    stdio: "ignore",
    detached: true,
  });
  try {
    probe.kill("SIGKILL");
    signalDeliveryBlocked = false;
  } catch {
    signalDeliveryBlocked = true;
  }
  probe.unref();
  return !signalDeliveryBlocked;
}
