// 一時ホームだけを使って点検し、通信の試みも検出する。
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

const script = fileURLToPath(new URL("../envcheck.mjs", import.meta.url));
function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "envcheck-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const dir = path.join(home, "monthly-report");
  const local = path.join(dir, "env", "sample_test.json");
  const env = { HOME: home, USERPROFILE: home, MONTHLY_REPORT_HOME: home, MONTHLY_REPORT_HOST: "test", PATH: "" };
  if (process.platform === "win32") env.SystemRoot = process.env.SystemRoot;
  fs.writeFileSync(path.join(home, "monthly-report.json"), JSON.stringify({ name: "sample" }));
  fs.writeFileSync(path.join(home, "envcheck-endpoint.json"), JSON.stringify({ url: "https://example.invalid", token: "test-only" }));
  const guard = path.join(home, "offline.cjs");
  fs.writeFileSync(guard, "globalThis.fetch = require('node:child_process').spawnSync = () => process.exit(91);");
  const run = (month, ...args) => {
    const result = spawnSync(process.execPath, ["--require", guard, script, "--month", month, ...args], { env, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(fs.readFileSync(local, "utf8"));
  };
  return { dir, local, run };
}

test("提出が翌日成功したら再点検し、変更のない日は保存し直さない", t => {
  const { dir, run } = fixture(t);
  assert.equal(run("2026-11").values["月次報告_直近提出月"], null);
  const state = JSON.stringify({ uploaded: { "2026-11": "2026-12-02" } });
  fs.writeFileSync(path.join(dir, "state.json"), state);
  const updated = run("2026-11");
  assert.equal(updated.values["月次報告_直近提出月"], "2026/11");
  assert.deepEqual(run("2026-11"), updated);
  assert.equal(fs.readFileSync(path.join(dir, "state.json"), "utf8"), state);
});
test("他の月を点検した後も指定月の結果を保存する", t => {
  const { run } = fixture(t);
  for (const month of ["2026-10", "2026-11", "2026-10"]) {
    assert.equal(run(month).entryMonth, month);
  }
});
test("以前の送り先が残っていても通信せず、壊れた保存結果を作り直す", t => {
  const { local, run } = fixture(t);
  run("2026-11", "--no-upload");
  fs.writeFileSync(local, "{");
  assert.equal(run("2026-11").entryMonth, "2026-11");
  assert.equal(run("2026-11", "--force").entryMonth, "2026-11");
});
