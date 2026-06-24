export type Provider = "anthropic" | "openai";

export type UsageEvent = {
  id: string;
  provider: Provider;
  source: "claude-code" | "codex";
  model: string;
  project: string;
  sessionId: string;
  ts: string;
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  reasoningTokens: number;
};

export type PricedUsageEvent = UsageEvent & {
  costUsd: number;
  cacheSavingsUsd: number;
  priced: boolean;
};

export type SkillConfidence = "detectada" | "inferida" | "sin skill detectada";

export type SkillMention = {
  id: string;
  sessionId: string;
  skill: string;
  source: UsageEvent["source"];
  confidence: SkillConfidence;
  ts: string;
};

export type TaskCategory =
  | "codigo"
  | "debugging"
  | "diseno-ui"
  | "documentos"
  | "investigacion"
  | "datos"
  | "automatizacion"
  | "estrategia"
  | "otro";

export type SessionReview = {
  sessionId: string;
  task: TaskCategory;
  rating: number;
  note: string;
  outcome: string;
  updatedAt: string;
};

export type AppSettings = {
  usdToEur: number;
};

export type Plan = {
  id: number;
  name: string;
  provider: Provider;
  monthlyUsd: number;
  activeSince: string;
};

export type Budget = {
  id: number;
  scope: "global" | Provider;
  monthlyUsd: number;
  alertAtPercent: number;
};

export type SyncResult = {
  scannedFiles: number;
  insertedEvents: number;
  insertedSkillMentions: number;
  skippedLines: number;
  unknownModels: string[];
  durationMs: number;
};

export type DashboardSummary = {
  range: "today" | "week" | "month" | "total";
  settings: AppSettings;
  totals: {
    events: number;
    sessions: number;
    tokens: number;
    inputTokens: number;
    outputTokens: number;
    cacheTokens: number;
    reasoningTokens: number;
    costUsd: number;
    monthCostUsd: number;
    todayCostUsd: number;
    subscriptionUsd: number;
    netSavingsUsd: number;
    cacheSavingsUsd: number;
    projectedMonthUsd: number;
    avgDailyMonthUsd: number;
  };
  budgets: Array<Budget & { usedUsd: number; usedPercent: number; status: "ok" | "near" | "over" }>;
  plans: Plan[];
  timeseries: Array<{ date: string; anthropic: number; openai: number; tokens: number }>;
  byModel: Array<{ model: string; provider: Provider; costUsd: number; tokens: number; sessions: number; events: number }>;
  bySkill: Array<{
    skill: string;
    confidence: SkillConfidence;
    costUsd: number;
    tokens: number;
    sessions: number;
    models: string[];
    avgRating: number | null;
    reviewedSessions: number;
  }>;
  taskModelPerformance: Array<{
    task: TaskCategory;
    model: string;
    provider: Provider;
    sessions: number;
    reviewedSessions: number;
    avgRating: number | null;
    avgCostUsd: number;
    avgTokens: number;
    costPerRatingPointUsd: number | null;
  }>;
  recommendations: Array<{
    task: TaskCategory;
    model: string;
    provider: Provider;
    reason: string;
    confidence: "alta" | "media" | "baja" | "faltan datos";
    avgRating: number | null;
    avgCostUsd: number;
    sessions: number;
  }>;
  reviewCoverage: {
    sessions: number;
    reviewed: number;
    percent: number;
  };
  byProject: Array<{ project: string; anthropic: number; openai: number; tokens: number; costUsd: number }>;
  sessions: Array<{
    sessionId: string;
    project: string;
    provider: Provider;
    model: string;
    startTs: string;
    endTs: string;
    events: number;
    tokens: number;
    costUsd: number;
    skills: Array<{ skill: string; confidence: SkillConfidence }>;
    review: SessionReview;
  }>;
  calendar: Array<{ date: string; costUsd: number; tokens: number; level: number }>;
  comparisons: Array<{ project: string; winner: Provider; anthropic: number; openai: number; deltaUsd: number }>;
  heatmap: Array<{ day: number; hour: number; costUsd: number; tokens: number }>;
  providerSplit: Array<{ provider: Provider; costUsd: number; tokens: number }>;
  unknownModels: string[];
};
