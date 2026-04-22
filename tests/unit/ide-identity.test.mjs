import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

/**
 * Exercises `readIdeIdentity`, which is what `paradius-whoami` uses as the
 * ground-truth source of the IDE account (Cursor's own sentry scope file).
 *
 * Strategy: redirect `HOME` (and `XDG_CONFIG_HOME` on Linux) at a throwaway
 * tmpdir, seed `Cursor/sentry/scope_v3.json` with a crafted payload, and
 * import the module fresh so it resolves paths against our fake HOME.
 */
describe("readIdeIdentity (Cursor sentry scope reader)", () => {
  let home;
  const prev = {
    HOME: process.env.HOME,
    XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME,
  };

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "paradius-ide-identity-"));
    process.env.HOME = home;
    // XDG wins over $HOME/.config on linux; scope both so test is platform-stable.
    process.env.XDG_CONFIG_HOME = join(home, ".config");
  });

  afterEach(async () => {
    process.env.HOME = prev.HOME;
    if (prev.XDG_CONFIG_HOME === undefined) {
      Reflect.deleteProperty(process.env, "XDG_CONFIG_HOME");
    } else {
      process.env.XDG_CONFIG_HOME = prev.XDG_CONFIG_HOME;
    }
    await rm(home, { recursive: true, force: true });
  });

  async function seedScope(payload) {
    // Path used by the reader on linux/macOS. On Windows the reader picks
    // APPDATA, which we don't exercise here (the resolver logic is tiny and
    // covered by the explicit branch).
    const base =
      process.platform === "darwin"
        ? join(home, "Library", "Application Support", "Cursor", "sentry")
        : join(home, ".config", "Cursor", "sentry");
    await mkdir(base, { recursive: true });
    await writeFile(join(base, "scope_v3.json"), JSON.stringify(payload), "utf8");
  }

  async function freshImport() {
    // Bust module cache so homedir()/env are re-read on each test.
    const url = new URL(
      `../../dist/lib/ide-identity.mjs?t=${Date.now()}${Math.random()}`,
      import.meta.url,
    );
    return await import(url.href);
  }

  it("returns the email when scope.user.email is present", async () => {
    await seedScope({ scope: { user: { email: "UserA@Example.com" } } });
    const { readIdeIdentity } = await freshImport();
    const result = await readIdeIdentity();
    assert.ok(result, "expected an identity object");
    assert.equal(result.email, "usera@example.com", "email should be lowercased");
    assert.ok(
      result.source.endsWith("scope_v3.json"),
      `source should point at scope file, got ${result.source}`,
    );
  });

  it("returns null when the scope file does not exist", async () => {
    const { readIdeIdentity } = await freshImport();
    const result = await readIdeIdentity();
    assert.equal(result, null);
  });

  it("returns null when the scope file is not JSON", async () => {
    const base =
      process.platform === "darwin"
        ? join(home, "Library", "Application Support", "Cursor", "sentry")
        : join(home, ".config", "Cursor", "sentry");
    await mkdir(base, { recursive: true });
    await writeFile(join(base, "scope_v3.json"), "not json at all {", "utf8");
    const { readIdeIdentity } = await freshImport();
    const result = await readIdeIdentity();
    assert.equal(result, null);
  });

  it("returns null when scope.user.email is missing", async () => {
    await seedScope({ scope: { user: { userId: 42 } } });
    const { readIdeIdentity } = await freshImport();
    const result = await readIdeIdentity();
    assert.equal(result, null);
  });

  it("returns null when scope.user.email is malformed", async () => {
    await seedScope({ scope: { user: { email: "not-an-email" } } });
    const { readIdeIdentity } = await freshImport();
    const result = await readIdeIdentity();
    assert.equal(result, null);
  });

  it("returns null when user is absent entirely", async () => {
    await seedScope({ scope: { breadcrumbs: [] } });
    const { readIdeIdentity } = await freshImport();
    const result = await readIdeIdentity();
    assert.equal(result, null);
  });
});
