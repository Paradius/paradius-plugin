import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

export interface GateEvidenceScan {
  reviewer_breadcrumbs: string[];
  verifier_breadcrumbs: string[];
  sufficient: boolean;
}

const REVIEWER_RE =
  /^role:\s*(code-reviewer|objective-reviewer|flutter-code-reviewer|kotlin-spring-code-reviewer)\s*$/m;
const VERIFIER_RE = /^role:\s*verifier\s*$/m;

export async function scanGateEvidence(sessionDir: string): Promise<GateEvidenceScan> {
  const bcDir = join(sessionDir, "breadcrumbs");
  let names: string[];
  try {
    names = await readdir(bcDir);
  } catch {
    return { reviewer_breadcrumbs: [], verifier_breadcrumbs: [], sufficient: false };
  }
  names = names.filter((f) => f.endsWith(".md")).sort();
  const reviewers: string[] = [];
  const verifiers: string[] = [];
  for (const name of names) {
    let body: string;
    try {
      body = await readFile(join(bcDir, name), "utf8");
    } catch {
      continue;
    }
    if (REVIEWER_RE.test(body)) reviewers.push(name);
    if (VERIFIER_RE.test(body)) verifiers.push(name);
  }
  return {
    reviewer_breadcrumbs: reviewers,
    verifier_breadcrumbs: verifiers,
    sufficient: reviewers.length >= 1 && verifiers.length >= 1,
  };
}
