import assert from "node:assert/strict";
import { mkdir, rm } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createDashboardServer } from "../../dist/dashboard/server.mjs";

function getWithHost(url, hostHeader) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = http.request(
      {
        hostname: u.hostname,
        port: u.port,
        path: `${u.pathname}${u.search}`,
        method: "GET",
        headers: { Host: hostHeader },
      },
      (res) => {
        resolve({ status: res.statusCode ?? 0 });
      },
    );
    req.on("error", reject);
    req.end();
  });
}

async function getJson(url, headers = {}) {
  const r = await fetch(url, { headers });
  return {
    status: r.status,
    body: r.status === 200 || r.status >= 400 ? await r.json().catch(() => null) : null,
  };
}

test("server rejects missing bearer on /api/overview with 401", async () => {
  const cwd = join(tmpdir(), `pdx-auth-${Date.now()}`);
  await mkdir(cwd, { recursive: true });
  const s = await createDashboardServer({ cwd });
  try {
    const r = await getJson(`${s.url}/api/overview`);
    assert.equal(r.status, 401);
  } finally {
    await s.close();
    await rm(cwd, { recursive: true });
  }
});

test("server allows /api/overview with correct bearer", async () => {
  const cwd = join(tmpdir(), `pdx-auth2-${Date.now()}`);
  await mkdir(cwd, { recursive: true });
  const s = await createDashboardServer({ cwd });
  try {
    const r = await getJson(`${s.url}/api/overview`, { Authorization: `Bearer ${s.token}` });
    assert.equal(r.status, 200);
  } finally {
    await s.close();
    await rm(cwd, { recursive: true });
  }
});

test("server rejects Host header evil.example with 421", async () => {
  const cwd = join(tmpdir(), `pdx-auth3-${Date.now()}`);
  await mkdir(cwd, { recursive: true });
  const s = await createDashboardServer({ cwd });
  try {
    const r = await getWithHost(`${s.url}/api/health`, "evil.example");
    assert.equal(r.status, 421);
  } finally {
    await s.close();
    await rm(cwd, { recursive: true });
  }
});

test("HTML root does NOT require bearer (so browser can load)", async () => {
  const cwd = join(tmpdir(), `pdx-auth4-${Date.now()}`);
  await mkdir(cwd, { recursive: true });
  const s = await createDashboardServer({ cwd });
  try {
    const r = await fetch(`${s.url}/`);
    assert.equal(r.status, 200);
  } finally {
    await s.close();
    await rm(cwd, { recursive: true });
  }
});
