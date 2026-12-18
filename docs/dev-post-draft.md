---
title: "Second Look: I spent <N> years in law enforcement watching scammers rob seniors. So I gave my mom a retired cop in her pocket."
published: false
tags: devchallenge, openclawchallenge, openclaw, ai
---

*This is a submission for the [OpenClaw Challenge: Round 2](https://dev.to/challenges/openclaw-2026-12-16).*

<!-- TODO(Rev): adjust the title. "my mom" is a placeholder; use whoever fits your story, or drop it. -->

## What it does

Second Look is an OpenClaw assistant on Telegram that helps older adults answer
one question: **"Is this a scam?"**

Forward it a text, an email, a screenshot of a pop-up, or just type what the
caller said ("A deputy called and said I missed jury duty"). A few seconds
later it answers the way a calm, kind officer would:

- a clear **RED / YELLOW / GREEN** verdict,
- up to three plain reasons, no jargon,
- two safe next steps that never use the scammer's number or link,
- and, on a RED, an offer to quietly let a trusted family member know.

It also remembers. If the same number calls again next week, Second Look says
so.

### Why I built it

<!-- TODO(Rev): this section is the heart of the entry. 4 to 6 sentences:
- your role and years in law enforcement
- one real (anonymized) case that stuck with you: what the scam was, how much
  was lost, how the victim felt
- why the victims were so often older folks, and why "just don't answer" isn't advice that works
- what you wish they'd had at the moment the phone rang -->

The gift I want this Clawmas is for every grandparent to have someone to ask
**before** they buy the gift cards.

## How it works

![architecture diagram placeholder](TODO)

Second Look is a single OpenClaw skill (`skills/second-look/`) with three parts:

1. **`SKILL.md`**: tells the agent when to step in, the exact steps to follow,
   the reply format, and the hard rules (never click, never call back, never ask
   for a code or account number).
2. **`scripts/scan.mjs`**: a dependency-free Node scanner the agent runs with
   `exec`. It checks 16 scam patterns pulled from what I saw on the job: gift
   cards, warrant threats, fake deputies, the grandparent scam, "don't tell
   anyone," fake tech support, "move your money to a safe account," look-alike
   web links, and more. Certain combinations (police + gift cards, grandchild in
   jail + secrecy) add extra weight because in my experience they are scams 100%
   of the time. It returns JSON with a verdict, the evidence, and any repeat
   numbers or links from past checks.
3. **`references/playbook.md`**: my playbook. For every red flag, a plain
   explanation, safe next steps, and a short "officer's note" from my career that
   the agent can quote.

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
6. It replies in the fixed large-print format.
7. On a RED, it checks `family.json` and asks if it should tell the listed
   relative. With a yes, it sends a short heads-up with the `message` tool.

**State:** every check appends the verdict, flag names, phone numbers and web
hosts to a local `history.jsonl` (never the full message), which powers "this
number contacted you before."

**Why rules + model, not just a model?** Older adults deserve consistent answers.
The rules make the verdict predictable and testable (`npm test`), and the model
does what rules can't: read a messy screenshot, understand a rambling
description of a phone call, and explain it with warmth.

## Demo

<!-- TODO(Rev): embed the demo video (YouTube/Loom). Suggested 90-second script:
1. (0:00) One line: who you are and why.
2. (0:10) Forward the "sheriff warrant" text → RED reply. Point at the plain reasons.
3. (0:30) Type a phone-call description: "my grandson called from jail and said don't tell his mom" → RED, offers to tell family, say yes, show the family phone getting the alert.
4. (0:55) Send a real pharmacy reminder → GREEN.
5. (1:05) Text the bot again from the sheriff number → "this number contacted you before."
6. (1:20) Close: "Give your parents a second look this Christmas." -->

{% embed TODO-video-url %}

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

Full instructions: **[github.com/robm0837-crypto/second-look](https://github.com/robm0837-crypto/second-look)**

```bash
npx openclaw@latest                       # install + onboard
git clone https://github.com/robm0837-crypto/second-look.git
cp -r second-look/skills/second-look ~/.openclaw/workspace/skills/
openclaw channels add --channel telegram --token <token-from-@BotFather>
openclaw pairing approve telegram <CODE>  # after you message the bot
```

Then forward the bot any file from `examples/`. To try the scanner alone:

```bash
node skills/second-look/scripts/scan.mjs --file examples/02-grandson-jail.txt
```

**Disclosures:** OpenClaw (MIT) as the agent. Model provider: <!-- TODO(Rev) -->.
No third-party code; the scanner uses only Node's standard library. Built during
the challenge with help from Claude. No paid services beyond the model provider.
All example messages are fictional and use 555 numbers.

## Agent Session

<!-- TODO: optional. After recording the demo, upload a transcript at https://dev.to/agent_sessions/new and link it here. -->

---

If you have parents or grandparents, set this up for them over the holidays,
and tell them the one rule I told every victim: **no real officer will ever ask
you for a gift card.**
