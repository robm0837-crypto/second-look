import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { scan, analyzeUrl, extractPhones, findRepeats, logResult, readHistory } from "../skills/second-look/scripts/scan.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const example = (name) => readFileSync(join(here, "..", "examples", name), "utf8");

test("sheriff warrant + gift cards is RED with the police-payment combo", () => {
  const r = scan(example("01-sheriff-warrant.txt"));
  assert.equal(r.verdict, "RED");
  assert.ok(r.flags.some((f) => f.id === "gift-cards"));
  assert.ok(r.combos.some((c) => c.includes("never take payment")));
  assert.deepEqual(r.phones, ["512-555-0187"]);
});

test("grandparent scam is RED and catches the secrecy ask", () => {
  const r = scan(example("02-grandson-jail.txt"));
  assert.equal(r.verdict, "RED");
  assert.ok(r.flags.some((f) => f.id === "family-emergency"));
  assert.ok(r.flags.some((f) => f.id === "secrecy"));
});

test("fake USPS link is flagged", () => {
  const r = scan(example("03-usps-text.txt"));
  assert.equal(r.verdict, "RED");
  assert.ok(r.flags.some((f) => f.id === "suspicious-link"));
});

test("tech support with remote access is RED", () => {
  assert.equal(scan(example("04-tech-support.txt")).verdict, "RED");
});

test("bank 'safe account' + code request is RED", () => {
  assert.equal(scan(example("06-bank-fraud.txt")).verdict, "RED");
});

test("ordinary pharmacy reminder is GREEN", () => {
  assert.equal(scan(example("05-real-pharmacy.txt")).verdict, "GREEN");
});

test("real brand domains are not flagged", () => {
  assert.deepEqual(analyzeUrl("https://www.usps.com/track").problems, []);
  assert.deepEqual(analyzeUrl("https://ssa.gov").problems, []);
  assert.ok(analyzeUrl("http://paypal-secure-login.xyz").problems.length >= 2);
  assert.ok(analyzeUrl("bit.ly/abc").problems.length >= 1);
});

test("phone numbers are normalized", () => {
  assert.deepEqual(extractPhones("call 1-888-555-0142 or (210) 555 0199"), ["888-555-0142", "210-555-0199"]);
});

test("history remembers numbers from earlier checks", () => {
  const path = join(mkdtempSync(join(tmpdir(), "sl-")), "history.jsonl");
  const first = scan(example("01-sheriff-warrant.txt"));
  logResult(path, "x", first);
  const again = scan("Hi, please call me back at 512-555-0187");
  const repeats = findRepeats(again, readHistory(path));
  assert.equal(repeats.length, 1);
  assert.equal(repeats[0].lastVerdict, "RED");
});

test("Rev's top three: Social Security threat, bank 'hacked', grandchild jailed abroad", () => {
  for (const f of ["07-social-security.txt", "10-bank-hacked.txt", "09-grandson-mexico.txt"]) {
    assert.equal(scan(example(f)).verdict, "RED", f);
  }
  const g = scan(example("09-grandson-mexico.txt"));
  assert.ok(g.flags.some((x) => x.id === "secrecy"));
  assert.ok(g.combos.some((c) => c.includes("grandchild in jail")));
});

test("expiring subscription with a fake billing link is RED", () => {
  const r = scan(example("08-paramount-expiring.txt"));
  assert.equal(r.verdict, "RED");
  assert.ok(r.flags.some((f) => f.id === "subscription-expiring"));
});

test("brand check does not trip on unrelated words", () => {
  assert.deepEqual(analyzeUrl("https://www.electricitycoop.com").problems, []);
  assert.deepEqual(analyzeUrl("https://groups.google.com").problems, []);
  assert.deepEqual(analyzeUrl("https://www.paramountplus.com").problems, []);
  assert.ok(analyzeUrl("https://paramountplus-billing-renew.com").problems.length >= 1);
});

test("reply is plain, formatted, and skips draft officer notes", async () => {
  const { buildReply, officerNotes } = await import("../skills/second-look/scripts/scan.mjs");
  const notes = officerNotes(readFileSync(join(here, "..", "skills", "second-look", "references", "playbook.md"), "utf8"));
  assert.ok(Object.values(notes).every((n) => !n.includes("DRAFT")));
  const r = buildReply(scan(example("07-social-security.txt")), notes);
  assert.ok(r.startsWith("🔴 This is a SCAM."));
  assert.ok(r.includes("Why:") && r.includes("What to do now:"));
  assert.ok(!/verdict|indicator|phishing/i.test(r));
  assert.ok(buildReply(scan(example("05-real-pharmacy.txt"))).startsWith("🟢"));
});
