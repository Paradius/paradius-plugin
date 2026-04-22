import { basename } from "node:path";

interface SecretPattern {
  kind: "basename" | "fullPath";
  re: RegExp;
  label: string;
}

const PATTERNS: SecretPattern[] = [
  { kind: "basename", re: /^\.env$/i, label: ".env" },
  { kind: "basename", re: /^\.env\..+$/i, label: ".env.*" },
  { kind: "basename", re: /^.+\.env$/i, label: "*.env" },
  { kind: "basename", re: /^\.envrc$/, label: ".envrc" },
  { kind: "basename", re: /^credentials(?:\.[a-z0-9]+)?$/i, label: "credentials" },
  { kind: "basename", re: /^application_default_credentials\.json$/i, label: "gcloud adc" },
  { kind: "basename", re: /^firebase-service-account\.json$/i, label: "firebase sa" },
  { kind: "basename", re: /^secrets\.json$/i, label: "secrets.json" },
  { kind: "basename", re: /\.key$/i, label: "*.key" },
  { kind: "basename", re: /\.pem$/i, label: "*.pem" },
  {
    kind: "basename",
    re: /^id_(rsa|dsa|ecdsa|ed25519|ecdsa_sk|ed25519_sk)$/i,
    label: "ssh id",
  },
  { kind: "basename", re: /^kubeconfig$/, label: "kubeconfig" },
  { kind: "fullPath", re: /(^|\/)\.kube\/config(?:\/|$|\.)/, label: ".kube/config" },
  { kind: "basename", re: /^\.(npmrc|netrc|pypirc)$/, label: "pkg auth" },
  { kind: "basename", re: /^.*\.tfvars(\.json)?$/i, label: "*.tfvars" },
  { kind: "basename", re: /^.*\.tfstate(\.backup)?$/i, label: "*.tfstate" },
];

const ALLOW_PATTERNS: RegExp[] = [/(^|\/|\.)example(\.|$)/i, /\.(example|sample|template)$/i];

export function isSecretPath(filePath: string): boolean {
  if (typeof filePath !== "string" || filePath.length === 0) return false;

  const normalized = filePath.replace(/^file:\/\//, "").replace(/\\/g, "/");

  for (const re of ALLOW_PATTERNS) {
    if (re.test(normalized)) return false;
  }

  const base = basename(normalized);
  for (const p of PATTERNS) {
    if (p.kind === "basename" && p.re.test(base)) return true;
    if (p.kind === "fullPath" && p.re.test(normalized)) return true;
  }
  return false;
}

export const SECRETS_PATTERN_CATALOG = PATTERNS.map((p) => p.label);
