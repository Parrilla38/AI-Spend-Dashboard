import fs from "node:fs";
import { parseClaudeFile } from "../lib/ingest/claude";
import { parseCodexFile } from "../lib/ingest/codex";

const filePath = process.argv[2];
if (!filePath || !fs.existsSync(filePath)) {
  console.error("Usage: npm run verify:counts -- <jsonl-file>");
  process.exit(1);
}

const parser = filePath.includes(".codex") ? parseCodexFile : parseClaudeFile;
const result = parser(filePath, 0);
const totals = result.events.reduce(
  (acc, event) => {
    acc.input += event.inputTokens;
    acc.output += event.outputTokens;
    acc.cacheRead += event.cacheReadTokens;
    acc.cacheWrite += event.cacheWriteTokens;
    acc.reasoning += event.reasoningTokens;
    return acc;
  },
  { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 }
);

console.log({ filePath, events: result.events.length, skipped: result.skipped, totals });
