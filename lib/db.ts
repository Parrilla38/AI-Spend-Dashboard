import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import type { AppSettings, Budget, Plan, SessionReview, SkillMention, UsageEvent } from "./types";

const dataDir = path.join(process.cwd(), "data");
const dbPath = path.join(dataDir, "usage.sqlite");

let db: Database.Database | undefined;

export function getDb() {
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  if (!db) {
    db = new Database(dbPath);
    db.pragma("journal_mode = WAL");
    initDb(db);
  }
  return db;
}

function initDb(database: Database.Database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      source TEXT NOT NULL,
      model TEXT NOT NULL,
      project TEXT NOT NULL,
      sessionId TEXT NOT NULL,
      ts TEXT NOT NULL,
      inputTokens INTEGER NOT NULL,
      outputTokens INTEGER NOT NULL,
      cacheWriteTokens INTEGER NOT NULL,
      cacheReadTokens INTEGER NOT NULL,
      reasoningTokens INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_events_ts ON events(ts);
    CREATE INDEX IF NOT EXISTS idx_events_provider ON events(provider);
    CREATE INDEX IF NOT EXISTS idx_events_model ON events(model);
    CREATE INDEX IF NOT EXISTS idx_events_project ON events(project);

    CREATE TABLE IF NOT EXISTS ingest_state (
      filePath TEXT PRIMARY KEY,
      mtimeMs REAL NOT NULL,
      lineCount INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      provider TEXT NOT NULL,
      monthlyUsd REAL NOT NULL,
      activeSince TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS budgets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      scope TEXT NOT NULL UNIQUE,
      monthlyUsd REAL NOT NULL,
      alertAtPercent REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS skill_mentions (
      id TEXT PRIMARY KEY,
      sessionId TEXT NOT NULL,
      skill TEXT NOT NULL,
      source TEXT NOT NULL,
      confidence TEXT NOT NULL,
      ts TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_skill_mentions_session ON skill_mentions(sessionId);
    CREATE INDEX IF NOT EXISTS idx_skill_mentions_skill ON skill_mentions(skill);

    CREATE TABLE IF NOT EXISTS session_reviews (
      sessionId TEXT PRIMARY KEY,
      task TEXT NOT NULL,
      rating INTEGER NOT NULL,
      note TEXT NOT NULL,
      outcome TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  database.exec(`
    DELETE FROM plans
    WHERE (name = 'Claude Code' AND provider = 'anthropic' AND monthlyUsd = 100)
       OR (name = 'Codex' AND provider = 'openai' AND monthlyUsd = 20);

    DELETE FROM budgets
    WHERE scope = 'global' AND monthlyUsd = 250 AND alertAtPercent = 80;
  `);

  database
    .prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('usdToEur', '0.92')")
    .run();
}

export function insertEvents(events: UsageEvent[]) {
  if (events.length === 0) return 0;
  const database = getDb();
  const stmt = database.prepare(`
    INSERT OR IGNORE INTO events (
      id, provider, source, model, project, sessionId, ts,
      inputTokens, outputTokens, cacheWriteTokens, cacheReadTokens, reasoningTokens
    ) VALUES (
      @id, @provider, @source, @model, @project, @sessionId, @ts,
      @inputTokens, @outputTokens, @cacheWriteTokens, @cacheReadTokens, @reasoningTokens
    )
  `);
  const tx = database.transaction((rows: UsageEvent[]) => {
    let inserted = 0;
    for (const row of rows) {
      const result = stmt.run(row);
      inserted += result.changes;
    }
    return inserted;
  });
  return tx(events) as number;
}

export function getIngestState(filePath: string) {
  return getDb().prepare("SELECT filePath, mtimeMs, lineCount FROM ingest_state WHERE filePath = ?").get(filePath) as
    | { filePath: string; mtimeMs: number; lineCount: number }
    | undefined;
}

export function setIngestState(filePath: string, mtimeMs: number, lineCount: number) {
  getDb()
    .prepare(
      "INSERT INTO ingest_state (filePath, mtimeMs, lineCount) VALUES (?, ?, ?) ON CONFLICT(filePath) DO UPDATE SET mtimeMs = excluded.mtimeMs, lineCount = excluded.lineCount"
    )
    .run(filePath, mtimeMs, lineCount);
}

export function getEvents(): UsageEvent[] {
  return getDb().prepare("SELECT * FROM events ORDER BY ts ASC").all() as UsageEvent[];
}

export function countEvents(): number {
  return (getDb().prepare("SELECT COUNT(*) AS count FROM events").get() as { count: number }).count;
}

export function getPlans(): Plan[] {
  return getDb().prepare("SELECT * FROM plans ORDER BY provider, name").all() as Plan[];
}

export function upsertPlan(plan: Omit<Plan, "id"> & { id?: number }) {
  const database = getDb();
  if (plan.id) {
    database
      .prepare("UPDATE plans SET name = ?, provider = ?, monthlyUsd = ?, activeSince = ? WHERE id = ?")
      .run(plan.name, plan.provider, plan.monthlyUsd, plan.activeSince, plan.id);
    return plan.id;
  }
  return Number(
    database
      .prepare("INSERT INTO plans (name, provider, monthlyUsd, activeSince) VALUES (?, ?, ?, ?)")
      .run(plan.name, plan.provider, plan.monthlyUsd, plan.activeSince).lastInsertRowid
  );
}

export function deletePlan(id: number) {
  getDb().prepare("DELETE FROM plans WHERE id = ?").run(id);
}

export function getBudgets(): Budget[] {
  return getDb().prepare("SELECT * FROM budgets ORDER BY scope").all() as Budget[];
}

export function upsertBudget(budget: Omit<Budget, "id"> & { id?: number }) {
  const database = getDb();
  if (budget.id) {
    database.prepare("UPDATE budgets SET scope = ?, monthlyUsd = ?, alertAtPercent = ? WHERE id = ?").run(
      budget.scope,
      budget.monthlyUsd,
      budget.alertAtPercent,
      budget.id
    );
    return budget.id;
  }
  return Number(
    database
      .prepare("INSERT INTO budgets (scope, monthlyUsd, alertAtPercent) VALUES (?, ?, ?) ON CONFLICT(scope) DO UPDATE SET monthlyUsd = excluded.monthlyUsd, alertAtPercent = excluded.alertAtPercent")
      .run(budget.scope, budget.monthlyUsd, budget.alertAtPercent).lastInsertRowid
  );
}

export function deleteBudget(id: number) {
  getDb().prepare("DELETE FROM budgets WHERE id = ?").run(id);
}

export function insertSkillMentions(mentions: SkillMention[]) {
  if (mentions.length === 0) return 0;
  const stmt = getDb().prepare(`
    INSERT OR IGNORE INTO skill_mentions (
      id, sessionId, skill, source, confidence, ts
    ) VALUES (
      @id, @sessionId, @skill, @source, @confidence, @ts
    )
  `);
  const tx = getDb().transaction((rows: SkillMention[]) => {
    let inserted = 0;
    for (const row of rows) inserted += stmt.run(row).changes;
    return inserted;
  });
  return tx(mentions) as number;
}

export function getSkillMentions(): SkillMention[] {
  return getDb().prepare("SELECT * FROM skill_mentions ORDER BY ts ASC").all() as SkillMention[];
}

export function getSessionReviews(): SessionReview[] {
  return getDb().prepare("SELECT * FROM session_reviews ORDER BY updatedAt DESC").all() as SessionReview[];
}

export function getSessionReview(sessionId: string): SessionReview | undefined {
  return getDb().prepare("SELECT * FROM session_reviews WHERE sessionId = ?").get(sessionId) as SessionReview | undefined;
}

export function upsertSessionReview(review: SessionReview) {
  getDb()
    .prepare(
      `INSERT INTO session_reviews (sessionId, task, rating, note, outcome, updatedAt)
       VALUES (@sessionId, @task, @rating, @note, @outcome, @updatedAt)
       ON CONFLICT(sessionId) DO UPDATE SET
         task = excluded.task,
         rating = excluded.rating,
         note = excluded.note,
         outcome = excluded.outcome,
         updatedAt = excluded.updatedAt`
    )
    .run(review);
}

export function getSettings(): AppSettings {
  const usdToEurRow = getDb().prepare("SELECT value FROM settings WHERE key = 'usdToEur'").get() as { value: string } | undefined;
  const usdToEur = Number(usdToEurRow?.value ?? 0.92);
  return {
    usdToEur: Number.isFinite(usdToEur) && usdToEur > 0 ? usdToEur : 0.92
  };
}

export function updateSettings(settings: AppSettings) {
  getDb()
    .prepare("INSERT INTO settings (key, value) VALUES ('usdToEur', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(String(settings.usdToEur));
}
