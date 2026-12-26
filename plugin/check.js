// The model can SAY it ran the scanner. This code only believes what it saw:
// the message was saved, then scan.mjs ran and printed a verdict, in this run.

const RANK = { GREEN: 0, YELLOW: 1, RED: 2 };
const INBOX = "second-look/inbox/latest.txt";
const SCAN_COMMAND =
  /^node(\.exe)?\s+("[^"&|;<>`$]*[\\/]scan\.mjs"|[^\s"&|;<>`$]*[\\/]scan\.mjs)\s+--file\s+second-look\/inbox\/latest\.txt(\s+--log)?$/i;

export const NOT_CHECKED =
  "⚠️ My scam scanner did NOT run, so I have not checked this.\n\n" +
  "What to do now:\n" +
  "1. Don't reply, pay, tap any link or share any code yet.\n" +
  "2. Call the company or a family member using a number you already trust.\n" +
  "3. Send it to me again in a few minutes.";
export const NO_SCAN_WARNING =
  "⚠️ My scam scanner did NOT run. This warning is my own reading only.\n\n";
export const NO_SCAN_NOTE = "\n\n(No scam scan was run for this reply.)";

const SOUNDS_SAFE =
  /🟢|\b(looks?|seems?|is|it's|appears?)\s+(to be\s+)?(ok|okay|safe|fine|legit|legitimate|genuine|real)\b|\bnot a scam\b/i;
const CLAIMS_SCAN = /\bscann(ed|er|ing)\b|\bran the scan\b/i;

function scanOutput(result) {
  const d = result?.details;
  if (d && (d.status !== "completed" || d.exitCode !== 0)) return null;
  const text =
    d?.aggregated ??
    (result?.content || []).map((c) => c.text || "").join("");
  try {
    const json = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    return json.verdict in RANK && typeof json.reply === "string" ? json : null;
  } catch {
    return null;
  }
}

function verdictShown(text) {
  if (text.includes("🔴")) return "RED";
  if (text.includes("🟡")) return "YELLOW";
  if (text.includes("🟢")) return "GREEN";
  return null;
}

export function createCheck() {
  const runs = new Map(); // runId -> { saved, scan }

  function toolRan(event, ctx) {
    const id = event.runId || ctx?.runId;
    if (!id || event.error) return;
    const run = runs.get(id) || {};
    const p = event.params || {};
    const path = String(p.path || p.file_path || "").replaceAll("\\", "/");
    if (event.toolName === "write" && path.endsWith(INBOX)) {
      run.saved = true;
      run.scan = null; // a new message needs a new scan
    } else if (event.toolName === "exec" && SCAN_COMMAND.test(String(p.command || "").trim())) {
      // Only counts if this run saved the message first (no scanning an old file).
      run.scan = run.saved ? scanOutput(event.result) : null;
    } else {
      return;
    }
    runs.set(id, run);
    if (runs.size > 500) runs.delete(runs.keys().next().value);
  }

  function beforeSend(event, ctx) {
    const text = event.payload?.text;
    if (!text) return;
    const scan = runs.get(event.runId || ctx?.runId)?.scan;
    const change = (newText) => ({ payload: { ...event.payload, text: newText } });
    const shown = verdictShown(text);

    if (scan) {
      // The model may raise the scanner's verdict, never lower it.
      const lower = shown ? RANK[shown] < RANK[scan.verdict]
                          : scan.verdict !== "GREEN" && SOUNDS_SAFE.test(text);
      return lower ? change(scan.reply) : undefined;
    }

    if (shown === "RED" || shown === "YELLOW") return change(NO_SCAN_WARNING + text);
    if (SOUNDS_SAFE.test(text) || CLAIMS_SCAN.test(text)) return change(NOT_CHECKED);
    if (event.kind !== "final" || text.startsWith("Hi! I'm Second Look.")) return;
    return change(text + NO_SCAN_NOTE);
  }

  return { toolRan, beforeSend };
}
