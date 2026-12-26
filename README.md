# 🛡️ Second Look

**A scam check from a retired deputy sheriff, in your pocket.**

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

I spent 31 years in law enforcement, more than 25 of them as a Deputy Sheriff
with a Texas sheriff's office. Along the way my crime prevention partner and I
set up a Sheriff's Academy at the sheriff's request, where I taught seniors how
to spot exactly these scams. Second Look is that class, available any time the
phone rings.

The three scams I saw prey on older folks most:

1. **Threats to their Social Security**, often their only income.
2. **"Your bank account has been hacked"**, followed by a request for bank
   information to "stop it from happening again."
3. **A beloved child or grandchild trapped in jail in a foreign country**, who
   needs gift cards for bail and a flight home.

On top of those, seniors get several messages a day saying Amazon Prime,
Paramount+ or another account is about to expire, with a link to an
authentic-looking site that asks for their banking info. Second Look is built
around exactly these.

## How it works

1. **The person sends the message** to the bot on Telegram (text, forwarded
   message, photo or screenshot, or a description of a phone call).
2. **OpenClaw saves the text** to the workspace with its `write` tool, so the
   message is never pasted into a shell command.
3. **OpenClaw runs the red-flag scanner** (`scan.mjs`) with `exec`. It is a plain
   Node script with no dependencies and no network access. It checks 17 scam
   patterns (Social Security threats, "your bank account was hacked," the grandchild
   in a foreign jail, fake subscription renewals, gift cards, warrant threats,
   fake tech support, look-alike web links and more), adds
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

You need a Telegram account and a model provider. This project was built and
demoed with **Google Gemini 3.5 Flash-Lite** using a free
[Google AI Studio](https://aistudio.google.com/apikey) API key.

### Windows 10/11 (PowerShell)

1. **Install OpenClaw.** Open PowerShell and run:

   ```powershell
   iwr -useb https://openclaw.ai/install.ps1 | iex
   ```

   When onboarding asks for a model provider, choose **Gemini API key** and
   paste your key. (Skipped it? Run `openclaw onboard --auth-choice gemini-api-key`.)

2. **Pick the model:**

   ```powershell
   openclaw models set google/gemini-3.5-flash-lite
   ```

3. **Add the skill.** Download
   [the ZIP](https://github.com/robm0837-crypto/second-look/archive/refs/heads/main.zip),
   right-click it and choose **Extract All** into your Downloads folder, then:

   ```powershell
   openclaw skills install "$HOME\Downloads\second-look-main\second-look-main\skills\second-look"
   openclaw skills list
   ```

   (If Windows extracted it without the doubled folder, drop one `\second-look-main`.)

### macOS / Linux

```bash
npx openclaw@latest
openclaw onboard --auth-choice gemini-api-key
git clone https://github.com/robm0837-crypto/second-look.git
openclaw models set google/gemini-3.5-flash-lite
openclaw skills install ./second-look/skills/second-look
openclaw skills list
```

### Make it the bot's job (important for small models)

Small, fast models like Gemini Flash-Lite tend to answer from memory instead of
opening a skill. Two settings fix that:

1. Turn off Code Mode, which hides the skill list from some models:

   ```
   openclaw config set tools.codeMode.enabled false
   ```

2. Put the block in [`docs/agents-block.md`](docs/agents-block.md) at the top of
   your workspace `AGENTS.md`, which OpenClaw reads on every message. You can
   paste it in the OpenClaw app's workspace editor, or ask your agent:
   "Add this block to the top of your AGENTS.md: <paste>".

### Telegram (all systems)

1. In Telegram, message **@BotFather**, send `/newbot`, pick a name, and copy the token.
2. Connect it and check it:

   ```bash
   openclaw channels add --channel telegram --token <your-bot-token>
   openclaw channels status --probe
   ```

3. Send the bot "hi", then approve yourself:

   ```bash
   openclaw pairing list telegram
   openclaw pairing approve telegram <CODE>
   ```

4. **Turn off link previews.** Otherwise Telegram puts a big logo card under any
   link in an answer, which can make a site look official to a worried reader:

   ```bash
   openclaw config set channels.telegram.linkPreview false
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
- Model provider: Google Gemini 3.5 Flash-Lite via the Gemini API (Google AI Studio).
- No third-party libraries; the scanner uses only Node's standard library.
- Built during the challenge window with help from Claude (Anthropic).
- No paid services are required beyond your model provider.
- Helpline and reporting info: AARP Fraud Watch Network (877-908-3360),
  ReportFraud.ftc.gov, ic3.gov.

## License

MIT

## Proof the scanner ran

The model can say it ran the scanner when it did not. The `plugin/` folder is a
small OpenClaw plugin that checks in code before a reply goes out:

- No scan seen: a "looks OK" reply is replaced, and a warning is labelled as unscanned.
- Scan seen: the reply may not be milder than the scanner's verdict.

Install, from this folder:

    openclaw plugins install --link ./plugin --force --accept-capabilities
    openclaw plugins enable second-look-check
    openclaw config set plugins.entries.second-look-check.hooks.allowConversationAccess true

Then in `openclaw.json`, turn streaming off so no unchecked draft is shown:

    channels: { telegram: { streaming: { mode: "off" } } }

Test it: take away the scanner's permission and send a scam text. You should see
"My scam scanner did NOT run".
