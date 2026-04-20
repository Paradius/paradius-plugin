import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { analyticsMain } from "../../dist/cli/analytics-cmd.mjs";

describe("analyticsMain", () => {
  it("--help prints usage and returns 0", async () => {
    let out = "";
    const w = process.stdout.write.bind(process.stdout);
    process.stdout.write = (chunk, ...rest) => {
      out += String(chunk);
      return w(chunk, ...rest);
    };
    try {
      const code = await analyticsMain(["--help"], {});
      assert.equal(code, 0);
      assert.ok(out.includes("paradius analytics"));
    } finally {
      process.stdout.write = w;
    }
  });

  it("--port 70000 returns 1", async () => {
    let err = "";
    const w = process.stderr.write.bind(process.stderr);
    process.stderr.write = (chunk, ...rest) => {
      err += String(chunk);
      return w(chunk, ...rest);
    };
    try {
      const code = await analyticsMain(["--port", "70000"], {});
      assert.equal(code, 1);
      assert.ok(err.length > 0);
    } finally {
      process.stderr.write = w;
    }
  });

  it("starts server on port 0 and stops via stopWhen", async () => {
    const dir = await mkdtemp(join(tmpdir(), "paradius-an-"));
    await mkdir(join(dir, ".cursor-session", "logs"), { recursive: true });
    await writeFile(join(dir, ".cursor-session", "logs", "paradius.ndjson"), "", "utf8");
    await writeFile(join(dir, "package.json"), '{"version":"1"}', "utf8");
    const prev = process.cwd();
    process.chdir(dir);
    try {
      let out = "";
      const w = process.stdout.write.bind(process.stdout);
      process.stdout.write = (chunk, ...rest) => {
        out += String(chunk);
        return w(chunk, ...rest);
      };
      try {
        const stopWhen = new Promise((resolve) => {
          setTimeout(resolve, 150);
        });
        const code = await analyticsMain(["--port", "0", "--no-open"], {}, { stopWhen });
        assert.equal(code, 0);
        assert.ok(out.includes("127.0.0.1"));
      } finally {
        process.stdout.write = w;
      }
    } finally {
      process.chdir(prev);
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("respects PARADIUS_DASHBOARD_PORT", async () => {
    const dir = await mkdtemp(join(tmpdir(), "paradius-an2-"));
    await mkdir(join(dir, ".cursor-session", "logs"), { recursive: true });
    await writeFile(join(dir, ".cursor-session", "logs", "paradius.ndjson"), "", "utf8");
    await writeFile(join(dir, "package.json"), '{"version":"1"}', "utf8");
    const prev = process.cwd();
    process.chdir(dir);
    try {
      let out = "";
      const w = process.stdout.write.bind(process.stdout);
      process.stdout.write = (chunk, ...rest) => {
        out += String(chunk);
        return w(chunk, ...rest);
      };
      try {
        const stopWhen = new Promise((r) => {
          setTimeout(r, 150);
        });
        const code = await analyticsMain(
          ["--no-open"],
          { PARADIUS_DASHBOARD_PORT: "0" },
          { stopWhen },
        );
        assert.equal(code, 0);
        assert.ok(out.includes("127.0.0.1"));
      } finally {
        process.stdout.write = w;
      }
    } finally {
      process.chdir(prev);
      await rm(dir, { recursive: true, force: true });
    }
  });
});
