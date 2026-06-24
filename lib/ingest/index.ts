import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getIngestState, insertEvents, insertSkillMentions, setIngestState } from "../db";
import { findPrice } from "../pricing";
import type { SyncResult, UsageEvent } from "../types";
import { listJsonlFiles } from "./common";
import { parseClaudeFile } from "./claude";
import { parseCodexFile } from "./codex";

type Config = {
  claudeProjectsDir: string;
  codexSessionsDir: string;
  codexArchivedDir: string;
};

function loadConfig(): Config {
  const configPath = path.join(process.cwd(), "data", "config.json");
  if (fs.existsSync(configPath)) {
    return JSON.parse(fs.readFileSync(configPath, "utf8")) as Config;
  }
  const home = os.homedir();
  return {
    claudeProjectsDir: path.join(home, ".claude", "projects"),
    codexSessionsDir: path.join(home, ".codex", "sessions"),
    codexArchivedDir: path.join(home, ".codex", "archived_sessions")
  };
}

const paths = loadConfig();

export function syncUsage(): SyncResult {
  const started = Date.now();
  const files = [
    ...listJsonlFiles(paths.claudeProjectsDir).map((filePath) => ({ filePath, kind: "claude" as const })),
    ...listJsonlFiles(paths.codexSessionsDir).map((filePath) => ({ filePath, kind: "codex" as const })),
    ...listJsonlFiles(paths.codexArchivedDir).map((filePath) => ({ filePath, kind: "codex" as const }))
  ];

  let scannedFiles = 0;
  let insertedEvents = 0;
  let insertedSkillMentions = 0;
  let skippedLines = 0;
  const unknownModels = new Set<string>();

  for (const file of files) {
    const stat = fs.statSync(file.filePath);
    const state = getIngestState(file.filePath);
    const lineCount = countLines(file.filePath);
    const unchanged = state && state.mtimeMs === stat.mtimeMs && state.lineCount === lineCount;
    if (unchanged) continue;

    const startLine = state && lineCount >= state.lineCount ? state.lineCount : 0;
    const parsed = file.kind === "claude" ? parseClaudeFile(file.filePath, startLine) : parseCodexFile(file.filePath, startLine);
    scannedFiles++;
    skippedLines += parsed.skipped;

    for (const event of parsed.events) {
      if (!findPrice(event.model)) unknownModels.add(event.model);
    }

    insertedEvents += insertEvents(parsed.events);
    insertedSkillMentions += insertSkillMentions(parsed.skillMentions);
    setIngestState(file.filePath, stat.mtimeMs, lineCount);
  }

  return {
    scannedFiles,
    insertedEvents,
    insertedSkillMentions,
    skippedLines,
    unknownModels: [...unknownModels].sort(),
    durationMs: Date.now() - started
  };
}

function countLines(filePath: string) {
  const text = fs.readFileSync(filePath, "utf8");
  if (text.length === 0) return 0;
  return text.split(/\r?\n/).filter((line) => line.trim().length > 0).length;
}

export function makeManualEvent(overrides: Partial<UsageEvent> = {}): UsageEvent {
  return {
    id: `manual-${Date.now()}`,
    provider: "openai",
    source: "codex",
    model: "gpt-5",
    project: path.basename(process.cwd()),
    sessionId: "manual",
    ts: new Date().toISOString(),
    inputTokens: 0,
    outputTokens: 0,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    reasoningTokens: 0,
    ...overrides
  };
}
