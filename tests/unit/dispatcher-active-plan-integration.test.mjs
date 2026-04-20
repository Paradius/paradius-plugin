import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { PrintClient } from "../../dist/dispatcher/print-client.mjs";
import { runDispatch } from "../../dist/dispatcher/session.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MOCK_OK = resolve(__dirname, "..", "fixtures", "mock-print.mjs");
const MOCK_PLAN = resolve(__dirname, "..", "fixtures", "mock-print-planner-plan.mjs");
const MOCK_FAIL = resolve(__dirname, "..", "fixtures", "mock-print-exit-error.mjs");

const SESS = "active-plan-sess";

function clientFactoryFor(mockPath) {
  return (opts) => new PrintClient({ ...opts, command: "node", args: [mockPath] });
}

async function setupSandbox() {
  const cwd = await mkdtemp(join(tmpdir(), "paradius-ap-disp-"));
  const assetsDir = join(cwd, "assets");
  await mkdir(join(assetsDir, "agents"), { recursive: true });
  await mkdir(join(assetsDir, "rules", "core"), { recursive: true });
  await writeFile(join(assetsDir, "agents", "implementer.md"), "Impl body", "utf8");
  await writeFile(join(assetsDir, "agents", "planner.md"), "Planner stub", "utf8");
  await writeFile(join(assetsDir, "rules", "core", "a.mdc"), "CORE", "utf8");
  return { cwd, assetsDir };
}

describe("dispatcher active_plan integration", () => {
  let sandbox;

  beforeEach(async () => {
    sandbox = await setupSandbox();
  });

  afterEach(async () => {
    await rm(sandbox.cwd, { recursive: true, force: true });
  });

  it("planner dispatch with plan JSON sets budget.active_plan", async () => {
    const { cwd, assetsDir } = sandbox;
    const out = await runDispatch(
      { role: "planner", task: "make a plan" },
      {
        cwd,
        assetsDir,
        clientFactory: clientFactoryFor(MOCK_PLAN),
        env: { ...process.env, PARADIUS_SESSION_ID: SESS },
      },
    );
    assert.equal(out.ok, true);
    assert.ok(out.plan);
    const raw = JSON.parse(
      await readFile(join(cwd, ".cursor-session/budget", `${SESS}.json`), "utf8"),
    );
    assert.ok(raw.active_plan);
    assert.equal(raw.active_plan.path, ".cursor-session/active-plan-sess/plan.md");
    assert.equal(raw.active_plan.subtasks.length, 2);
    assert.equal(raw.active_plan.subtasks[0].status, "pending");
    assert.equal(raw.active_plan.subtasks[1].status, "pending");
  });

  it("implementer with subtaskId marks subtask done and sets breadcrumb_path", async () => {
    const { cwd, assetsDir } = sandbox;
    const p = await runDispatch(
      { role: "planner", task: "plan" },
      {
        cwd,
        assetsDir,
        clientFactory: clientFactoryFor(MOCK_PLAN),
        env: { ...process.env, PARADIUS_SESSION_ID: SESS },
      },
    );
    assert.equal(p.ok, true);
    const impl = await runDispatch(
      { role: "implementer", task: "do 1.1", subtaskId: "1.1" },
      {
        cwd,
        assetsDir,
        clientFactory: clientFactoryFor(MOCK_OK),
        env: { ...process.env, PARADIUS_SESSION_ID: SESS },
      },
    );
    assert.equal(impl.ok, true);
    const raw = JSON.parse(
      await readFile(join(cwd, ".cursor-session/budget", `${SESS}.json`), "utf8"),
    );
    const st = raw.active_plan.subtasks.find((s) => s.id === "1.1");
    assert.equal(st.status, "done");
    assert.ok(st.breadcrumb_path);
  });

  it("implementer failure marks subtask failed", async () => {
    const { cwd, assetsDir } = sandbox;
    await runDispatch(
      { role: "planner", task: "plan" },
      {
        cwd,
        assetsDir,
        clientFactory: clientFactoryFor(MOCK_PLAN),
        env: { ...process.env, PARADIUS_SESSION_ID: SESS },
      },
    );
    const impl = await runDispatch(
      { role: "implementer", task: "fail 1.2", subtaskId: "1.2" },
      {
        cwd,
        assetsDir,
        clientFactory: clientFactoryFor(MOCK_FAIL),
        env: { ...process.env, PARADIUS_SESSION_ID: SESS },
      },
    );
    assert.equal(impl.ok, false);
    const raw = JSON.parse(
      await readFile(join(cwd, ".cursor-session/budget", `${SESS}.json`), "utf8"),
    );
    const st = raw.active_plan.subtasks.find((s) => s.id === "1.2");
    assert.equal(st.status, "failed");
  });

  it("implementer without subtaskId does not change active_plan subtasks", async () => {
    const { cwd, assetsDir } = sandbox;
    await runDispatch(
      { role: "planner", task: "plan" },
      {
        cwd,
        assetsDir,
        clientFactory: clientFactoryFor(MOCK_PLAN),
        env: { ...process.env, PARADIUS_SESSION_ID: SESS },
      },
    );
    await runDispatch(
      { role: "implementer", task: "work" },
      {
        cwd,
        assetsDir,
        clientFactory: clientFactoryFor(MOCK_OK),
        env: { ...process.env, PARADIUS_SESSION_ID: SESS },
      },
    );
    const raw = JSON.parse(
      await readFile(join(cwd, ".cursor-session/budget", `${SESS}.json`), "utf8"),
    );
    for (const s of raw.active_plan.subtasks) {
      assert.equal(s.status, "pending");
    }
  });

  it("invalid subtaskId logs and dispatch still completes ok", async () => {
    const { cwd, assetsDir } = sandbox;
    await runDispatch(
      { role: "planner", task: "plan" },
      {
        cwd,
        assetsDir,
        clientFactory: clientFactoryFor(MOCK_PLAN),
        env: { ...process.env, PARADIUS_SESSION_ID: SESS },
      },
    );
    const chunks = [];
    const orig = process.stderr.write.bind(process.stderr);
    process.stderr.write = (chunk, enc, cb) => {
      chunks.push(typeof chunk === "string" ? chunk : chunk.toString());
      return orig(chunk, enc, cb);
    };
    try {
      const impl = await runDispatch(
        { role: "implementer", task: "work", subtaskId: "no-such-id" },
        {
          cwd,
          assetsDir,
          clientFactory: clientFactoryFor(MOCK_OK),
          env: { ...process.env, PARADIUS_SESSION_ID: SESS },
        },
      );
      assert.equal(impl.ok, true);
      const errText = chunks.join("");
      assert.match(errText, /updateSubtaskStatus failed/);
      assert.match(errText, /not found/);
    } finally {
      process.stderr.write = orig;
    }
  });
});
