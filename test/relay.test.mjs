import { test } from "node:test";
import assert from "node:assert/strict";
import { attribute, field, fields, fromDsn, rewrite } from "../sentry/relay.mjs";

const span = (name, attrs = {}) =>
  field(2, Buffer.concat([field(5, name), ...Object.entries(attrs).map(([k, v]) => attribute(k, v))]));
const request = (...spans) => field(1, field(2, Buffer.concat(spans)));

function read(buf) {
  const scope = fields(fields(buf)[0].body)[0].body;
  return fields(scope).map((s) => {
    const parts = fields(s.body);
    const attrs = parts
      .filter((f) => f.no === 9)
      .map((f) => fields(f.body))
      .map(([k, v]) => [k.body.toString(), fields(v.body)[0].body.toString()]);
    return { name: parts.find((f) => f.no === 5).body.toString(), attrs: Object.fromEntries(attrs) };
  });
}

test("drops the summary span that repeats token counts", () => {
  const out = read(
    rewrite(
      request(
        span("openclaw.model.call", { "gen_ai.operation.name": "chat" }),
        span("openclaw.model.usage", { "gen_ai.operation.name": "chat" }),
      ),
    ),
  );
  assert.deepEqual(out.map((s) => s.name), ["openclaw.model.call"]);
});

test("marks the run as an agent run and names the agent", () => {
  const [run] = read(rewrite(request(span("openclaw.run", { "openclaw.outcome": "completed" }))));
  assert.deepEqual(run.attrs, {
    "openclaw.outcome": "completed",
    "gen_ai.operation.name": "invoke_agent",
    "gen_ai.agent.name": "second-look",
  });
});

test("keeps long content intact and leaves non-AI spans alone", () => {
  const text = "x".repeat(200_000);
  const out = read(
    rewrite(request(span("openclaw.model.call", { "gen_ai.operation.name": "chat", body: text }), span("openclaw.exec"))),
  );
  assert.equal(out[0].attrs.body, text);
  assert.deepEqual(out[1].attrs, {});
});

test("sends nothing when only housekeeping spans are left", () => {
  assert.equal(rewrite(request(span("openclaw.gateway.rpc.handler"), span("openclaw.diagnostic.phase"))), null);
});

test("builds the Sentry address from a DSN", () => {
  assert.deepEqual(fromDsn("https://abc@o1.ingest.us.sentry.io/42"), {
    url: "https://o1.ingest.us.sentry.io/api/42/integration/otlp/v1/traces",
    auth: "sentry sentry_key=abc",
  });
});
