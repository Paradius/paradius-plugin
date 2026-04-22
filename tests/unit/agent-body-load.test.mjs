import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { loadAgentBody } from "../../dist/dispatcher/agent-body.mjs";

async function scratchAgentsDir() {
  const root = await mkdtemp(join(tmpdir(), "paradius-agent-body-"));
  const agentsDir = join(root, "agents");
  await mkdir(join(agentsDir, "_includes"), { recursive: true });
  return agentsDir;
}

describe("loadAgentBody", () => {
  it("returns body verbatim when no include directives are present", async () => {
    const agentsDir = await scratchAgentsDir();
    await writeFile(join(agentsDir, "noop.md"), "<persona>plain body</persona>\n", "utf8");

    const body = await loadAgentBody(agentsDir, "noop");

    assert.equal(body, "<persona>plain body</persona>\n");
  });

  it("expands a single {{include: _includes/<name>.md}} directive", async () => {
    const agentsDir = await scratchAgentsDir();
    await writeFile(
      join(agentsDir, "_includes", "chain-read.md"),
      "<chain-protocol>read-only contract</chain-protocol>\n",
      "utf8",
    );
    await writeFile(
      join(agentsDir, "explore.md"),
      "{{include: _includes/chain-read.md}}\n\n<persona>body</persona>\n",
      "utf8",
    );

    const body = await loadAgentBody(agentsDir, "explore");

    assert.ok(body.includes("<chain-protocol>read-only contract</chain-protocol>"));
    assert.ok(body.includes("<persona>body</persona>"));
    assert.ok(!body.includes("{{include:"));
  });

  it("expands multiple directives in one body", async () => {
    const agentsDir = await scratchAgentsDir();
    await writeFile(join(agentsDir, "_includes", "a.md"), "AAA\n", "utf8");
    await writeFile(join(agentsDir, "_includes", "b.md"), "BBB\n", "utf8");
    await writeFile(
      join(agentsDir, "role.md"),
      "{{include: _includes/a.md}}\nmiddle\n{{include: _includes/b.md}}\n",
      "utf8",
    );

    const body = await loadAgentBody(agentsDir, "role");

    assert.ok(body.includes("AAA"));
    assert.ok(body.includes("BBB"));
    assert.ok(body.includes("middle"));
    assert.ok(!body.includes("{{include:"));
  });

  it("tolerates whitespace around the colon", async () => {
    const agentsDir = await scratchAgentsDir();
    await writeFile(join(agentsDir, "_includes", "x.md"), "hello\n", "utf8");
    await writeFile(join(agentsDir, "role.md"), "{{  include:   _includes/x.md  }}\n", "utf8");

    const body = await loadAgentBody(agentsDir, "role");

    assert.ok(body.includes("hello"));
  });

  it("rejects include paths that do not start with _includes/", async () => {
    const agentsDir = await scratchAgentsDir();
    await writeFile(join(agentsDir, "role.md"), "{{include: other.md}}\n", "utf8");

    await assert.rejects(() => loadAgentBody(agentsDir, "role"), /must start with "_includes\//);
  });

  it("rejects include paths containing .. (path traversal)", async () => {
    const agentsDir = await scratchAgentsDir();
    await writeFile(join(agentsDir, "role.md"), "{{include: _includes/../secret.md}}\n", "utf8");

    await assert.rejects(() => loadAgentBody(agentsDir, "role"), /path traversal/);
  });

  it("rejects nested includes (included file cannot contain another directive)", async () => {
    const agentsDir = await scratchAgentsDir();
    await writeFile(
      join(agentsDir, "_includes", "outer.md"),
      "{{include: _includes/inner.md}}\n",
      "utf8",
    );
    await writeFile(join(agentsDir, "_includes", "inner.md"), "inner\n", "utf8");
    await writeFile(join(agentsDir, "role.md"), "{{include: _includes/outer.md}}\n", "utf8");

    await assert.rejects(() => loadAgentBody(agentsDir, "role"), /nested include/);
  });

  it("surfaces missing-include errors so dispatches fail loudly", async () => {
    const agentsDir = await scratchAgentsDir();
    await writeFile(join(agentsDir, "role.md"), "{{include: _includes/missing.md}}\n", "utf8");

    await assert.rejects(() => loadAgentBody(agentsDir, "role"), /ENOENT/);
  });

  it("surfaces missing-role-file errors", async () => {
    const agentsDir = await scratchAgentsDir();

    await assert.rejects(() => loadAgentBody(agentsDir, "nonexistent"), /ENOENT/);
  });

  it("uses injected readFileImpl when provided (test seam)", async () => {
    const calls = [];
    const readFileImpl = async (path) => {
      calls.push(path);
      if (path.endsWith("role.md")) return "{{include: _includes/snippet.md}}\nbody\n";
      if (path.endsWith("snippet.md")) return "SNIP\n";
      throw new Error(`unexpected read: ${path}`);
    };

    const body = await loadAgentBody("/fake/agents", "role", { readFileImpl });

    assert.ok(body.includes("SNIP"));
    assert.ok(body.includes("body"));
    assert.equal(calls.length, 2);
  });
});
