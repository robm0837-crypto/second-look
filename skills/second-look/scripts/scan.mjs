#!/usr/bin/env node
// Second Look: red-flag scanner for suspicious calls, texts and emails.
//
// Deterministic, offline, no dependencies. OpenClaw runs this through the
// `exec` tool, then explains the result in plain language using the playbook.
//
// Usage:
//   node scan.mjs --file <path-to-message.txt> [--log] [--history <path>]
//   node scan.mjs --text "message text" [--log]
//
// Prints one JSON object to stdout.

import { readFileSync, appendFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

// ---------------------------------------------------------------------------
// Red-flag rules. Each `id` matches a section in references/playbook.md.
// weight: how strongly this alone points to a scam (1 = mild, 5 = near-certain)
// ---------------------------------------------------------------------------
export const RULES = [
  {
    id: "gift-cards",
    label: "Asks for payment in gift cards",
    weight: 5,
    patterns: [
      /\bgift ?cards?\b/i,
      /\b(pre-?paid|green ?dot)\b[^.?!]{0,15}\bcards?\b|\bmoneypak\b/i,
      /\b(google ?play|apple|itunes|steam|target|walmart|amazon|ebay|vanilla)\s+(gift\s+)?cards?\b/i,
      /\b(scratch|read me) (off )?the (numbers|code)s?\b/i,
    ],
  },
  {
    id: "crypto-wire-cash",
    label: "Asks for crypto, wire transfer, payment app or cash pickup",
    weight: 5,
    patterns: [
      /\b(bitcoin|crypto(currency)?|btc|usdt|tether)\b/i,
      /\bbitcoin\s*atm\b|\bcrypto\s*(atm|kiosk)\b/i,
      /\bwire (the )?(money|funds|transfer)\b|\bwestern union\b|\bmoneygram\b/i,
      /\b(zelle|venmo|cash ?app)\b/i,
      /\b(courier|driver|someone) (will|is going to|to) (come|pick ?up|collect)\b/i,
      /\bcash in (an? )?(envelope|box|package)\b|\bmail (the )?cash\b/i,
      /\bwithdraw (cash|money)\b/i,
    ],
  },
  {
    id: "arrest-warrant",
    label: "Threatens arrest, a warrant, or jail",
    weight: 5,
    patterns: [
      /\b(arrest|bench) warrant\b/i,
      /\bwarrant (out )?for your arrest\b/i,
      /\b(you will be|you'?ll be|be) (arrested|taken into custody|jailed)\b/i,
      /\bmissed (your )?jury duty\b|\bfailure to appear\b/i,
      /\bpay (a |the )?(fine|bond|bail) (now|today|immediately)\b/i,
    ],
  },
  {
    id: "law-enforcement-impersonation",
    label: "Claims to be police, sheriff, a court or a federal agent",
    weight: 3,
    patterns: [
      /\b(sheriff'?s? (office|department)|police department|deputy|sergeant|lieutenant|detective|officer)\b/i,
      /\b(fbi|dea|u\.?s\.? marshals?|federal agent|homeland security|border patrol|interpol)\b/i,
      /\b(clerk of (the )?court|district court|magistrate)\b/i,
      /\bbadge (number|#)\b/i,
      /\bjustice of the peace\b/i,
    ],
  },
  {
    id: "government-impersonation",
    label: "Claims to be IRS, Social Security, Medicare or another agency",
    weight: 3,
    patterns: [
      /\b(irs|internal revenue)\b/i,
      /\bsocial security (administration|number (has been|is) (suspended|compromised|blocked))\b|\bssa\b/i,
      /\b(social security|ssa)\b.*\b(benefits?|payments?|checks?) (will be |are being |have been )?(suspended|stopped|cut off|frozen|terminated|cancell?ed)\b/is,
      /\b(benefits?|payments?) (will be |are being |have been )?(suspended|stopped|cut off|frozen)\b/i,
      /\b(social security number|ssn) (was |has been |is )?(linked|connected|tied) to\b/i,
      /\bmedicare\b|\bmedicaid\b/i,
      /\b(treasury department|ftc|federal trade commission|department of justice)\b/i,
    ],
  },
  {
    id: "family-emergency",
    label: "Family member in trouble (the grandparent scam)",
    weight: 4,
    patterns: [
      /\b(grandma|grandpa|grandmother|grandfather|nana|papa|granny)\b.*\b(it'?s me|help|jail|accident|trouble)\b/i,
      /\bit'?s (me|your (grandson|granddaughter|grandchild|nephew|niece))\b/i,
      /\b(your (grandson|granddaughter|son|daughter|nephew|niece)) (is|was|has been) (in jail|arrested|in an accident|in the hospital|detained)\b/i,
      /\b(car accident|hit a pregnant|bail money|public defender)\b/i,
      /\b(jail|arrested|detained|locked up)\b.*\b(mexico|canada|overseas|abroad|another country|foreign country|embassy)\b/is,
      /\b(flight|ticket|plane) (back )?home\b/i,
      /\bi (lost|broke) my phone\b|\bthis is my new number\b/i,
    ],
  },
  {
    id: "secrecy",
    label: "Tells you to keep it secret or not to hang up",
    weight: 4,
    patterns: [
      /\b(don'?t|do not|please don'?t) (tell|call|contact) (anyone|anybody|mom|dad|my (mom|dad|parents)|your (family|kids|son|daughter|bank|husband|wife))\b/i,
      /\b(keep (this|it) (secret|confidential|between us))\b/i,
      /\bgag order\b/i,
      /\bnot to tell (his|her|their|your|my) (parents|mom|dad|mother|father|family|wife|husband)\b/i,
      /\b(stay|remain) on the (line|phone)\b|\b(don'?t|do not) hang up\b/i,
      /\bif the (bank|teller) asks\b|\btell (them|the bank) it'?s for\b/i,
    ],
  },
  {
    id: "certified-funds",
    label: "Asks for a cashier's check or money order",
    weight: 1,
    patterns: [/\bcashier'?s ch(eck|eque)\b|\bcertified (check|funds)\b|\bmoney order\b/i],
  },
  {
    id: "overpayment-refund",
    label: "Says you overpaid and offers a refund",
    weight: 3,
    patterns: [/\byou (have |'ve )?over-?paid\b|\boverpayment\b/i],
  },
  {
    id: "dead-callback",
    label: "The number that called does not work when called back",
    weight: 4,
    patterns: [
      /\b(call(ed|ing)?|callback|caller)\b[\s\S]{0,100}\b(not (a )?(working|valid) number|not in service|(has been |was |is )?disconnected|number (does not|doesn'?t) work)\b/i,
    ],
  },
  {
    id: "urgency",
    label: "Pressure to act right now",
    weight: 2,
    patterns: [
      /\b(immediately|right now|right away|urgent(ly)?|act now|final (notice|warning)|last chance)\b/i,
      /\bwithin (the next )?\d+ (minutes|hours)\b|\b(today|tonight) only\b/i,
      /\b(will be|is being) (suspended|closed|locked|terminated|cancell?ed)\b/i,
    ],
  },
  {
    id: "tech-support",
    label: "Fake tech support or a computer virus warning",
    weight: 4,
    patterns: [
      /\b(microsoft|apple|windows|norton|mcafee|geek squad) (support|security|technician|team)\b/i,
      /\byour (computer|device|pc|ip address) (has been|is) (hacked|infected|compromised)\b/i,
      /\b(virus|malware|trojan) (detected|found)\b/i,
    ],
  },
  {
    id: "remote-access",
    label: "Wants to connect to your computer or phone remotely",
    weight: 4,
    patterns: [
      /\b(anydesk|teamviewer|ultraviewer|remote access|logmein|screenconnect|quick ?assist)\b/i,
      /\b(download|install) (this|an?) (app|program|software)\b/i,
    ],
  },
  {
    id: "bank-fraud-department",
    label: "Fake bank fraud alert asking you to move or 'protect' money",
    weight: 3,
    patterns: [
      /\bfraud (department|team|alert)\b/i,
      /\bmy (bank )?account (had been|has been|was|got|is) (hacked|compromised|breached)\b/i,
      /\bbank\b[^.?!]{0,60}\b(had been|has been|was|got) (hacked|compromised|breached)\b/i,
      /\bsuspicious (activity|charges?|transactions?) (on|in|with) your (bank |checking |savings )?(account|card)\b/i,
      /\b(move|transfer) (your )?(money|funds|savings) (to|into) (a )?(safe|secure|new|protected) account\b/i,
      /\bverify (your )?(bank )?(account|card)\b/i,
      /\byour (bank )?account (has been|was|is) (hacked|compromised|breached|accessed)\b/i,
      /\b(confirm|provide|send|need) (us |me )?(your )?(bank(ing)? (info(rmation)?|details)|account (number|details))\b/i,
    ],
  },
  {
    id: "asks-for-codes-or-personal-info",
    label: "Asks for a code, password, PIN or Social Security number",
    weight: 4,
    patterns: [
      /\b(verification|security|one[- ]time|6[- ]digit) code\b/i,
      /\b(give|send|text|e-?mail|call( in)?( with)?|share|confirm|verify|provide|tell|read|reply with)\b[^.?!]{0,30}\bbank(ing)? (details|info(rmation)?)\b/i,
      /\b(read|give|tell) me the code\b|\bcode (we|i) (just )?(sent|texted)\b/i,
      /\b(give|send|provide|confirm|tell|read|need|enter|verify|reply with|including)\b[^.?!]{0,40}\b(pin|password|passcode|social security number|ssn|account number|routing number)\b/i,
    ],
  },
  {
    id: "prize-lottery",
    label: "You won a prize or lottery you never entered",
    weight: 4,
    patterns: [
      /\b(you('ve| have)? won|winner|congratulations)\b.*\b(prize|lottery|sweepstakes|jackpot|\$\d)/i,
      /\b(publishers clearing house|jamaican lottery|mega millions winner)\b/i,
      /\b(processing|release|customs|tax) fee\b/i,
    ],
  },
  {
    id: "romance",
    label: "Online sweetheart who needs money",
    weight: 3,
    patterns: [
      /\b(my love|my darling|sweetheart|honey)\b.*\b(money|send|help|fee|ticket|stuck|customs)\b/i,
      /\b(oil rig|deployed overseas|stationed abroad|peacekeeping)\b/i,
      /\b(plane ticket|visa fee|customs fee) to (come )?(see|visit|meet) you\b/i,
    ],
  },
  {
    id: "subscription-expiring",
    label: "Says a subscription is expiring and wants your payment info",
    weight: 3,
    patterns: [
      /\b(amazon prime|prime (membership|video)|paramount\+?|netflix|hulu|disney\+?|spotify|peacock|max|youtube (tv|premium)|norton|mcafee|geek squad)\b.*\b(expir|suspend|renew|cancel|on hold|declined|failed|billing)/is,
      /\b(membership|subscription|account) (will |is about to |has )?(expire|expired|be suspended|be cancell?ed|be put on hold)\b/i,
      /\b(update|confirm|verify) (your )?(payment|billing|card) (info(rmation)?|details|method)\b/i,
      /\b(auto[- ]?renew(al|ed)?|renewal) (of|for|charge)\b/i,
    ],
  },
  {
    id: "delivery-toll-text",
    label: "Package, toll or delivery text with a link",
    weight: 2,
    patterns: [
      /\b(usps|ups|fedex|dhl|package|parcel|shipment)\b.*\b(unable to deliver|on hold|redeliver|address (issue|incomplete)|update)\b/i,
      /\b(unpaid toll|toll (balance|violation)|e-?zpass|sunpass|txtag|ntta)\b/i,
    ],
  },
];

// Big brands that scammers imitate in web addresses.
const BRANDS = [
  "paypal", "amazon", "apple", "microsoft", "netflix", "chase", "wellsfargo",
  "bankofamerica", "citi", "usps", "ups", "fedex", "irs", "ssa", "medicare",
  "costco", "walmart", "zelle", "venmo", "geeksquad", "norton", "mcafee",
  "paramount", "hulu", "disney", "spotify", "primevideo", "socialsecurity",
];
// Real sites whose names don't follow the brand.com pattern.
const OFFICIAL = new Set([
  "paramountplus.com", "disneyplus.com", "primevideo.com", "socialsecurity.gov",
  "bankofamerica.com", "wellsfargo.com", "chase.com", "citi.com", "citibank.com",
  "usps.com", "ups.com", "fedex.com", "irs.gov", "ssa.gov", "medicare.gov",
  "amazon.com", "apple.com", "icloud.com", "microsoft.com", "live.com", "outlook.com",
  "paypal.com", "netflix.com", "hulu.com", "spotify.com", "zellepay.com", "venmo.com",
  "costco.com", "walmart.com", "geeksquad.com", "bestbuy.com", "norton.com", "mcafee.com",
]);
const SHORTENERS = [
  "bit.ly", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd", "buff.ly",
  "rebrand.ly", "cutt.ly", "shorturl.at", "rb.gy", "t.ly",
];
const RISKY_TLDS = [
  "xyz", "top", "icu", "click", "buzz", "info", "live", "shop", "online",
  "site", "vip", "cc", "tk", "ml", "ga", "cf", "gq", "rest", "cfd", "sbs",
];

// ---------------------------------------------------------------------------

export function extractUrls(text) {
  const re = /\b((?:https?:\/\/|www\.)[^\s<>"')]+|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|us|gov|info|xyz|top|icu|click|buzz|live|shop|online|site|vip|cc|tk|ml|ga|cf|gq|ly|co|io|me|rest|cfd|sbs)(?![a-z0-9])(?:\/[^\s<>"')]*)?)/gi;
  const out = new Set();
  for (const m of text.matchAll(re)) out.add(m[1].replace(/[.,;:!?]+$/, ""));
  return [...out];
}

export function hostOf(url) {
  try {
    const u = new URL(/^https?:\/\//i.test(url) ? url : `http://${url}`);
    return u.hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function analyzeUrl(url) {
  const host = hostOf(url);
  const problems = [];
  if (!host) return { url, host: null, problems: ["could not read this web address"] };
  const labels = host.split(".");
  const tld = labels.at(-1);
  const registered = labels.slice(-2).join(".");
  const tokens = host.split(/[.-]/);

  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) problems.push("uses a bare number address instead of a company name");
  if (host.includes("xn--")) problems.push("uses look-alike foreign letters (punycode)");
  if (SHORTENERS.includes(registered) || SHORTENERS.includes(host)) problems.push("is a link shortener that hides the real destination");
  if (RISKY_TLDS.includes(tld)) problems.push(`ends in ".${tld}", which real banks and agencies almost never use`);
  if (tld === "gov" && !/\.gov$/.test(host)) problems.push("pretends to be a government site");

  for (const brand of BRANDS) {
    const realDomain = new RegExp(`(^|\\.)${brand}\\.(com|gov|org|net)$`);
    const mentions = tokens.some((t) => t === brand || (brand.length >= 5 && (t.startsWith(brand) || t.endsWith(brand))));
    if (mentions && !realDomain.test(host) && !OFFICIAL.has(registered)) {
      problems.push(`mentions "${brand}" but is not ${brand}'s real website`);
      break;
    }
  }
  if (labels.length >= 5) problems.push("has an unusually long chain of names, a common disguise");
  if (/[0-9]/.test(labels.slice(0, -1).join("")) && /(secure|verify|login|account|update|support)/.test(host)) {
    problems.push("mixes numbers with words like 'secure' or 'verify'");
  }
  return { url, host, problems };
}

export function extractPhones(text) {
  const re = /(?:\+?1[\s.-]?)?\(?\b([2-9]\d{2})\)?[\s.-]?(\d{3})[\s.-]?(\d{4})\b/g;
  const out = new Set();
  for (const m of text.matchAll(re)) out.add(`${m[1]}-${m[2]}-${m[3]}`);
  return [...out];
}

// A company writing from a free personal mailbox (name@gmail.com) is a common tell.
const FREE_MAIL = /\b([a-z0-9._%+-]+)@((?:[a-z0-9-]+\.)*)(gmail|gmai|gmial|gnail|yahoomail|yahoo|yaho|hotmail|hotmai|hitmail|outlook|aol|icloud|protonmail|proton|gmx)(?:-[a-z]+)?\.[a-z]{2,6}(?:\.[a-z]{2})?\b/gi;
// Misspelled mail companies and endings that imitate ".com".
const LOOKALIKE_MAIL = /@(?:[a-z0-9-]+\.)*(?:(?:gmai|gmial|gnail|yaho|hotmai|hitmail)\.[a-z]{2,6}|(?:gmail|yahoo|yahoomail|hotmail|outlook|aol)(?:-[a-z]+\.[a-z]{2,6}|\.(?:ccom|comm|con|cm|om|cc)))\b/i;
const MAIL_BRANDS = [...BRANDS, "experian", "equifax", "transunion"].filter((b) => !["apple", "chase", "citi"].includes(b));
const BUSINESS_WORDS = /\b(hiring|recruit(er|ing|ment)|human resources|offer letter|job offer|employment|onboarding|interview|department|company|official|invoice|billing|breach notice)\b/i;
const HIRING_WORDS = /\b(hiring|recruit(er|ing|ment)|human resources|offer letter|job offer|employment|onboarding|interview)\b/i;
const PAPERWORK = /\b(direct deposit|background check|i-?9|w-?4|driver'?s licen[sc]e|photo id|copy of (your |my )?id|front and back|social security|ssn|bank(ing)? (details|info(rmation)?))\b/i;

const ID_REQUEST = /\b(front and back|(copy|photo|picture|scan) of|attach|send|upload|email)\b[\s\S]{0,60}\b(id card|driver['\u2019]?s? licen[sc]e|passport|social security card|direct deposit form)\b/i;

export function freeMailClaims(text) {
  // The person's own address on a "To:" line says nothing about the sender.
  const all = [...text.replace(/^\s*(to|cc):.*$/gim, "").matchAll(FREE_MAIL)];
  const branded = all.filter((m) => {
    const tokens = `${m[1]}.${m[2]}`.toLowerCase().split(/[^a-z0-9]+/);
    return tokens.some((t) => MAIL_BRANDS.some((b) => t === b || (b.length >= 5 && (t.startsWith(b) || t.endsWith(b)))));
  });
  return { all: all.map((m) => m[0]), branded: branded.map((m) => m[0]) };
}

export function scan(text) {
  const matches = [];
  for (const rule of RULES) {
    const hits = [];
    for (const p of rule.patterns) {
      const m = text.match(p);
      if (m) hits.push(m[0]);
    }
    if (hits.length) matches.push({ id: rule.id, label: rule.label, weight: rule.weight, evidence: [...new Set(hits)].slice(0, 3) });
  }

  const urls = extractUrls(text).map(analyzeUrl);
  const badUrls = urls.filter((u) => u.problems.length);
  if (badUrls.length) {
    matches.push({
      id: "suspicious-link",
      label: "Contains a suspicious web link",
      weight: 3,
      evidence: badUrls.map((u) => `${u.host}: ${u.problems[0]}`).slice(0, 3),
    });
  }

  const mail = freeMailClaims(text);
  const lookalike = mail.all.filter((a) => LOOKALIKE_MAIL.test(a));
  if (lookalike.length) {
    matches.push({ id: "free-email-business", label: "A look-alike email address", weight: 5, evidence: lookalike.slice(0, 3) });
  } else if (mail.branded.length) {
    matches.push({ id: "free-email-business", label: "A company name on a free personal email address", weight: 5, evidence: mail.branded.slice(0, 3) });
  } else if (mail.all.length && (BUSINESS_WORDS.test(text) || ID_REQUEST.test(text))) {
    matches.push({ id: "free-email-business", label: "A business writing from a free personal email address", weight: 3, evidence: mail.all.slice(0, 3) });
  }

  let score = matches.reduce((s, m) => s + m.weight, 0);
  const has = (id) => matches.some((m) => m.id === id);

  // Combinations Rev saw again and again on the job are near-certain scams.
  const combos = [];
  if ((has("law-enforcement-impersonation") || has("government-impersonation")) && (has("gift-cards") || has("crypto-wire-cash"))) {
    combos.push("Police, courts and government agencies never take payment by gift card, crypto, wire or cash pickup.");
    score += 5;
  }
  if (has("family-emergency") && has("secrecy")) {
    combos.push("A relative in trouble who begs you not to tell the family is the classic grandparent scam.");
    score += 4;
  }
  if (has("arrest-warrant") && (has("gift-cards") || has("crypto-wire-cash") || has("urgency"))) {
    combos.push("Nobody can pay off a warrant over the phone. Real warrants are handled in person at a courthouse.");
    score += 4;
  }
  if (has("tech-support") && (has("remote-access") || has("asks-for-codes-or-personal-info") || has("crypto-wire-cash"))) {
    combos.push("Real tech companies never call you first and never ask for money or codes to fix a virus.");
    score += 3;
  }

  if (has("subscription-expiring") && has("suspicious-link")) {
    combos.push("A 'your subscription is expiring' message with a link that isn't the company's real website is a trap to steal your card or bank details.");
    score += 4;
  }
  if (has("government-impersonation") && (has("urgency") || has("asks-for-codes-or-personal-info") || has("arrest-warrant"))) {
    combos.push("Social Security and other agencies never threaten to cut off your benefits by phone, text or email.");
    score += 4;
  }
  if (has("family-emergency") && (has("gift-cards") || has("crypto-wire-cash"))) {
    combos.push("A grandchild in jail who needs gift cards or a wire for bail is one of the most common scams there is.");
    score += 4;
  }
  if (has("bank-fraud-department") && has("asks-for-codes-or-personal-info")) {
    combos.push("Your bank will never ask you to read back a code or move money to a 'safe account'.");
    score += 4;
  }

  const byPhone = /\b(phone call|telephone call|called me|got a call)\b/i.test(text);
  if (has("law-enforcement-impersonation") && has("certified-funds") && byPhone) {
    combos.push("Police and courts don't phone you to collect a fine. Hang up and call the court yourself.");
    score += 4;
  }
  if (has("overpayment-refund") && has("asks-for-codes-or-personal-info")) {
    combos.push("A surprise refund that needs your bank details is a way to get into your account.");
    score += 4;
  }

  if (has("free-email-business") && HIRING_WORDS.test(text) && PAPERWORK.test(text)) {
    combos.push("A job that writes from a free email address and wants your ID or bank details is a way to steal your identity.");
    score += 4;
  }

  if (has("free-email-business") && ID_REQUEST.test(text) && !combos.some((c) => c.startsWith("A job that writes"))) {
    combos.push("Someone using a free email address wants a copy of your ID. That is a way to steal your identity.");
    score += 4;
  }

  if (has("free-email-business") && /\b(represent(s|ed|ing|ative)?|on behalf of)\b/i.test(text)) {
    combos.push("Someone claiming to speak for a company from a free or look-alike email address is a classic impersonation.");
    score += 4;
  }

  const verdict = score >= 7 || matches.some((m) => m.weight >= 5) ? "RED" : score >= 3 ? "YELLOW" : "GREEN";

  return {
    verdict,
    score,
    flags: matches.sort((a, b) => b.weight - a.weight),
    combos,
    links: urls,
    phones: extractPhones(text),
    note:
      verdict === "GREEN"
        ? "No known scam patterns found. That does not prove it is safe; when in doubt, call the company using a number you already trust."
        : undefined,
  };
}

// ---------------------------------------------------------------------------
// Plain-language reply. Built here, not by the model, so every person gets the
// same calm, large-print format no matter which model OpenClaw runs.
// ---------------------------------------------------------------------------

export const PLAIN = {
  "gift-cards": {
    why: "They want gift cards. No real business, court or government office takes gift cards.",
    step: "Do not buy any gift cards. If you already did, keep the cards and receipts.",
  },
  "crypto-wire-cash": {
    why: "They want Bitcoin, a wire, a payment app or cash picked up. Money sent that way can't be gotten back.",
    step: "Do not send money or hand cash to anyone who comes to your door for it.",
  },
  "arrest-warrant": {
    why: "They threaten arrest. Police don't call to collect fines, and no one can pay off a warrant by phone.",
    step: "If you're worried, look up your county sheriff or court yourself and call them.",
  },
  "law-enforcement-impersonation": {
    why: "They claim to be police or a court. Scammers use real-sounding names and badge numbers, and caller ID can be faked.",
    step: "Call your local police non-emergency number yourself and ask if that person really called.",
  },
  "government-impersonation": {
    why: "They claim to be Social Security, the IRS or Medicare. Those offices contact you by mail first, not with scary texts or calls.",
    step: "If you're worried, call Social Security at 1-800-772-1213, the number from ssa.gov, not the one in the message.",
  },
  "family-emergency": {
    why: "A grandchild or relative \"in trouble\" who needs money fast is the grandparent scam. The voice can sound just like them.",
    step: "Call your grandchild, or their parents, on the number you already have.",
  },
  "secrecy": {
    why: "They told you to keep it secret or stay on the line. Real officials never stop you from talking to your family or bank.",
    step: "Tell someone you trust about this right away.",
  },
  "certified-funds": {
    why: "They ask for a cashier's check or money order. Once it is cashed, that money is very hard to get back.",
    step: "Look up the court or company's number yourself and ask if you really owe this and where to pay.",
  },
  "overpayment-refund": {
    why: "They say you overpaid. A surprise refund is a common way to get bank details or money from you.",
    step: "Check your own records, then call the company on a number you already trust.",
  },
  "free-email-business": {
    why: "Real companies write from their own web address, not a free Gmail, Yahoo or Hotmail account or a look-alike of one.",
    step: "Don't send documents to that address. Find the company's website yourself and contact them there.",
  },
  "dead-callback": {
    why: "The number doesn't work when you call back. Scammers can fake caller ID, even to show your own area code.",
    step: "Don't call it back again. Let numbers you don't know go to voicemail.",
  },
  "urgency": {
    why: "They are rushing you. Real problems can wait the ten minutes it takes to check.",
    step: "Slow down. Nothing real will be lost by checking first.",
  },
  "tech-support": {
    why: "Microsoft, Apple and other tech companies never call you or put a phone number in a pop-up warning.",
    step: "Don't call the number. Close the window or turn the computer off and on.",
  },
  "remote-access": {
    why: "They want to get into your computer or phone. That lets a stranger reach your bank account.",
    step: "Don't install anything a caller asks you to. If you already did, turn the computer off and call your bank.",
  },
  "bank-fraud-department": {
    why: "They say your bank account is in danger. Your bank will never ask you to move money or give your bank details to \"protect\" it.",
    step: "Call the number on the back of your bank card and ask if there is really a problem.",
  },
  "asks-for-codes-or-personal-info": {
    why: "They want a code, PIN, password or account number. That is the key to your money.",
    step: "Never read a code or give account numbers to anyone who contacts you.",
  },
  "prize-lottery": {
    why: "You can't win a contest you never entered, and real prizes never charge a fee.",
    step: "Don't pay anything or give bank details. Delete it or hang up.",
  },
  "romance": {
    why: "Someone you've never met in person who needs money for a ticket or fee is almost always a scammer.",
    step: "Don't send money to someone you have never met in person. Talk it over with family.",
  },
  "subscription-expiring": {
    why: "It says a subscription is expiring and wants your payment info. These are sent to millions of people, and the link goes to a fake copy of the real site.",
    step: "Open the app you already use, or type the company's website yourself, and check your account there.",
  },
  "delivery-toll-text": {
    why: "Package and toll texts with a link are sent to millions of phones to steal card numbers.",
    step: "If you're expecting a package, check it in the official app or website you open yourself.",
  },
  "suspicious-link": {
    why: "The web link is not the real company's website, even if it looks close.",
    step: "Don't tap the link.",
  },
};

const HEADLINE = {
  RED: "🔴 This is a SCAM.",
  YELLOW: "🟡 BE CAREFUL. This has warning signs.",
  GREEN: "🟢 This looks OK.",
};

export function officerNotes(playbookText) {
  const notes = {};
  let current = null;
  for (const line of playbookText.split("\n")) {
    const h = line.match(/^## ([a-z0-9-]+)\s*$/);
    if (h) { current = h[1]; continue; }
    if (current && line.startsWith("**Officer's note:**")) {
      let note = line.replace("**Officer's note:**", "").trim();
      notes[current] = note;
    } else if (current && notes[current] !== undefined && line.trim() && !line.startsWith("**") && !line.startsWith("#")) {
      notes[current] += " " + line.trim();
    } else if (current && notes[current] !== undefined && !line.trim()) {
      current = current; // paragraph ended
    }
  }
  for (const k of Object.keys(notes)) {
    if (!notes[k] || notes[k].includes("[DRAFT]")) delete notes[k];
  }
  return notes;
}

export function buildReply(result, notes = {}) {
  const lines = [HEADLINE[result.verdict], ""];
  const ids = result.flags.map((f) => f.id);
  if (result.verdict === "GREEN") {
    lines.push("I didn't find any of the usual scam signs.");
    lines.push("");
    lines.push("What to do now:");
    lines.push("1. If anything still feels wrong, call the company using a number you already trust.");
    lines.push("2. Never give a code, PIN or bank number to someone who contacted you first.");
    return lines.join("\n");
  }
  const reasons = [];
  for (const c of result.combos) if (!c.startsWith("This number or link")) reasons.push(c);
  for (const id of ids) if (PLAIN[id]) reasons.push(PLAIN[id].why);
  for (const r of result.repeats || []) {
    if (r.lastVerdict === "RED") reasons.push(`This same ${r.kind === "phone" ? "number" : "link"} (${r.value}) was a scam the last time you checked it too.`);
  }
  lines.push("Why:");
  for (const r of [...new Set(reasons)].slice(0, 1)) lines.push(`• ${r}`);
  lines.push("");
  lines.push("What to do now:");
  const steps = [];
  steps.push(result.verdict === "RED"
    ? "Don't reply, call back, or tap any link in it."
    : "Don't reply, call back, or tap any link until you've checked.");
  for (const id of ids) if (PLAIN[id]) steps.push(PLAIN[id].step);
  [...new Set(steps)].slice(0, 2).forEach((s, i) => lines.push(`${i + 1}. ${s}`));
  const note = ids.map((id) => notes[id]).find(Boolean);
  if (note) { lines.push(""); lines.push(`👮 ${note}`); }
  if (result.verdict === "RED") {
    lines.push("");
    lines.push("Already paid or shared something? Tell me.");
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// History: remembers phone numbers and web hosts from past checks so the
// agent can say "this number has contacted you before."
// ---------------------------------------------------------------------------

export function defaultHistoryPath() {
  return join(homedir(), ".openclaw", "workspace", "second-look", "history.jsonl");
}

export function readHistory(path) {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      try { return JSON.parse(l); } catch { return null; }
    })
    .filter(Boolean);
}

export function findRepeats(result, history) {
  const repeats = [];
  const hosts = result.links.map((l) => l.host).filter(Boolean);
  for (const phone of result.phones) {
    const seen = history.filter((h) => (h.phones || []).includes(phone));
    if (seen.length) repeats.push({ kind: "phone", value: phone, times: seen.length, lastVerdict: seen.at(-1).verdict, lastSeen: seen.at(-1).at });
  }
  for (const host of hosts) {
    const bare = host.replace(/^www\./, "");
    if (OFFICIAL.has(bare) || /^(gmail|yahoo|yahoomail|hotmail|aol|proton|protonmail|gmx)\.(com|net|me|co\.uk)$/.test(bare)) continue;
    const seen = history.filter((h) => (h.hosts || []).includes(host));
    if (seen.length) repeats.push({ kind: "link", value: host, times: seen.length, lastVerdict: seen.at(-1).verdict, lastSeen: seen.at(-1).at });
  }
  return repeats;
}

export function logResult(path, text, result) {
  mkdirSync(dirname(path), { recursive: true });
  const entry = {
    at: new Date().toISOString(),
    verdict: result.verdict,
    score: result.score,
    flags: result.flags.map((f) => f.id),
    phones: result.phones,
    hosts: result.links.map((l) => l.host).filter(Boolean),
    // Store a fingerprint, not the message itself, to keep private details off disk.
    fingerprint: createHash("sha256").update(text.trim().toLowerCase()).digest("hex").slice(0, 16),
  };
  appendFileSync(path, JSON.stringify(entry) + "\n");
  return entry;
}

// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const args = { log: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--file") args.file = argv[++i];
    else if (a === "--text") args.text = argv[++i];
    else if (a === "--history") args.history = argv[++i];
    else if (a === "--log") args.log = true;
    else if (a === "--help" || a === "-h") args.help = true;
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || (!args.file && args.text === undefined)) {
    console.error("usage: node scan.mjs --file <message.txt> [--log] [--history <path>]");
    process.exit(args.help ? 0 : 2);
  }
  const text = args.file ? readFileSync(args.file, "utf8") : args.text;
  const historyPath = args.history || defaultHistoryPath();
  const result = scan(text);
  result.repeats = findRepeats(result, readHistory(historyPath));
  if (result.repeats.some((r) => r.lastVerdict === "RED") && result.verdict !== "RED") {
    result.verdict = "RED";
    result.combos.push("This number or link was flagged as a scam in an earlier check.");
  }
  let notes = {};
  try {
    const playbook = join(dirname(fileURLToPath(import.meta.url)), "..", "references", "playbook.md");
    notes = officerNotes(readFileSync(playbook, "utf8"));
  } catch { /* playbook optional */ }
  result.reply = buildReply(result, notes);
  if (args.log) logResult(historyPath, text, result);
  process.stdout.write(JSON.stringify(result, null, 2) + "\n");
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("scan.mjs")) main();
