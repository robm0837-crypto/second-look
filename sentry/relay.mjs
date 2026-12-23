#!/usr/bin/env node
// Second Look: a small local relay between OpenClaw and Sentry.
//
// OpenClaw's diagnostics-otel plugin already describes model and tool calls the
// way Sentry's Agent Tracing expects, with two gaps:
//
//   1. Every run also emits an `openclaw.model.usage` summary span that repeats
//      the token counts of its `openclaw.model.call` spans. Sentry counts both,
//      so calls, tokens and cost come out too high. The relay drops the summary.
//   2. No span is marked as an agent run, so "Agent Runs" stays empty. The relay
//      labels `openclaw.run` as `invoke_agent` and names the agent.
//
// It also drops gateway housekeeping spans, which are not part of a scam check.
// Everything else is forwarded unchanged. No dependencies.
//
// Usage: SENTRY_DSN=<your DSN> node sentry/relay.mjs
// Then point diagnostics.otel.tracesEndpoint at http://127.0.0.1:4319/v1/traces

import { createServer } from "node:http";
import { gunzipSync } from "node:zlib";
import { pathToFileURL } from "node:url";

const DROP = /^openclaw\.(model\.usage$|diagnostic\.phase$|gateway\.)/;

// --- Just enough protobuf to edit an OTLP trace request ---------------------

function readVarint(buf, pos) {
  let value = 0n;
  let shift = 0n;
  for (;;) {
    if (pos >= buf.length) throw new Error("truncated protobuf");
    const byte = buf[pos++];
    value |= BigInt(byte & 0x7f) << shift;
    if (byte < 0x80) return [Number(value), pos];
    shift += 7n;
  }
}

function varint(value) {
  const out = [];
  while (value > 0x7f) {
    out.push((value % 128) | 0x80);
    value = Math.floor(value / 128);
  }
  out.push(value);
  return Buffer.from(out);
}

/** Split a message into fields. `raw` is the whole field, `body` its payload. */
export function fields(buf) {
  const out = [];
  let pos = 0;
  while (pos < buf.length) {
    const start = pos;
    let tag;
    [tag, pos] = readVarint(buf, pos);
    const wire = tag & 7;
    let body = null;
    if (wire === 0) [, pos] = readVarint(buf, pos);
    else if (wire === 1) pos += 8;
    else if (wire === 5) pos += 4;
    else if (wire === 2) {
      let length;
      [length, pos] = readVarint(buf, pos);
      body = buf.subarray(pos, pos + length);
      pos += length;
    } else throw new Error(`unsupported wire type ${wire}`);
    if (pos > buf.length) throw new Error("truncated protobuf");
    out.push({ no: tag >>> 3, raw: buf.subarray(start, pos), body });
  }
  return out;
}

export function field(no, body) {
  const bytes = Buffer.isBuffer(body) ? body : Buffer.from(body);
  return Buffer.concat([varint(no * 8 + 2), varint(bytes.length), bytes]);
}

/** A span attribute (Span field 9) holding a string. */
export const attribute = (key, value) =>
  field(9, Buffer.concat([field(1, key), field(2, field(1, value))]));

// --- The edits ---------------------------------------------------------------

function editSpan(span, agent) {
  const parts = fields(span);
  const name = parts.find((f) => f.no === 5)?.body?.toString() ?? "";
  if (DROP.test(name)) return null;

  const keys = parts
    .filter((f) => f.no === 9)
    .map((f) => fields(f.body).find((k) => k.no === 1)?.body?.toString());
  const extra = [];
  if (name === "openclaw.run" && !keys.includes("gen_ai.operation.name")) {
    extra.push(attribute("gen_ai.operation.name", "invoke_agent"));
  }
  const isAiSpan = extra.length > 0 || keys.includes("gen_ai.operation.name");
  if (isAiSpan && !keys.includes("gen_ai.agent.name")) {
    extra.push(attribute("gen_ai.agent.name", agent));
  }
  return Buffer.concat([span, ...extra]);
}

/** Rewrite an ExportTraceServiceRequest. Returns null if no spans are left. */
export function rewrite(request, agent = "second-look") {
  let kept = 0;
  // Rebuild `no` children with `edit`, copying every other field as it is.
  const mapChildren = (buf, no, edit) =>
    Buffer.concat(
      fields(buf).map((f) => {
        if (f.no !== no || !f.body) return f.raw;
        const body = edit(f.body);
        return body ? field(no, body) : Buffer.alloc(0);
      }),
    );
  const out = mapChildren(request, 1, (resourceSpans) =>
    mapChildren(resourceSpans, 2, (scopeSpans) =>
      mapChildren(scopeSpans, 2, (span) => {
        const edited = editSpan(span, agent);
        if (edited) kept += 1;
        return edited;
      }),
    ),
  );
  return kept ? out : null;
}

/** Turn a Sentry DSN into its OTLP traces address and auth header. */
export function fromDsn(dsn) {
  const url = new URL(dsn);
  const project = url.pathname.replace(/^\//, "");
  if (!url.username || !project) throw new Error("SENTRY_DSN is not a valid DSN");
  return {
    url: `${url.protocol}//${url.host}/api/${project}/integration/otlp/v1/traces`,
    auth: `sentry sentry_key=${url.username}`,
  };
}

export function createRelay({ dsn, agent }) {
  const target = fromDsn(dsn);
  return createServer(async (req, res) => {
    const reply = (status, text = "") => {
      res.writeHead(status);
      res.end(text);
    };
    if (req.method !== "POST" || req.url !== "/v1/traces") return reply(404);
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      let body = Buffer.concat(chunks);
      if (req.headers["content-encoding"] === "gzip") body = gunzipSync(body);

      const edited = rewrite(body, agent);
      if (!edited) return reply(200);
      const upstream = await fetch(target.url, {
        method: "POST",
        headers: {
          "content-type": "application/x-protobuf",
          "x-sentry-auth": target.auth,
        },
        body: edited,
      });
      const text = await upstream.text();
      console.log(`${new Date().toISOString()} sent ${edited.length} bytes, Sentry said ${upstream.status}`);
      reply(upstream.status, text);
    } catch (error) {
      console.error(`${new Date().toISOString()} ${error.message}`);
      reply(502, "relay error");
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { SENTRY_DSN, RELAY_PORT = "4319", AGENT_NAME = "second-look" } = process.env;
  if (!SENTRY_DSN) {
    console.error("Set SENTRY_DSN to your Sentry project's DSN first.");
    process.exit(1);
  }
  createRelay({ dsn: SENTRY_DSN, agent: AGENT_NAME }).listen(Number(RELAY_PORT), "127.0.0.1", () =>
    console.log(`Relay listening on http://127.0.0.1:${RELAY_PORT}/v1/traces`),
  );
}
