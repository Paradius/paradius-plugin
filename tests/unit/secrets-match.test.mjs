import assert from "node:assert/strict";
import { test } from "node:test";
import { isSecretPath } from "../../dist/lib/secrets-match.mjs";

const MUST_BLOCK = [
  ".env",
  ".env.local",
  ".env.production",
  ".env.production.local",
  ".env.vault",
  ".envrc",
  "credentials",
  "credentials.json",
  "config/credentials.yml",
  "application_default_credentials.json",
  "terraform.tfvars",
  "terraform.tfstate",
  "terraform.tfstate.backup",
  "kubeconfig",
  ".kube/config",
  "firebase-service-account.json",
  "secrets.json",
  ".npmrc",
  ".netrc",
  ".pypirc",
  "public.key",
  "private.pem",
  "id_rsa",
  "id_dsa",
  "id_ed25519",
  "id_ecdsa",
  "id_ed25519_sk",
  "id_ecdsa_sk",
  "/home/x/.aws/credentials",
  "/home/x/.ssh/id_ed25519",
];

const MUST_ALLOW = [
  "README.md",
  "src/app.ts",
  "docs/overview.md",
  "package.json",
  "nothing.txt",
  "src/.envrc.example",
];

for (const p of MUST_BLOCK) {
  test(`blocks ${p}`, () => assert.equal(isSecretPath(p), true, p));
}
for (const p of MUST_ALLOW) {
  test(`allows ${p}`, () => assert.equal(isSecretPath(p), false, p));
}

test("empty path returns false (no crash)", () => {
  assert.equal(isSecretPath(""), false);
});
