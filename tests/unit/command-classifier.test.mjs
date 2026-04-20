import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classify } from "../../dist/lib/command-classifier.mjs";

describe("command-classifier", () => {
  it("classifies git and install commands", () => {
    assert.equal(classify("git status"), "safe");
    assert.equal(classify("git log --oneline"), "safe");
    assert.equal(classify("git commit -m 'x'"), "mutator-local");
    assert.equal(classify("git add -A"), "mutator-local");
    assert.equal(classify("git push origin main"), "mutator-remote");
    assert.equal(classify("git pull origin main"), "mutator-remote");
    assert.equal(classify("git push --force origin main"), "catastrophic");
    assert.equal(classify("git reset --hard HEAD~1"), "catastrophic");
    assert.equal(classify("git clean -fd"), "catastrophic");
    assert.equal(classify("git branch -D main"), "catastrophic");
    assert.equal(classify("pnpm paradius-install"), "install-forbidden");
    assert.equal(classify("pnpm run paradius-install --force"), "install-forbidden");
    assert.equal(classify("node scripts/paradius-install.mjs"), "install-forbidden");
    assert.equal(classify("ls -la"), "unknown");
  });

  it("flags catastrophic rm evasion vectors", () => {
    assert.equal(classify("/bin/rm -rf /"), "catastrophic");
    assert.equal(classify("rm -r -f /"), "catastrophic");
    assert.equal(classify("bash -c 'rm -rf /'"), "catastrophic");
    assert.equal(classify("ls; rm -rf /"), "catastrophic");
    assert.equal(classify("echo $(rm -rf /)"), "catastrophic");
    assert.equal(classify("rm -rf $HOME"), "catastrophic");
    assert.equal(classify("rm -rf ~"), "catastrophic");
    assert.equal(classify("find / -delete"), "catastrophic");
  });

  it("keeps legitimate dev workflows non-catastrophic", () => {
    assert.notEqual(classify("rm -rf build/"), "catastrophic");
    assert.notEqual(classify("rm -rf dist/"), "catastrophic");
    assert.notEqual(classify("rm -rf ./node_modules"), "catastrophic");
    assert.notEqual(classify("rm -f somefile"), "catastrophic");
    assert.notEqual(classify("find . -name '*.log'"), "catastrophic");
    assert.notEqual(classify("bash script.sh"), "catastrophic");
  });
});
