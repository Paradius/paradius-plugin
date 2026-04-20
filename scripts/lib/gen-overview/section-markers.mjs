// @ts-check

/**
 * Section markers in OVERVIEW.md:
 *   <!-- paradius:gen section="NAME" -->
 *   ...body...
 *   <!-- /paradius:gen -->
 *
 * Name is ASCII [a-z0-9-]+. Markers must match 1:1 and may not nest.
 */

const OPEN_RE = /<!--\s*paradius:gen\s+section="([a-z0-9-]+)"\s*-->/g;
const CLOSE_RE = /<!--\s*\/paradius:gen\s*-->/g;

/**
 * @param {string} doc
 * @returns {Array<{ name: string, start: number, end: number, body: string }>}
 *   start/end delimit the span replaced by replaceSection (open marker through close marker inclusive).
 */
export function findSections(doc) {
  validateNoUnclosed(doc);
  OPEN_RE.lastIndex = 0;
  const out = [];
  let cursor = 0;
  while (cursor < doc.length) {
    OPEN_RE.lastIndex = cursor;
    const open = OPEN_RE.exec(doc);
    if (!open) break;
    const openStart = open.index;
    const openEnd = openStart + open[0].length;
    CLOSE_RE.lastIndex = openEnd;
    const close = CLOSE_RE.exec(doc);
    if (!close) throw new Error(`unclosed marker at index ${openStart}`);
    const closeStart = close.index;
    const closeEnd = closeStart + close[0].length;
    const body = doc.slice(openEnd, closeStart).replace(/^\n|\n$/g, "");
    out.push({ name: open[1], start: openStart, end: closeEnd, body });
    cursor = closeEnd;
  }
  return out;
}

/**
 * Replace the body of a named section. Returns doc unchanged if not found.
 * @param {string} doc
 * @param {string} name
 * @param {string} body
 * @returns {string}
 */
export function replaceSection(doc, name, body) {
  const sections = findSections(doc);
  const target = sections.find((s) => s.name === name);
  if (!target) return doc;
  const openMarker = `<!-- paradius:gen section="${name}" -->`;
  const closeMarker = "<!-- /paradius:gen -->";
  const normalized = body.endsWith("\n") ? body.slice(0, -1) : body;
  const block = `${openMarker}\n${normalized}\n${closeMarker}`;
  return doc.slice(0, target.start) + block + doc.slice(target.end);
}

/**
 * Check the document for structural violations.
 * @param {string} doc
 */
export function validateNoUnclosed(doc) {
  const opens = [...doc.matchAll(/<!--\s*paradius:gen\s+section="[a-z0-9-]+"\s*-->/g)];
  const closes = [...doc.matchAll(/<!--\s*\/paradius:gen\s*-->/g)];
  if (opens.length !== closes.length) {
    throw new Error(`unclosed marker: ${opens.length} open vs ${closes.length} close`);
  }
  const OPEN_POS = /<!--\s*paradius:gen\s+section="[a-z0-9-]+"\s*-->/g;
  const CLOSE_POS = /<!--\s*\/paradius:gen\s*-->/g;
  /** @type {Array<{ pos: number, kind: "open" | "close" }>} */
  const events = [];
  for (const m of doc.matchAll(OPEN_POS)) {
    events.push({ pos: m.index ?? 0, kind: "open" });
  }
  for (const m of doc.matchAll(CLOSE_POS)) {
    events.push({ pos: m.index ?? 0, kind: "close" });
  }
  events.sort((a, b) => a.pos - b.pos);
  let depth = 0;
  for (const e of events) {
    depth += e.kind === "open" ? 1 : -1;
    if (depth < 0) throw new Error("unexpected close before open");
    if (depth > 1) throw new Error(`nested markers at index ${e.pos}`);
  }
  if (depth !== 0) throw new Error("unclosed marker at EOF");
}
