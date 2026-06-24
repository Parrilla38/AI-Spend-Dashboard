import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { SkillMention, UsageEvent } from "../types";
import { asNumber, basenameProject, extractInvokedSkills, extractSkillNamesFromListing, safeJson, stableId } from "./common";

const CodexLine = z
  .object({
    timestamp: z.string().optional(),
    type: z.string().optional(),
    payload: z.record(z.string(), z.unknown()).optional()
  })
  .passthrough();

type SessionMeta = {
  id: string;
  cwd: string;
  modelProvider: string;
};

export type ParseResult = { events: UsageEvent[]; skillMentions: SkillMention[]; skipped: number };

export function parseCodexFile(filePath: string, startLine = 0): ParseResult {
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  const events: UsageEvent[] = [];
  const skillMentions: SkillMention[] = [];
  let skipped = 0;
  const catalog = new Set<string>();
  let meta: SessionMeta = {
    id: path.basename(filePath, ".jsonl"),
    cwd: "",
    modelProvider: "openai"
  };

  for (const line of lines) {
    if (!line.trim()) continue;
    for (const skill of extractSkillNamesFromListing(safeJson(line))) catalog.add(skill);
  }

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (!line.trim()) continue;
    const parsed = CodexLine.safeParse(safeJson(line));
    if (!parsed.success) {
      if (index >= startLine) skipped++;
      continue;
    }

    const row = parsed.data;
    const payload = row.payload as Record<string, unknown> | undefined;

    if (row.type === "session_meta" && payload) {
      meta = {
        id: typeof payload.id === "string" ? payload.id : meta.id,
        cwd: typeof payload.cwd === "string" ? payload.cwd : meta.cwd,
        modelProvider: typeof payload.model_provider === "string" ? payload.model_provider : meta.modelProvider
      };
      continue;
    }

    if (index < startLine) continue;

    if (extractSkillNamesFromListing(row).length === 0) {
      const invokedSkills = extractInvokedSkills(line, [...catalog]);
      for (const skill of invokedSkills) {
        skillMentions.push({
          id: `${stableId(filePath, index + 1)}-${skill}`,
          sessionId: meta.id,
          skill,
          source: "codex",
          confidence: line.includes(`$${skill}`) ? "detectada" : "inferida",
          ts: row.timestamp ?? new Date(fs.statSync(filePath).mtimeMs).toISOString()
        });
      }
    }

    if (payload?.type !== "token_count") continue;

    const info = payload.info as Record<string, unknown> | null | undefined;
    const usage = info?.last_token_usage as Record<string, unknown> | undefined;
    if (!usage) continue;

    const inputTokens = asNumber(usage.input_tokens);
    const outputTokens = asNumber(usage.output_tokens);
    const cacheReadTokens = asNumber(usage.cached_input_tokens);
    const reasoningTokens = asNumber(usage.reasoning_output_tokens);
    const total = asNumber(usage.total_tokens);
    if (inputTokens + outputTokens + cacheReadTokens + reasoningTokens + total === 0) continue;

    events.push({
      id: stableId(filePath, index + 1),
      provider: "openai",
      source: "codex",
      model: "gpt-5",
      project: basenameProject(meta.cwd, "Codex session"),
      sessionId: meta.id,
      ts: row.timestamp ?? new Date(fs.statSync(filePath).mtimeMs).toISOString(),
      inputTokens,
      outputTokens,
      cacheWriteTokens: 0,
      cacheReadTokens,
      reasoningTokens
    });
  }

  return { events, skillMentions, skipped };
}
