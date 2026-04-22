export interface BreadcrumbSections {
  findings?: string[];
  filesChanged?: string[];
  testStatus?: string;
  followUps?: string[];
}

const SECTION_H2 = /^## (.+)$/;

function collectUntilNextH2(
  lines: string[],
  startIdx: number,
): { body: string[]; nextIdx: number } {
  const body: string[] = [];
  let i = startIdx;
  for (; i < lines.length; i++) {
    if (SECTION_H2.test(lines[i])) {
      return { body, nextIdx: i };
    }
    body.push(lines[i]);
  }
  return { body, nextIdx: lines.length };
}

function parseListLines(lines: string[]): string[] {
  const out: string[] = [];
  for (const line of lines) {
    const t = line.trim();
    if (t.length === 0) continue;
    const stripped = t
      .replace(/^[-*+]\s+/, "")
      .replace(/^\d+\.\s+/, "")
      .trim();
    if (stripped.length > 0) out.push(stripped);
  }
  return out;
}

function firstSubstantiveLine(lines: string[]): string | undefined {
  for (const line of lines) {
    const t = line.trim();
    if (t.length === 0) continue;
    const stripped = t
      .replace(/^[-*+]\s+/, "")
      .replace(/^\d+\.\s+/, "")
      .trim();
    if (stripped.length > 0) return stripped;
  }
  return undefined;
}

/**
 * Extracts role-shaped markdown `##` sections from assistant result text. Never throws.
 */
export function extractBreadcrumbSections(text: string): BreadcrumbSections {
  try {
    if (typeof text !== "string" || text.length === 0) return {};
    const lines = text.split(/\r?\n/);
    const out: BreadcrumbSections = {};
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(SECTION_H2);
      if (!m) continue;
      const title = m[1].trim();
      const { body, nextIdx } = collectUntilNextH2(lines, i + 1);
      if (title === "Findings" && out.findings === undefined) {
        const list = parseListLines(body);
        if (list.length > 0) out.findings = list;
      } else if (title === "Files changed" && out.filesChanged === undefined) {
        const list = parseListLines(body);
        if (list.length > 0) out.filesChanged = list;
      } else if (title === "Verification" && out.testStatus === undefined) {
        const first = firstSubstantiveLine(body);
        if (first !== undefined) out.testStatus = first;
      } else if (title === "Follow-ups" && out.followUps === undefined) {
        const list = parseListLines(body);
        if (list.length > 0) out.followUps = list;
      }
      i = nextIdx - 1;
    }
    return out;
  } catch {
    return {};
  }
}
