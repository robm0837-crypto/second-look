import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import { createCheck } from "./check.js";

export default definePluginEntry({
  id: "second-look-check",
  name: "Second Look: proof the scanner ran",
  description: "No reply is passed off as scanned unless the scanner really ran.",
  register(api) {
    const check = createCheck();
    api.on("after_tool_call", (event, ctx) => check.toolRan(event, ctx));
    api.on("reply_payload_sending", (event, ctx) => check.beforeSend(event, ctx));
  },
});
