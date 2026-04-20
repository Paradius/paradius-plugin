import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { API_ENDPOINTS } from "../../dist/dashboard/server.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

describe("dashboard API vs OVERVIEW parity", () => {
  it("every API_ENDPOINTS appears in OVERVIEW and vice versa", () => {
    const mdPath = join(root, "assets/docs/paradius/OVERVIEW.md");
    const md = readFileSync(mdPath, "utf8");
    const fromMd = new Set(
      [...md.matchAll(/`GET (\/api\/[^`]+)`/g)].map((m) => m[1].replace("<id>", ":id")),
    );
    const fromCode = new Set(API_ENDPOINTS);
    for (const e of fromCode) {
      assert.ok(fromMd.has(e), `missing in OVERVIEW: ${e}`);
    }
    for (const m of fromMd) {
      assert.ok(fromCode.has(m), `OVERVIEW lists unknown endpoint: ${m}`);
    }
  });
});
