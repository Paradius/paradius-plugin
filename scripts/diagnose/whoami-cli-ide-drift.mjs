import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { result } from "./lib.mjs";

/**
 * `paradius-whoami` must auto-detect drift between the IDE account
 * and the cursor-agent CLI account. With anagrammatic emails (e.g.
 * `gabrielchorens@gmail.com` vs `chorensgabriel@gmail.com`) eyeballing fails
 * silently, so `CLI_RATE_LIMITED` against the wrong account stays mysterious.
 *
 * Coverage: two sources of truth for the IDE side.
 *   Case A (primary) — Cursor writes the current IDE user to
 *     `{cursorConfig}/sentry/scope_v3.json` live. `readIdeIdentity` reads it.
 *   Case B (fallback) — if the scope file is absent, whoami falls back to
 *     the `ide_email` our `session-start` hook persists into the active
 *     session registry.
 *
 * Both paths must produce `driftDetected: true` + exit code 4 when the IDE
 * and CLI emails differ.
 *
 * @param {import('./lib.mjs').ProbeContext} ctx
 * @returns {Promise<import('./lib.mjs').ProbeResult>}
 */
export async function probe(ctx) {
  const base = {
    id: "whoami-cli-ide-drift",
    title: "paradius-whoami auto-detects IDE vs CLI identity drift",
    severity: /** @type {const} */ ("P1"),
  };

  const cliEmail = "chorensgabriel@gmail.com";
  const ideEmail = "gabrielchorens@gmail.com";
  const evidence = { cliEmail, ideEmail, cases: {} };

  const prev = {
    REGISTRY: process.env.PARADIUS_ACTIVE_SESSION_ROOT,
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    XDG: process.env.XDG_CONFIG_HOME,
  };

  try {
    // Shared stub cursor-agent binary — returns the CLI-side email.
    const fakeBinDir = await ctx.sandboxChild("fake-bin");
    const fakeAgent = join(fakeBinDir, "cursor-agent");
    const stubPayload = JSON.stringify({
      status: "authenticated",
      isAuthenticated: true,
      hasAccessToken: true,
      hasRefreshToken: true,
      userInfo: { email: cliEmail, userId: 313632179 },
    });
    await writeFile(
      fakeAgent,
      `#!/usr/bin/env node\nprocess.stdout.write(${JSON.stringify(stubPayload)});\n`,
      "utf8",
    );
    const fs = await import("node:fs/promises");
    await fs.chmod(fakeAgent, 0o755);

    const { spawnSync } = await import("node:child_process");
    const sep = process.platform === "win32" ? ";" : ":";

    // ── Case A: IDE email resolved from Cursor's own scope_v3.json ─────────
    const scopeHome = await ctx.sandboxChild("scope-home");
    const scopeBase =
      process.platform === "darwin"
        ? join(scopeHome, "Library", "Application Support", "Cursor", "sentry")
        : join(scopeHome, ".config", "Cursor", "sentry");
    await mkdir(scopeBase, { recursive: true });
    await writeFile(
      join(scopeBase, "scope_v3.json"),
      JSON.stringify({ scope: { user: { email: ideEmail } } }),
      "utf8",
    );

    const registryScopeCase = await ctx.sandboxChild("scope-registry");
    const procA = spawnSync(process.execPath, [join(ctx.distDir, "bin", "whoami.mjs"), "--json"], {
      encoding: "utf8",
      env: {
        ...process.env,
        HOME: scopeHome,
        XDG_CONFIG_HOME: join(scopeHome, ".config"),
        // Empty registry so we prove the scope file alone drives drift.
        PARADIUS_ACTIVE_SESSION_ROOT: registryScopeCase,
        PATH: `${fakeBinDir}${sep}${prev.PATH ?? ""}`,
      },
    });
    const parsedA = safeJson(procA.stdout);
    evidence.cases.sentryScope = {
      exit: procA.status,
      driftDetected: parsedA?.driftDetected,
      ideSource: parsedA?.ideSource,
    };
    if (!parsedA || parsedA.driftDetected !== true || parsedA.ideSource !== "sentry-scope") {
      return result({ ...base, status: "fail", detail: "scope-file drift not flagged", evidence });
    }
    if (procA.status !== 4) {
      return result({
        ...base,
        status: "fail",
        detail: `scope-file case: expected exit=4 got ${procA.status}`,
        evidence,
      });
    }

    // ── Case B: no scope file → fallback to active-session registry ────────
    const emptyHome = await ctx.sandboxChild("empty-home");
    const registryFallback = await ctx.sandboxChild("fallback-registry");
    await writeFile(
      join(registryFallback, "active-session.json"),
      JSON.stringify({
        session_id: "11111111-2222-3333-4444-555555555555",
        workspace_cwd: "/tmp/fake",
        activated_at: Date.now(),
        pid: process.pid,
        ide_email: ideEmail,
      }),
      "utf8",
    );

    const procB = spawnSync(process.execPath, [join(ctx.distDir, "bin", "whoami.mjs"), "--json"], {
      encoding: "utf8",
      env: {
        ...process.env,
        HOME: emptyHome,
        XDG_CONFIG_HOME: join(emptyHome, ".config"),
        PARADIUS_ACTIVE_SESSION_ROOT: registryFallback,
        PATH: `${fakeBinDir}${sep}${prev.PATH ?? ""}`,
      },
    });
    const parsedB = safeJson(procB.stdout);
    evidence.cases.registryFallback = {
      exit: procB.status,
      driftDetected: parsedB?.driftDetected,
      ideSource: parsedB?.ideSource,
    };
    if (
      !parsedB ||
      parsedB.driftDetected !== true ||
      parsedB.ideSource !== "active-session-registry"
    ) {
      return result({
        ...base,
        status: "fail",
        detail: "registry fallback drift not flagged",
        evidence,
      });
    }
    if (procB.status !== 4) {
      return result({
        ...base,
        status: "fail",
        detail: `fallback case: expected exit=4 got ${procB.status}`,
        evidence,
      });
    }
    return result({ ...base, status: "pass", evidence });
  } catch (err) {
    return result({
      ...base,
      status: "fail",
      detail: err instanceof Error ? err.message : String(err),
      evidence,
    });
  } finally {
    restore("PARADIUS_ACTIVE_SESSION_ROOT", prev.REGISTRY);
    restore("PATH", prev.PATH);
    restore("HOME", prev.HOME);
    restore("XDG_CONFIG_HOME", prev.XDG);
  }
}

function safeJson(raw) {
  try {
    return JSON.parse(raw ?? "");
  } catch {
    return null;
  }
}

function restore(key, value) {
  if (value === undefined) {
    Reflect.deleteProperty(process.env, key);
  } else {
    process.env[key] = value;
  }
}
