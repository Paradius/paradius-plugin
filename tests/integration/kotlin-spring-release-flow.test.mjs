import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const hookEntry = resolve(pluginRoot, "dist/hooks/before-shell-mutator-deny.mjs");
const customerCwd = mkdtempSync(join(tmpdir(), "paradius-kotlin-release-"));

function runHook(command, env) {
  const r = spawnSync("node", [hookEntry], {
    input: JSON.stringify({ command, cwd: customerCwd }),
    env: { PATH: process.env.PATH, ...env },
    encoding: "utf8",
  });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

test("kotlin-spring-release-manager tag, commit, and push allowed in customer cwd", async () => {
  const env = {
    PARADIUS_SUBAGENT_SESSION: "1",
    PARADIUS_SUBAGENT_ROLE: "kotlin-spring-release-manager",
    PARADIUS_DEV_REPO: "/home/x/.paradius/dev-repo",
  };
  for (const cmd of [
    "git tag v1.2.3",
    "git commit -am 'release v1.2.3'",
    "git push --follow-tags origin main",
  ]) {
    const r = runHook(cmd, env);
    assert.equal(r.status, 0, `${cmd}: stderr=${r.stderr}`);
    const out = JSON.parse(r.stdout.trim());
    assert.equal(
      out.permission,
      "allow",
      `${cmd} must be allowed in customer cwd, got ${JSON.stringify(out)}`,
    );
  }
});

test("kotlin-spring-release-manager: catastrophic still denied", async () => {
  const env = {
    PARADIUS_SUBAGENT_SESSION: "1",
    PARADIUS_SUBAGENT_ROLE: "kotlin-spring-release-manager",
    PARADIUS_DEV_REPO: "/home/x/.paradius/dev-repo",
  };
  const r = runHook("git push --force origin main", env);
  assert.equal(r.status, 0);
  const out = JSON.parse(r.stdout.trim());
  assert.equal(out.permission, "deny");
});

test("implementer subagent git push denied in customer cwd", async () => {
  const env = {
    PARADIUS_SUBAGENT_SESSION: "1",
    PARADIUS_SUBAGENT_ROLE: "implementer",
    PARADIUS_DEV_REPO: "/home/x/.paradius/dev-repo",
  };
  const r = runHook("git push origin main", env);
  assert.equal(r.status, 0);
  const out = JSON.parse(r.stdout.trim());
  assert.equal(out.permission, "deny");
});
