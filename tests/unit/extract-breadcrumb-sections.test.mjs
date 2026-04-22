import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { extractBreadcrumbSections } from "../../dist/lib/extract-breadcrumb-sections.mjs";

describe("extractBreadcrumbSections", () => {
  it("returns empty object for empty or whitespace text", () => {
    assert.deepEqual(extractBreadcrumbSections(""), {});
    assert.deepEqual(extractBreadcrumbSections("   \n  "), {});
  });

  it("extracts all four target sections with list stripping", () => {
    const text = `## Findings
- first finding
* second

## Files changed
- path/one.dart
- path/two.dart

## Verification
pnpm test passed

## Follow-ups
- do X
- do Y
`;
    assert.deepEqual(extractBreadcrumbSections(text), {
      findings: ["first finding", "second"],
      filesChanged: ["path/one.dart", "path/two.dart"],
      testStatus: "pnpm test passed",
      followUps: ["do X", "do Y"],
    });
  });

  it("omits undefined keys when sections are absent", () => {
    const text = `## Findings
- only

## Preamble
noise
`;
    assert.deepEqual(extractBreadcrumbSections(text), {
      findings: ["only"],
    });
  });

  it("uses first substantive line in Verification after blank lines", () => {
    const text = `## Verification


- pnpm test: ok
`;
    assert.deepEqual(extractBreadcrumbSections(text), {
      testStatus: "pnpm test: ok",
    });
  });

  it("never throws on garbage input; first section title wins on duplicates", () => {
    const thrown = {
      toString: () => {
        throw new Error("nope");
      },
    };
    assert.deepEqual(extractBreadcrumbSections(/** @type {any} */ (thrown)), {});

    const dup = `## Findings
- a

## Findings
- b
`;
    assert.deepEqual(extractBreadcrumbSections(dup), { findings: ["a"] });
  });
});
