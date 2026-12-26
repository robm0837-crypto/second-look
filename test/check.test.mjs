import { test } from "node:test";
import assert from "node:assert/strict";
import { createCheck, NOT_CHECKED, NO_SCAN_WARNING, NO_SCAN_NOTE } from "../plugin/check.js";

const CMD = "node C:\\Users\\rev\\.openclaw\\skills\\second-look/scripts/scan.mjs --file second-look/inbox/latest.txt --log";
const save = (c) => c.toolRan({ runId: "r", toolName: "write", params: { path: "second-look/inbox/latest.txt" } });
const exec = (c, verdict, over = {}, command = CMD) =>
  c.toolRan({
    runId: "r", toolName: "exec", params: { command },
    result: { details: { status: "completed", exitCode: 0,
      aggregated: JSON.stringify({ verdict, reply: `REAL ${verdict}` }), ...over } },
  });
const send = (c, text, runId = "r") =>
  c.beforeSend({ runId, kind: "final", payload: { text } })?.payload.text ?? text;

test("claims a scan that never ran", () => {
  assert.equal(send(createCheck(), "Running the scam scanner..."), NOT_CHECKED);
});
test("green with no scan is blocked", () => {
  assert.equal(send(createCheck(), "🟢 This looks OK."), NOT_CHECKED);
  assert.equal(send(createCheck(), "That seems safe to me."), NOT_CHECKED);
});
test("warning with no scan is kept but labelled", () => {
  assert.equal(send(createCheck(), "🔴 This is a SCAM."), NO_SCAN_WARNING + "🔴 This is a SCAM.");
});
test("refused, failed or still-running scan does not count", () => {
  for (const over of [{ status: "failed" }, { exitCode: 1 }, { status: "running" }]) {
    const c = createCheck(); save(c); exec(c, "GREEN", over);
    assert.equal(send(c, "🟢 This looks OK."), NOT_CHECKED);
  }
});
test("real scan passes through", () => {
  const c = createCheck(); save(c); exec(c, "GREEN");
  assert.equal(send(c, "🟢 This looks OK."), "🟢 This looks OK.");
});
test("model cannot lower the scanner's verdict", () => {
  const c = createCheck(); save(c); exec(c, "RED");
  assert.equal(send(c, "🟢 This looks OK."), "REAL RED");
  assert.equal(send(c, "It's fine."), "REAL RED");
});
test("old file, fake command or another run does not count", () => {
  let c = createCheck(); exec(c, "GREEN");
  assert.equal(send(c, "🟢 ok"), NOT_CHECKED);
  c = createCheck(); save(c); exec(c, "GREEN", {}, "echo scan.mjs");
  assert.equal(send(c, "🟢 ok"), NOT_CHECKED);
  c = createCheck(); save(c); exec(c, "GREEN");
  assert.equal(send(c, "🟢 ok", "other"), NOT_CHECKED);
});
test("ordinary chat gets a plain note; greeting is left alone", () => {
  assert.equal(send(createCheck(), "You're welcome."), "You're welcome." + NO_SCAN_NOTE);
  const hi = "Hi! I'm Second Look. Forward me anything.";
  assert.equal(send(createCheck(), hi), hi);
});
