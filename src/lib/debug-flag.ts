/**
 * `PARADIUS_DEBUG=1` unlocks forensic log fields that are expensive/noisy for
 * steady-state operation but critical when diagnosing live-chat failures that
 * probes cannot reproduce (Cursor env shape changes, stdin contract drift,
 * prompt-delivery shape experiments).
 *
 * Accepts any truthy value except the literal strings `"0"`, `"false"`, or
 * empty. Keeps the bar low so users can flip it via `PARADIUS_DEBUG=1` or
 * `PARADIUS_DEBUG=true` without guessing the exact form.
 */
export function isParadiusDebug(env: NodeJS.ProcessEnv = process.env): boolean {
  const raw = env.PARADIUS_DEBUG?.trim().toLowerCase();
  if (!raw) return false;
  return raw !== "0" && raw !== "false" && raw !== "no";
}
