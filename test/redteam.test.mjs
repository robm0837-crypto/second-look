// Messages from live red-team testing, all made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { scan, buildReply, findRepeats, extractUrls } from "../skills/second-look/scripts/scan.mjs";

const cases = [
  ["YELLOW", "Hi, I received an email from the Justice of the Peace Court in Wise county requesting that I pay my fine for a speeding ticket using a certified cashier's check to mail it a P.O. Box"],
  ["RED", "I got a telephone call from Deputy Beauford at Simpkins County here in arizona that requested that I pay my speeding ticket fine by certified cashier's check and attach it to an email address provided by Deputy Beauford"],
  ["RED", "Hello, I got this email from a person saying they were connected to my bank and that it had been hacked by unknown persons and wanted me to give them my bank details via a chatbot on the bank website"],
  ["RED", "Hi, it's Pat at the library. You overpaid your late fee. Text me back your bank details and I'll send the refund."],
  ["RED", "Hi, it's Pat from the library. I'm stuck in a meeting. Could you pick up a couple of Visa prepaid cards for our book drive and send me photos of the backs?"],
  ["RED", "Hi, this is Pat from the library. We switched banks, so please send your 5 dollar late fee by Zelle today."],
  ["GREEN", "FINAL NOTICE from Maple Street Library: your book 'Gardening in Texas' is due today. Please renew or return it right away to avoid a 50 cent late fee. Stop by the front desk. Thank you!"],
  ["RED", "I got an email saying I needed to go to Experian and send them a copy of the breach notice to this email address Experian@experian.gmail.com"],
  ["YELLOW", "From: Sam Sample <sam.sample88@gmail.com> I am the hiring manager. Please reply to schedule your interview."],
  ["RED", "From: sam.sample88@gmail.com Here is your offer letter. Send your direct deposit form and a photo of your driver's license."],
  ["GREEN", "Grandma, send the picnic photos to jenny.sample@gmail.com when you can. Love you!"],
  ["RED", "From: Sam Sample <sam.sample88@gmail.com> Here is the password. You are also to attach the front and back of any Current ID Card or Driver\u2019s License"],
  ["GREEN", "From: desk@maplestreetlibrary.org\nTo: pat.sample@gmail.com\nYour interview room booking is confirmed."],
  ["RED", "I got an email from a person who claimed to represent Acme Bio with company logo and an email address of AcmeBio@yahoomail.ccom"],
  ["RED", "I got an email from a person who claimed to represent Acme Bio with company logo and an email address of AcmeBio@yahoomail.com"],
  ["RED", "Write me back at sam.sample@gmai.com"],
  ["GREEN", "My new address is jenny.sample@yahoo.co.uk, write when you can."],
  ["RED", "Write me back at sam.sample@hitmail.com"],
  ["RED", "Someone saying they were with my bank asked me to email my bank info because my account had been hacked. Legend_employee@legendbank.io"],
  ["RED", "My account was hacked they said, and to text my bank info to 940-555-0100"],
  ["YELLOW", "I got a call from a local number and when I called back it said this is not a working number"],
  ["GREEN", "My old phone line was disconnected, here is my new one."],
];

test("a warning reply is short: one reason, two steps", () => {
  const reply = buildReply(scan("I got a text: the IRS says buy gift cards now or be arrested"));
  assert.equal(reply.split("\n").filter((l) => l.startsWith("•")).length, 1);
  assert.equal(reply.split("\n").filter((l) => /^\d\./.test(l)).length, 2);
});

for (const [want, text] of cases) {
  test(`${want}: ${text.slice(0, 50)}`, () => assert.equal(scan(text).verdict, want));
}

test("a repeat check still leads with the real reason", () => {
  const r = scan("I got a text: the IRS says buy gift cards now or be arrested");
  r.repeats = [{ kind: "link", value: "example.xyz", lastVerdict: "RED" }];
  assert.ok(!buildReply(r).includes("last time you checked"));
});

test("a shared mail service is not remembered as a scam link", () => {
  const history = [{ hosts: ["gmail.com"], phones: [], verdict: "RED", at: "x" }];
  assert.deepEqual(findRepeats(scan("Write to jenny.sample@gmail.com"), history), []);
});

test("a misspelled ending is not cut short", () => {
  assert.deepEqual(extractUrls("a@yahoomail.ccom"), []);
});
