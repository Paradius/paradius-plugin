import assert from "node:assert/strict";
import { test } from "node:test";
import { ensureDevRepo } from "../../dist/lib/plugin-repo.mjs";

test("ensureDevRepo returns existed-stale with stderr when pull fails", async () => {
  const called = [];
  const runGit = async (args) => {
    called.push(args.join(" "));
    if (args.includes("pull")) {
      throw new Error("fatal: could not read Username for 'https://github.com'");
    }
  };
  const { mkdir, writeFile, rm } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const repo = join(tmpdir(), `pdx-edr-${Date.now()}`);
  await mkdir(join(repo, ".git"), { recursive: true });
  await writeFile(join(repo, ".git/HEAD"), "ref: refs/heads/main");
  try {
    const result = await ensureDevRepo(
      { path: repo, upstream: "x" },
      { runGit, readOutput: async () => "" },
    );
    assert.equal(result.action, "existed-stale");
    assert.match(result.stderr ?? "", /Username/);
    assert.ok(called.some((c) => c.includes("pull --ff-only")));
  } finally {
    await rm(repo, { recursive: true, force: true });
  }
});

test("ensureDevRepo returns 'pulled' on success", async () => {
  const runGit = async () => {
    /* ok */
  };
  const { mkdir, rm } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const repo = join(tmpdir(), `pdx-edr2-${Date.now()}`);
  await mkdir(join(repo, ".git"), { recursive: true });
  try {
    const result = await ensureDevRepo(
      { path: repo, upstream: "x" },
      { runGit, readOutput: async () => "" },
    );
    assert.equal(result.action, "pulled");
  } finally {
    await rm(repo, { recursive: true, force: true });
  }
});
