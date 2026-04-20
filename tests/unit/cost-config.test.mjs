import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { DEFAULT_COST_CONFIG, readCostConfig } from "../../dist/lib/cost-config.mjs";

test("returns defaults when file absent", async () => {
  const cwd = join(tmpdir(), `pdx-cc-${Date.now()}`);
  await mkdir(cwd, { recursive: true });
  const c = await readCostConfig(cwd);
  assert.equal(c.human_hours_per_subtask, DEFAULT_COST_CONFIG.human_hours_per_subtask);
  assert.equal(c.human_rate_usd_per_hour, DEFAULT_COST_CONFIG.human_rate_usd_per_hour);
  await rm(cwd, { recursive: true });
});

test("merges overrides from .paradius-cost-config.json", async () => {
  const cwd = join(tmpdir(), `pdx-cc2-${Date.now()}`);
  await mkdir(cwd, { recursive: true });
  await writeFile(
    join(cwd, ".paradius-cost-config.json"),
    JSON.stringify({
      human_hours_per_subtask: 2.0,
      human_rate_usd_per_hour: 100,
    }),
  );
  const c = await readCostConfig(cwd);
  assert.equal(c.human_hours_per_subtask, 2.0);
  assert.equal(c.human_rate_usd_per_hour, 100);
  await rm(cwd, { recursive: true });
});
