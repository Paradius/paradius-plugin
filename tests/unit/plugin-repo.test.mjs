import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  detectWorkspaceCheckout,
  ensureDevRepo,
  resolveDevRepo,
} from "../../dist/lib/plugin-repo.mjs";

describe("plugin-repo", () => {
  let base;
  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), "paradius-plugin-repo-"));
  });
  afterEach(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it("resolveDevRepo uses defaults when env is empty", () => {
    const cfg = resolveDevRepo({});
    assert.match(cfg.path, /\.paradius[/\\]dev-repo$/);
    assert.equal(cfg.upstream, "git@github.com:Paradius/paradius-plugin.git");
  });

  it("resolveDevRepo respects PARADIUS_DEV_REPO", () => {
    const cfg = resolveDevRepo({
      PARADIUS_DEV_REPO: "/custom/dev",
    });
    assert.equal(cfg.path, "/custom/dev");
  });

  it("resolveDevRepo respects PARADIUS_UPSTREAM_URL", () => {
    const cfg = resolveDevRepo({
      PARADIUS_UPSTREAM_URL: "https://example.com/repo.git",
    });
    assert.equal(cfg.upstream, "https://example.com/repo.git");
  });

  it("resolveDevRepo auto-detects a workspace-local checkout via PARADIUS_CWD", async () => {
    const workspaceRoot = join(base, "ws");
    const checkout = join(workspaceRoot, "paradius-cursor-plugin");
    await mkdir(join(checkout, ".git"), { recursive: true });
    await writeFile(
      join(checkout, "package.json"),
      JSON.stringify({ name: "paradius-cursor-plugin", version: "0.0.0" }),
      "utf8",
    );
    const cfg = resolveDevRepo({ PARADIUS_CWD: workspaceRoot });
    assert.equal(cfg.path, checkout);
  });

  it("resolveDevRepo prefers explicit PARADIUS_DEV_REPO over auto-detect", async () => {
    const workspaceRoot = join(base, "ws");
    const checkout = join(workspaceRoot, "paradius-cursor-plugin");
    await mkdir(join(checkout, ".git"), { recursive: true });
    await writeFile(
      join(checkout, "package.json"),
      JSON.stringify({ name: "paradius-cursor-plugin" }),
      "utf8",
    );
    const cfg = resolveDevRepo({
      PARADIUS_CWD: workspaceRoot,
      PARADIUS_DEV_REPO: "/explicit",
    });
    assert.equal(cfg.path, "/explicit");
  });

  it("resolveDevRepo falls back to default when PARADIUS_CWD has no checkout", () => {
    const cfg = resolveDevRepo({ PARADIUS_CWD: base });
    assert.match(cfg.path, /\.paradius[/\\]dev-repo$/);
  });

  it("detectWorkspaceCheckout rejects directories with mismatched package name", async () => {
    const workspaceRoot = join(base, "ws");
    const checkout = join(workspaceRoot, "paradius-cursor-plugin");
    await mkdir(join(checkout, ".git"), { recursive: true });
    await writeFile(
      join(checkout, "package.json"),
      JSON.stringify({ name: "something-else" }),
      "utf8",
    );
    assert.equal(detectWorkspaceCheckout(workspaceRoot), null);
  });

  it("detectWorkspaceCheckout rejects directories without .git", async () => {
    const workspaceRoot = join(base, "ws");
    const checkout = join(workspaceRoot, "paradius-cursor-plugin");
    await mkdir(checkout, { recursive: true });
    await writeFile(
      join(checkout, "package.json"),
      JSON.stringify({ name: "paradius-cursor-plugin" }),
      "utf8",
    );
    assert.equal(detectWorkspaceCheckout(workspaceRoot), null);
  });

  it("ensureDevRepo clones when path does not exist", async () => {
    const target = join(base, "new-clone");
    const calls = [];
    const upstream = "git@example.com:test.git";
    await ensureDevRepo(
      { path: target, upstream },
      {
        runGit: async (args) => {
          calls.push(args);
        },
        readOutput: async () => "",
      },
    );
    assert.deepEqual(calls, [["clone", upstream, target]]);
  });

  it("ensureDevRepo pulls when path exists, is a git repo, and worktree is clean", async () => {
    const target = join(base, "existing");
    await mkdir(join(target, ".git"), { recursive: true });
    const calls = [];
    const result = await ensureDevRepo(
      { path: target, upstream: "x" },
      {
        runGit: async (args) => {
          calls.push(args);
        },
        readOutput: async () => "",
      },
    );
    assert.equal(result.action, "pulled");
    assert.deepEqual(calls, [["-C", target, "pull", "--ff-only", "origin", "main"]]);
  });

  it("ensureDevRepo auto-stashes a dirty worktree, pulls, then pops", async () => {
    const target = join(base, "dirty");
    await mkdir(join(target, ".git"), { recursive: true });
    const calls = [];
    const result = await ensureDevRepo(
      { path: target, upstream: "x" },
      {
        runGit: async (args) => {
          calls.push(args.join(" "));
        },
        readOutput: async () => " M some-file.ts\n",
      },
    );
    assert.equal(result.action, "pulled-with-stash");
    assert.ok(
      calls.some((c) => /^-C .* stash push -u -m paradius-auto:pre-pull:/.test(c)),
      `expected a stash push with auto label, got ${calls.join(" | ")}`,
    );
    const pullIdx = calls.findIndex((c) => c.includes("pull --ff-only origin main"));
    const popIdx = calls.findIndex((c) => c.includes("stash pop"));
    assert.ok(pullIdx >= 0 && popIdx > pullIdx, "pull must happen before pop");
  });

  it("ensureDevRepo keeps the stash when pop fails after a successful pull", async () => {
    const target = join(base, "conflict");
    await mkdir(join(target, ".git"), { recursive: true });
    const result = await ensureDevRepo(
      { path: target, upstream: "x" },
      {
        runGit: async (args) => {
          if (args.includes("stash") && args.includes("pop")) {
            throw new Error("CONFLICT (content): stash pop failed");
          }
        },
        readOutput: async () => " M file.ts\n",
      },
    );
    assert.equal(result.action, "existed-stale-stash-kept");
    assert.match(result.stashRef ?? "", /^paradius-auto:pre-pull:/);
    assert.match(result.stderr ?? "", /stash pop failed/);
  });

  it("ensureDevRepo keeps the stash when pull fails after auto-stash", async () => {
    const target = join(base, "pullfail");
    await mkdir(join(target, ".git"), { recursive: true });
    const result = await ensureDevRepo(
      { path: target, upstream: "x" },
      {
        runGit: async (args) => {
          if (args.includes("pull")) throw new Error("remote unreachable");
        },
        readOutput: async () => " M file.ts\n",
      },
    );
    assert.equal(result.action, "existed-stale-stash-kept");
    assert.match(result.stashRef ?? "", /^paradius-auto:pre-pull:/);
    assert.match(result.stderr ?? "", /remote unreachable/);
  });

  it("ensureDevRepo returns existed-stale when pull fails on a clean worktree", async () => {
    const target = join(base, "stale");
    await mkdir(join(target, ".git"), { recursive: true });
    const result = await ensureDevRepo(
      { path: target, upstream: "x" },
      {
        runGit: async (args) => {
          if (args[1] === target && args.includes("pull")) {
            throw new Error("pull failed");
          }
        },
        readOutput: async () => "",
      },
    );
    assert.equal(result.action, "existed-stale");
    assert.equal(result.stderr, "pull failed");
    assert.equal(result.stashRef, undefined);
  });

  it("ensureDevRepo throws when path exists but is not a git repo", async () => {
    const target = join(base, "not-repo");
    await mkdir(target, { recursive: true });
    await assert.rejects(
      () =>
        ensureDevRepo(
          { path: target, upstream: "x" },
          { runGit: async () => {}, readOutput: async () => "" },
        ),
      /not a git repo/,
    );
  });

  it("ensureDevRepo throws when path is a file without .git", async () => {
    const target = join(base, "file");
    await writeFile(target, "x", "utf8");
    await assert.rejects(
      () =>
        ensureDevRepo(
          { path: target, upstream: "x" },
          { runGit: async () => {}, readOutput: async () => "" },
        ),
      /not a git repo/,
    );
  });
});
