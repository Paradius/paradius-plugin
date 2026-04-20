import assert from "node:assert/strict";
import { test } from "node:test";
import {
  findSections,
  replaceSection,
  validateNoUnclosed,
} from "../../../scripts/lib/gen-overview/section-markers.mjs";

test("findSections returns empty for text without markers", () => {
  const doc = "# Hello\nnothing to see";
  assert.deepEqual(findSections(doc), []);
});

test("findSections parses one marker pair", () => {
  const doc = [
    "# H",
    '<!-- paradius:gen section="roles" -->',
    "table goes here",
    "<!-- /paradius:gen -->",
    "after",
  ].join("\n");
  const sections = findSections(doc);
  assert.equal(sections.length, 1);
  assert.equal(sections[0].name, "roles");
  assert.match(sections[0].body, /table goes here/);
});

test("findSections parses multiple markers in order", () => {
  const doc = [
    '<!-- paradius:gen section="roles" -->',
    "A",
    "<!-- /paradius:gen -->",
    "mid",
    '<!-- paradius:gen section="hooks" -->',
    "B",
    "<!-- /paradius:gen -->",
  ].join("\n");
  const sections = findSections(doc);
  assert.equal(sections.length, 2);
  assert.deepEqual(
    sections.map((s) => s.name),
    ["roles", "hooks"],
  );
});

test("replaceSection replaces body preserving markers", () => {
  const doc = [
    "before",
    '<!-- paradius:gen section="roles" -->',
    "old",
    "<!-- /paradius:gen -->",
    "after",
  ].join("\n");
  const out = replaceSection(doc, "roles", "new content\nline 2");
  assert.equal(
    out,
    [
      "before",
      '<!-- paradius:gen section="roles" -->',
      "new content",
      "line 2",
      "<!-- /paradius:gen -->",
      "after",
    ].join("\n"),
  );
});

test("replaceSection on unknown section returns input unchanged", () => {
  const doc = "# H\nno markers";
  assert.equal(replaceSection(doc, "absent", "X"), doc);
});

test("validateNoUnclosed throws on orphan opener", () => {
  const doc = '<!-- paradius:gen section="roles" -->\nno close';
  assert.throws(() => validateNoUnclosed(doc), /unclosed/i);
});

test("validateNoUnclosed throws on nested markers", () => {
  const doc = [
    '<!-- paradius:gen section="a" -->',
    '<!-- paradius:gen section="b" -->',
    "<!-- /paradius:gen -->",
    "<!-- /paradius:gen -->",
  ].join("\n");
  assert.throws(() => validateNoUnclosed(doc), /nested|unexpected/i);
});
