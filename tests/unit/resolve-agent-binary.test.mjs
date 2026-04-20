import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveAgentBinary } from "../../dist/dispatcher/resolve-binary.mjs";

describe("resolveAgentBinary", () => {
  it("explicit override path", async () => {
    const r = await resolveAgentBinary("/custom/path/to/agent", async () => null);
    assert.deepEqual(r, { command: "/custom/path/to/agent", source: "override" });
  });

  it("PARADIUS_CURSOR_AGENT_BIN wins over which", async () => {
    const prev = process.env.PARADIUS_CURSOR_AGENT_BIN;
    process.env.PARADIUS_CURSOR_AGENT_BIN = "/foo/cursor-agent";
    try {
      const r = await resolveAgentBinary(undefined, async () => null);
      assert.deepEqual(r, { command: "/foo/cursor-agent", source: "env" });
    } finally {
      if (prev === undefined) Reflect.deleteProperty(process.env, "PARADIUS_CURSOR_AGENT_BIN");
      else process.env.PARADIUS_CURSOR_AGENT_BIN = prev;
    }
  });

  it("cursor-agent on path", async () => {
    const which = async (name) => (name === "cursor-agent" ? "/usr/local/bin/cursor-agent" : null);
    const r = await resolveAgentBinary(undefined, which);
    assert.deepEqual(r, { command: "/usr/local/bin/cursor-agent", source: "cursor-agent" });
  });

  it("fallback to agent", async () => {
    const which = async (name) =>
      name === "cursor-agent" ? null : name === "agent" ? "/usr/local/bin/agent" : null;
    const r = await resolveAgentBinary(undefined, which);
    assert.deepEqual(r, { command: "/usr/local/bin/agent", source: "agent" });
  });

  it("neither on path throws with QUICKSTART", async () => {
    const prev = process.env.PARADIUS_CURSOR_AGENT_BIN;
    Reflect.deleteProperty(process.env, "PARADIUS_CURSOR_AGENT_BIN");
    try {
      await assert.rejects(
        () => resolveAgentBinary(undefined, async () => null),
        (e) => e instanceof Error && e.message.includes("QUICKSTART"),
      );
    } finally {
      if (prev === undefined) Reflect.deleteProperty(process.env, "PARADIUS_CURSOR_AGENT_BIN");
      else process.env.PARADIUS_CURSOR_AGENT_BIN = prev;
    }
  });
});
