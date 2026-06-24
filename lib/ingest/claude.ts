import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { SkillMention, UsageEvent } from "../types";
import { asNumber, basenameProject, extractInvokedSkills, extractSkillNamesFromListing, safeJson, stableId } from "./common";

const ClaudeLine = z
  .object({
    timestamp: z.string().optional(),
    sessionId: z.string().optional(),
    uuid: z.string().optional(),
    message: z
      .object({
        model: z.string().optional(),
        usage: z.record(z.string(), z.unknown()).optional()
      })
      .optional(),
    model: z.string().optional(),
    usage: z.record(z.string(), z.unknown()).optional()
  })
  .passthrough();

export type ParseResult = { events: UsageEvent[]; skillMentions: SkillMention[]; skipped: number };

export function parseClaudeFile(filePath: string, startLine = 0): ParseResult {
  const project = basenameProject(path.dirname(filePath), "Claude project");
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  const events: UsageEvent[] = [];
  const skillMentions: SkillMention[] = [];
  const catalog = new Set<string>();
  let skipped = 0;

  for (const line of lines) {
    if (!line.trim()) continue;
    for (const skill of extractSkillNamesFromListing(safeJson(line))) catalog.add(skill);
  }

  for (let index = startLine; index < lines.length; index++) {
    const line = lines[index];
    if (!line.trim()) continue;
    const parsed = ClaudeLine.safeParse(safeJson(line));
    if (!parsed.success) {
      skipped++;
      continue;
    }

    const row = parsed.data;
    if (extractSkillNamesFromListing(row).length === 0) {
      const invokedSkills = extractInvokedSkills(line, [...catalog]);
      for (const skill of invokedSkills) {
        skillMentions.push({
          id: `${stableId(filePath, index + 1)}-${skill}`,
          sessionId: row.sessionId ?? row.uuid ?? path.basename(filePath, ".jsonl"),
          skill,
          source: "claude-code",
          confidence: line.includes(`$${skill}`) ? "detectada" : "inferida",
          ts: row.timestamp ?? new Date(fs.statSync(filePath).mtimeMs).toISOString()
        });
      }
    }

    const usage = row.message?.usage ?? row.usage;
    if (!usage) continue;

    const inputTokens = asNumber(usage.input_tokens);
    const outputTokens = asNumber(usage.output_tokens);
    const cacheWriteTokens = asNumber(usage.cache_creation_input_tokens);
    const cacheReadTokens = asNumber(usage.cache_read_input_tokens);
    if (inputTokens + outputTokens + cacheWriteTokens + cacheReadTokens === 0) continue;

    events.push({
      id: stableId(filePath, index + 1),
      provider: "anthropic",
      source: "claude-code",
      model: row.message?.model ?? row.model ?? "claude-unknown",
      project,
      sessionId: row.sessionId ?? row.uuid ?? path.basename(filePath, ".jsonl"),
      ts: row.timestamp ?? new Date(fs.statSync(filePath).mtimeMs).toISOString(),
      inputTokens,
      outputTokens,
      cacheWriteTokens,
      cacheReadTokens,
      reasoningTokens: 0
    });
  }

  return { events, skillMentions, skipped };
}
