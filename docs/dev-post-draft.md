---
title: "Second Look: 31 years in law enforcement taught me how scammers target seniors. So I built them a deputy in their pocket."
published: false
tags: devchallenge, openclawchallenge, openclaw, ai
---

*This is a submission for the [OpenClaw Challenge: Round 2](https://dev.to/challenges/openclaw-2026-12-16).*

## What it does

Second Look is an OpenClaw assistant on Telegram that helps older adults answer
one question: **"Is this a scam?"**

Forward it a text, an email, a screenshot of a pop-up, or just type what the
caller said ("A deputy called and said I missed jury duty"). Moments later it
answers the way a calm, kind officer would:

- a clear **RED / YELLOW / GREEN** verdict,
- up to three plain reasons, no jargon,
- two safe next steps that never use the scammer's number or link,
- and, on a RED, an offer to quietly let a trusted family member know.

When the scanner runs, it also remembers: if the same number calls again next
week, Second Look says so.

### Why I built it

I spent 31 years in law enforcement, more than 25 of them as a Deputy Sheriff
with a Texas sheriff's office. My crime prevention partner and I set up a
Sheriff's Academy at the sheriff's request, and I taught seniors how to spot the
scams aimed at them. The hardest part of that job was knowing the class ended
and the phone calls didn't.

In my years on the job, three scams preyed on older folks more than any others:

1. **Threats to their Social Security.** For many seniors it's their only
   income, and scammers know a threat to it causes instant panic.
2. **"Your bank account has been hacked."** Then comes the ask: give us your
   bank information so we can stop it from happening again.
3. **A beloved child or grandchild trapped in jail in a foreign country.** The
   "fix" is gift cards, so the scammer can supposedly pay bail and a flight home.

And on top of those, seniors get several messages **a day** saying their Amazon
Prime, Paramount+ or another account is about to expire, with a link to an
authentic-looking site that asks for their banking info.

Every one of these works the same way: fear, urgency, and no one to ask. Second
Look is the someone to ask.

The gift I want this Clawmas is for every grandparent to have someone to ask
**before** they buy the gift cards.

## How it works

Second Look is a single OpenClaw skill (`skills/second-look/`) with three parts:

1. **`SKILL.md`**: tells the agent when to step in, the exact steps to follow,
   the reply format, and the hard rules (never click, never call back, never ask
   for a code or account number).
2. **`scripts/scan.mjs`**: a dependency-free Node scanner the agent runs with
   `exec`. It checks 17 scam patterns pulled from what I saw on the job: Social
   Security threats, "your bank was hacked," fake subscription renewals, gift
   cards, warrant threats, fake deputies, the grandparent scam, "don't tell
   anyone," fake tech support, "move your money to a safe account," look-alike
   web links, and more. Certain combinations (police + gift cards, grandchild in
   jail + secrecy) add extra weight because in my experience they are scams 100%
   of the time. It returns JSON with a verdict, the evidence, and any repeat
   numbers or links from past checks.
3. **`references/playbook.md`**: my playbook. For every red flag, a plain
   explanation and safe next steps, the same advice I gave in class.

A check goes like this:

1. A message arrives on Telegram (text, forward, or photo).
2. OpenClaw reads it (including text inside a screenshot) and saves it to the
   workspace with the `write` tool. The message never touches a shell command
   line, because scam messages are untrusted input.
3. OpenClaw runs the scanner with `exec` and gets the JSON result.
4. It reads the playbook sections for each flag.
5. It uses judgment on top of the rules: it can raise a GREEN that has a classic
   scam story the regexes missed, or lower a RED triggered by an innocent word,
   and says why.
6. It replies in a short, fixed format: verdict, why, what to do now.
7. On a RED, it checks `family.json` and asks if it should tell the listed
   relative. With a yes, it sends a short heads-up with the `message` tool.

**Making a small model do the work:** I run Gemini 3.5 Flash-Lite because it's
fast and cheap, which matters for something a senior might use ten times a day.
Small models like to answer from memory instead of opening a skill, so two
settings make the check non-optional: Code Mode off (so the skill list is in the
prompt) and a short block at the top of the workspace `AGENTS.md` that says
every received message goes through the scanner first. The scanner also writes
the final plain-language reply itself, so the answer looks the same no matter
which model is behind it.

**Honest status:** OpenClaw asks the owner to approve a command before the
agent runs it from a chat app. On my Windows PC that approval prompt never
reached me, so in the Telegram demo the agent applied the same playbook rules
itself (from the `AGENTS.md` block) instead of running `scan.mjs`. The verdicts
match; the wording varies a little. Run from the OpenClaw command line, the
full write, scan, reply flow works end to end, and approving the scanner once
with `openclaw approvals` turns it on for chat too. That's my first fix after
the challenge.

**State:** every check appends the verdict, flag names, phone numbers and web
hosts to a local `history.jsonl` (never the full message), which powers "this
number contacted you before."

**Why rules + model, not just a model?** Older adults deserve consistent answers.
The rules make the verdict predictable and testable (`npm test`), and the model
does what rules can't: read a messy screenshot, understand a rambling
description of a phone call, and explain it with warmth.

## Demo

{% embed https://youtu.be/iQ_B8DS1_zw %}

One take, no edits, on my own Telegram. I forward the bot the kinds of messages
I warned seniors about for years, plus one real one, and it answers each with a
🔴 / 🟡 / 🟢 verdict, plain reasons, and what to do next. All messages in the
video are fictional and use 555 numbers.

## Track

**All I Want for Clawmas.** It's an everyday-life agent for one of the most
stressful moments a senior can have: a scary call or text asking for money,
which spikes around the holidays with package-delivery and grandparent scams.

- **Practical usefulness:** it targets the scams that cost older Americans the
  most, with the same advice I gave victims on the job.
- **Time saved:** a check takes seconds, versus hours (or a lifetime of savings)
  lost to a scam, and a worried 9 PM phone call to the kids.
- **Ease of adoption:** the senior never installs anything new beyond Telegram.
  They just forward a message, the same way they'd show it to a grandchild. A
  family member can set the whole thing up in about 15 minutes.

## Setup

Repo, with full Windows and macOS/Linux steps: **[github.com/robm0837-crypto/second-look](https://github.com/robm0837-crypto/second-look)**

With OpenClaw installed and a Gemini API key set up:

```bash
openclaw skills install "git:robm0837-crypto/second-look@skill" --as second-look
openclaw config set tools.codeMode.enabled false           # lets small models see the skill
openclaw channels add --channel telegram --token <token-from-@BotFather>
openclaw config set channels.telegram.linkPreview false    # no logo cards under links
openclaw pairing approve telegram <CODE>                   # after you message the bot
```

Then paste the short block from `docs/agents-block.md` at the top of your
workspace `AGENTS.md`, and forward the bot any file from `examples/`. To try
the scanner alone, with only Node installed:

```bash
node skills/second-look/scripts/scan.mjs --file examples/09-grandson-mexico.txt
npm test
```

**Disclosures:** OpenClaw (MIT) as the agent. Model provider: Google Gemini 3.5 Flash-Lite (Gemini API).
No third-party code; the scanner uses only Node's standard library. Built during
the challenge with help from Claude. No paid services beyond the model provider.
All example messages are fictional and use 555 numbers.

---

If you have parents or grandparents, set this up for them over the holidays,
and tell them the one rule I taught every class: **no real officer will ever ask
you for a gift card.**
