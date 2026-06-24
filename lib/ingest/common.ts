import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export function listJsonlFiles(root: string): string[] {
  if (!fs.existsSync(root)) return [];
  const files: string[] = [];
  const stack = [root];
  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) stack.push(full);
      if (entry.isFile() && entry.name.endsWith(".jsonl")) files.push(full);
    }
  }
  return files;
}

export function stableId(filePath: string, lineNumber: number) {
  return crypto.createHash("sha1").update(`${filePath}:${lineNumber}`).digest("hex");
}

export function safeJson(line: string): unknown | undefined {
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
}

export function basenameProject(value: string | undefined, fallback: string) {
  if (!value) return fallback;
  const clean = value.replace(/\\/g, "/").replace(/\/+$/, "");
  return clean.split("/").filter(Boolean).pop() ?? fallback;
}

export function asNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function extractSkillNamesFromListing(value: unknown): string[] {
  const names = new Set<string>();
  const text = JSON.stringify(value ?? "");
  const namesMatch = text.match(/"names"\s*:\s*\[([^\]]+)\]/);
  if (namesMatch) {
    for (const match of namesMatch[1].matchAll(/"([^"]+)"/g)) names.add(match[1]);
  }

  for (const match of text.matchAll(/(?:^|\\n)-\s+([a-z0-9:_-]+):/gi)) {
    names.add(match[1]);
  }

  return [...names].filter((name) => name.length > 1).sort();
}

export function extractInvokedSkills(rawLine: string, catalog: string[]) {
  const found = new Set<string>();
  const catalogSet = new Set(catalog.map((skill) => skill.toLowerCase()));
  for (const match of rawLine.matchAll(/\$([A-Za-z][A-Za-z0-9_-]*(?::[A-Za-z][A-Za-z0-9_-]*)?)/g)) {
    const skill = match[1];
    if (isLikelySkillName(skill, catalogSet)) found.add(skill);
  }

  const lowerLine = rawLine.toLowerCase();
  for (const skill of catalog) {
    const lowerSkill = skill.toLowerCase();
    if (lowerLine.includes(`usa ${lowerSkill}`) || lowerLine.includes(`uso ${lowerSkill}`) || lowerLine.includes(`using ${lowerSkill}`)) {
      if (isLikelySkillName(skill, catalogSet)) found.add(skill);
    }
    if (lowerLine.includes(`skill ${lowerSkill}`) || lowerLine.includes(`${lowerSkill} skill`)) {
      if (isLikelySkillName(skill, catalogSet)) found.add(skill);
    }
  }

  return [...found].sort();
}

export function isLikelySkillName(skill: string, catalogSet = new Set<string>()) {
  const lower = skill.toLowerCase();
  if (skill !== lower) return false;
  if (!/^[a-z][a-z0-9_-]*(?::[a-z][a-z0-9_-]*)?$/.test(skill)) return false;
  if (lower.startsWith("env:")) return false;
  if (catalogSet.has(lower)) return true;
  if (lower.includes(":")) {
    const prefix = lower.split(":")[0];
    return [
      "anthropic-skills",
      "build-web-apps",
      "build-ios-apps",
      "source-command",
      "google-drive",
      "openai-developers",
      "test-android-apps",
      "cloudflare",
      "supabase",
      "github",
      "browser",
      "chrome",
      "canva"
    ].includes(prefix);
  }
  if (lower.includes("-")) return /^[a-z]+(-[a-z]+)+$/.test(lower);
  return [
    "caveman",
    "imagegen",
    "cloudflare",
    "wrangler",
    "durable-objects",
    "sandbox-sdk",
    "web-perf",
    "spreadsheets",
    "documents",
    "presentations",
    "pdf"
  ].includes(lower);
}
