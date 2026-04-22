import assert from "node:assert/strict";
import { test } from "node:test";
import { ROLES_TABLE } from "../../dist/config/roles/data.mjs";

test("executors have no max_dispatches_per_session", () => {
  for (const [name, cfg] of Object.entries(ROLES_TABLE)) {
    if (cfg.tier !== "executor") continue;
    assert.equal(
      cfg.max_dispatches_per_session,
      undefined,
      `executor ${name} carries max_dispatches_per_session (misleading — executors cannot nested-dispatch)`,
    );
  }
});

test("executors do not carry 'paradius' or 'paradius?' in mcps", () => {
  // plugin-implementer intentionally carries paradius to call paradius_session_complete
  // and read its own dispatch context; it is the sole executor exemption.
  const PARADIUS_MCP_ALLOWED = new Set(["plugin-implementer"]);
  for (const [name, cfg] of Object.entries(ROLES_TABLE)) {
    if (cfg.tier !== "executor") continue;
    if (PARADIUS_MCP_ALLOWED.has(name)) continue;
    const offenders = (cfg.mcps ?? []).filter((m) => m === "paradius" || m === "paradius?");
    assert.deepEqual(
      offenders,
      [],
      `executor ${name} lists ${offenders} — executors cannot dispatch`,
    );
  }
});
