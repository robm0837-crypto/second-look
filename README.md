# 🛡️ Second Look

**A scam check from a retired cop, in your pocket.**

Second Look is an [OpenClaw](https://openclaw.ai) skill for older adults. Forward
a suspicious text, email or screenshot to a Telegram bot, or just type what a
caller said, and you get a clear answer in plain words:

```
🔴 This is a SCAM.

Why:
• Police and courts never take payment in gift cards.
• Nobody can pay off a warrant over the phone.
• "Don't tell anyone" is how scammers stop you from checking.

What to do now:
1. Hang up. Don't call that number back.
2. If you're worried, call the sheriff's non-emergency number yourself.

If we had a warrant for you, we wouldn't phone to ask for a payment. We'd knock.
```

Built for DEV's OpenClaw Challenge, Round 2: **All I Want for Clawmas**.

## Why

<!-- TODO(Rev): two or three sentences on your law enforcement career and the
scam cases that stuck with you. -->

## How it works

1. **The person sends the message** to the bot on Telegram (text, forwarded
   message, photo or screenshot, or a description of a phone call).
2. **OpenClaw saves the text** to the workspace with its `write` tool, so the
   message is never pasted into a shell command.
3. **OpenClaw runs the red-flag scanner** (`scan.mjs`) with `exec`. It is a plain
   Node script with no dependencies and no network access. It checks 16 scam
   patterns (gift cards, warrant threats, grandparent scam, secrecy, fake tech
   support, "safe account" bank fraud, look-alike web links and more), adds
   extra weight for combinations that are almost always scams, and returns a
   RED / YELLOW / GREEN verdict as JSON.
4. **It remembers.** Phone numbers and web hosts from each check go into a local
   history file (never the full message), so the bot can say "this same number
   contacted you last Tuesday, and it was a scam then too."
5. **OpenClaw reads the playbook** for each red flag: plain explanations and safe
   next steps written from a law enforcement career, and replies in a short,
   fixed, easy-to-read format.
6. **On a RED, it offers to tell family.** With the person's yes, OpenClaw uses
   its `message` tool to send a short heads-up to a trusted relative.

The scanner is a checklist; the model is the judgment. If the story has a
classic scam shape the rules missed, the agent can raise the verdict and say why.

## Setup (about 15 minutes)

You need Node 24.16+ (or 26.1+), a Telegram account, and a model provider
(a Claude or ChatGPT login, or an API key).

1. **Install OpenClaw** and finish onboarding:

   ```bash
   npx openclaw@latest
   ```

2. **Add the skill** to your workspace:

   ```bash
   git clone https://github.com/robm0837-crypto/second-look.git
   mkdir -p ~/.openclaw/workspace/skills
   cp -r second-look/skills/second-look ~/.openclaw/workspace/skills/
   openclaw skills list   # "second-look" should appear
   ```

3. **Make a Telegram bot.** In Telegram, message **@BotFather**, send `/newbot`,
   pick a name, and copy the token. Then:

   ```bash
   openclaw channels add --channel telegram --token <your-bot-token>
   openclaw channels status --probe
   ```

4. **Approve your first message.** Send the bot "hi", then:

   ```bash
   openclaw pairing list telegram
   openclaw pairing approve telegram <CODE>
   ```

5. **(Optional) Family alerts.** Copy `family.example.json` to
   `~/.openclaw/workspace/second-look/family.json` and fill in a trusted
   contact's Telegram chat ID.

6. **Try it.** Forward the bot one of the samples in [`examples/`](examples/).

## Try the scanner without OpenClaw

```bash
node skills/second-look/scripts/scan.mjs --file examples/01-sheriff-warrant.txt
npm test
```

## Privacy

- The scanner runs locally and makes no network calls.
- History keeps only the verdict, flag names, phone numbers, web hosts and a
  short fingerprint, never the message itself.
- The family alert never includes the original message or any account numbers.
- The message text is sent to whichever model provider you configured in
  OpenClaw, so pick one you trust.

## Disclosures

- Agent: OpenClaw (MIT).
- Model provider: <!-- TODO(Rev): e.g. Anthropic Claude via your OpenClaw login -->
- No third-party libraries; the scanner uses only Node's standard library.
- Built during the challenge window with help from Claude (Anthropic).
- No paid services are required beyond your model provider.
- Helpline and reporting info: AARP Fraud Watch Network (877-908-3360),
  ReportFraud.ftc.gov, ic3.gov.

## License

MIT
