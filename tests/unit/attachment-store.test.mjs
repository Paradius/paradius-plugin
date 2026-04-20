import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  detectImageExtension,
  purgeOld,
  saveAttachment,
  setDirMtime,
} from "../../dist/lib/attachment-store.mjs";

describe("detectImageExtension", () => {
  it("detects PNG, JPEG, WEBP, GIF from magic bytes", () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    assert.equal(detectImageExtension(png), "png");
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    assert.equal(detectImageExtension(jpeg), "jpg");
    const gif = Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0, 0, 0, 0, 0]);
    assert.equal(detectImageExtension(gif), "gif");
    const webp = Buffer.alloc(12);
    webp.write("RIFF", 0, "ascii");
    webp.write("WEBP", 8, "ascii");
    assert.equal(detectImageExtension(webp), "webp");
  });
});

describe("saveAttachment", () => {
  let root;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "paradius-attach-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("saves three attachments with ordered manifest and files 001–003", async () => {
    const sid = "sess-a";
    const buf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    for (let i = 0; i < 3; i += 1) {
      await saveAttachment({
        sessionId: sid,
        desc: `shot ${String(i)}`,
        buffer: buf,
        ext: "png",
        cwd: root,
      });
    }
    const dir = join(root, ".cursor-session", "attachments", sid);
    const files = (await readdir(dir)).filter((f) => f.endsWith(".png")).sort();
    assert.deepEqual(
      files.map((f) => f.slice(0, 3)),
      ["001", "002", "003"],
    );
    const manifest = JSON.parse(await readFile(join(dir, "manifest.json"), "utf8"));
    assert.equal(manifest.entries.length, 3);
    assert.equal(manifest.entries[2].n, 3);
  });
});

describe("purgeOld", () => {
  let root;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "paradius-purge-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("keeps only the 10 newest sessions older than maxAgeDays when 12 exist", async () => {
    const base = join(root, ".cursor-session", "attachments");
    const old = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
    for (let i = 0; i < 12; i += 1) {
      const id = `s-${String(i).padStart(2, "0")}`;
      const d = join(base, id);
      await mkdir(d, { recursive: true });
      await writeFile(join(d, "manifest.json"), '{"entries":[]}\n');
      const t = new Date(old.getTime() + i * 60_000);
      await setDirMtime(d, t);
    }
    const removed = await purgeOld({
      cwd: root,
      maxAgeDays: 30,
      maxSessions: 10,
      currentSessionId: "current",
    });
    assert.equal(removed.length, 2);
    const remaining = await readdir(base);
    assert.equal(remaining.length, 10);
  });
});
