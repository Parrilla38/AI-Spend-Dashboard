import { countEvents, getBudgets, getEvents, getPlans, getSessionReviews, getSettings, getSkillMentions } from "./db";
import { priceEvent } from "./pricing";
import type { DashboardSummary, Provider, SessionReview, SkillMention, TaskCategory } from "./types";
import { syncUsage } from "./ingest";

type Range = DashboardSummary["range"];

export function getDashboardSummary(autoSync = true, range: Range = "month"): DashboardSummary {
  if (autoSync && countEvents() === 0) syncUsage();

  const allEvents = getEvents().map(priceEvent);
  const events = filterByRange(allEvents, range);
  const skillMentions = getSkillMentions();
  const reviews = getSessionReviews();
  const sessionRows = makeSessions(events, skillMentions, reviews);
  const plans = getPlans();
  const budgets = getBudgets();
  const settings = getSettings();
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const month = today.slice(0, 7);

  const total = events.reduce(
    (acc, event) => {
      acc.inputTokens += event.inputTokens;
      acc.outputTokens += event.outputTokens;
      acc.cacheTokens += event.cacheReadTokens + event.cacheWriteTokens;
      acc.reasoningTokens += event.reasoningTokens;
      acc.costUsd += event.costUsd;
      acc.cacheSavingsUsd += event.cacheSavingsUsd;
      if (event.ts.slice(0, 10) === today) acc.todayCostUsd += event.costUsd;
      if (event.ts.slice(0, 7) === month) acc.monthCostUsd += event.costUsd;
      acc.sessions.add(event.sessionId);
      return acc;
    },
    {
      inputTokens: 0,
      outputTokens: 0,
      cacheTokens: 0,
      reasoningTokens: 0,
      costUsd: 0,
      monthCostUsd: 0,
      todayCostUsd: 0,
      cacheSavingsUsd: 0,
      sessions: new Set<string>()
    }
  );

  const subscriptionUsd = plans.reduce((sum, plan) => sum + plan.monthlyUsd, 0);
  const budgetsWithUsage = budgets.map((budget) => {
    const usedUsd =
      budget.scope === "global"
        ? allEvents.filter((event) => event.ts.slice(0, 7) === month).reduce((sum, event) => sum + event.costUsd, 0)
        : allEvents.filter((event) => event.provider === budget.scope && event.ts.slice(0, 7) === month).reduce((sum, event) => sum + event.costUsd, 0);
    const usedPercent = budget.monthlyUsd > 0 ? (usedUsd / budget.monthlyUsd) * 100 : 0;
    return {
      ...budget,
      usedUsd,
      usedPercent,
      status: usedPercent >= 100 ? ("over" as const) : usedPercent >= budget.alertAtPercent ? ("near" as const) : ("ok" as const)
    };
  });
  const avgDailyMonthUsd = monthlyAverage(allEvents);

  return {
    range,
    settings,
    totals: {
      events: events.length,
      sessions: total.sessions.size,
      tokens: total.inputTokens + total.outputTokens + total.cacheTokens + total.reasoningTokens,
      inputTokens: total.inputTokens,
      outputTokens: total.outputTokens,
      cacheTokens: total.cacheTokens,
      reasoningTokens: total.reasoningTokens,
      costUsd: round(total.costUsd),
      monthCostUsd: round(total.monthCostUsd),
      todayCostUsd: round(total.todayCostUsd),
      subscriptionUsd: round(subscriptionUsd),
      netSavingsUsd: round(total.monthCostUsd - subscriptionUsd),
      cacheSavingsUsd: round(total.cacheSavingsUsd),
      avgDailyMonthUsd: round(avgDailyMonthUsd),
      projectedMonthUsd: round(projectMonth(avgDailyMonthUsd))
    },
    budgets: budgetsWithUsage,
    plans,
    timeseries: makeTimeseries(events),
    byModel: makeByModel(events),
    bySkill: makeBySkill(sessionRows),
    taskModelPerformance: makeTaskModelPerformance(sessionRows),
    recommendations: makeRecommendations(makeTaskModelPerformance(sessionRows)),
    reviewCoverage: makeReviewCoverage(sessionRows),
    byProject: makeByProject(events),
    sessions: sessionRows.slice(0, 30),
    calendar: makeCalendar(allEvents),
    comparisons: makeComparisons(events),
    heatmap: makeHeatmap(events),
    providerSplit: makeProviderSplit(events),
    unknownModels: [...new Set(events.filter((event) => !event.priced).map((event) => event.model))].sort()
  };
}

function filterByRange(events: ReturnType<typeof priceEvent>[], range: Range) {
  if (range === "total") return events;
  const now = new Date();
  const start = new Date(now);
  if (range === "today") start.setHours(0, 0, 0, 0);
  if (range === "week") start.setDate(now.getDate() - 6), start.setHours(0, 0, 0, 0);
  if (range === "month") start.setDate(1), start.setHours(0, 0, 0, 0);
  return events.filter((event) => new Date(event.ts) >= start);
}

function monthlyAverage(events: ReturnType<typeof priceEvent>[]) {
  const now = new Date();
  const month = now.toISOString().slice(0, 7);
  const spent = events.filter((event) => event.ts.slice(0, 7) === month).reduce((sum, event) => sum + event.costUsd, 0);
  return spent / Math.max(1, now.getDate());
}

function projectMonth(avgDailyMonthUsd: number) {
  const now = new Date();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return avgDailyMonthUsd * daysInMonth;
}

function makeTimeseries(events: ReturnType<typeof priceEvent>[]) {
  const map = new Map<string, { date: string; anthropic: number; openai: number; tokens: number }>();
  for (const event of events) {
    const date = event.ts.slice(0, 10);
    const row = map.get(date) ?? { date, anthropic: 0, openai: 0, tokens: 0 };
    row[event.provider] += event.costUsd;
    row.tokens += event.inputTokens + event.outputTokens + event.cacheReadTokens + event.cacheWriteTokens + event.reasoningTokens;
    map.set(date, row);
  }
  return [...map.values()].slice(-45).map((row) => ({ ...row, anthropic: round(row.anthropic), openai: round(row.openai) }));
}

function makeByModel(events: ReturnType<typeof priceEvent>[]) {
  const map = new Map<string, { model: string; provider: Provider; costUsd: number; tokens: number; sessions: Set<string>; events: number }>();
  for (const event of events) {
    const row = map.get(event.model) ?? { model: event.model, provider: event.provider, costUsd: 0, tokens: 0, sessions: new Set<string>(), events: 0 };
    row.costUsd += event.costUsd;
    row.tokens += event.inputTokens + event.outputTokens + event.cacheReadTokens + event.cacheWriteTokens + event.reasoningTokens;
    row.sessions.add(event.sessionId);
    row.events++;
    map.set(event.model, row);
  }
  return [...map.values()]
    .map((row) => ({ ...row, costUsd: round(row.costUsd), sessions: row.sessions.size }))
    .sort((a, b) => b.costUsd - a.costUsd)
    .slice(0, 8);
}

function makeByProject(events: ReturnType<typeof priceEvent>[]) {
  const map = new Map<string, { project: string; anthropic: number; openai: number; tokens: number; costUsd: number }>();
  for (const event of events) {
    const row = map.get(event.project) ?? { project: event.project, anthropic: 0, openai: 0, tokens: 0, costUsd: 0 };
    row[event.provider] += event.costUsd;
    row.costUsd += event.costUsd;
    row.tokens += event.inputTokens + event.outputTokens + event.cacheReadTokens + event.cacheWriteTokens + event.reasoningTokens;
    map.set(event.project, row);
  }
  return [...map.values()]
    .map((row) => ({ ...row, anthropic: round(row.anthropic), openai: round(row.openai), costUsd: round(row.costUsd) }))
    .sort((a, b) => b.costUsd - a.costUsd)
    .slice(0, 12);
}

function makeSessions(events: ReturnType<typeof priceEvent>[], skillMentions: SkillMention[] = [], reviews: SessionReview[] = []) {
  const skillsBySession = new Map<string, Map<string, SkillMention["confidence"]>>();
  for (const mention of skillMentions) {
    const row = skillsBySession.get(mention.sessionId) ?? new Map<string, SkillMention["confidence"]>();
    const previous = row.get(mention.skill);
    row.set(mention.skill, previous === "detectada" || mention.confidence === "detectada" ? "detectada" : mention.confidence);
    skillsBySession.set(mention.sessionId, row);
  }
  const reviewBySession = new Map(reviews.map((review) => [review.sessionId, review]));
  const map = new Map<
    string,
    {
      sessionId: string;
      project: string;
      provider: Provider;
      model: string;
      startTs: string;
      endTs: string;
      events: number;
      tokens: number;
      costUsd: number;
    }
  >();
  for (const event of events) {
    const row =
      map.get(event.sessionId) ??
      {
        sessionId: event.sessionId,
        project: event.project,
        provider: event.provider,
        model: event.model,
        startTs: event.ts,
        endTs: event.ts,
        events: 0,
        tokens: 0,
        costUsd: 0
      };
    row.startTs = event.ts < row.startTs ? event.ts : row.startTs;
    row.endTs = event.ts > row.endTs ? event.ts : row.endTs;
    row.events++;
    row.tokens += event.inputTokens + event.outputTokens + event.cacheReadTokens + event.cacheWriteTokens + event.reasoningTokens;
    row.costUsd += event.costUsd;
    map.set(event.sessionId, row);
  }
  return [...map.values()]
    .map((row) => ({
      ...row,
      costUsd: round(row.costUsd),
      skills: [...(skillsBySession.get(row.sessionId) ?? new Map()).entries()].map(([skill, confidence]) => ({ skill, confidence })),
      review: reviewBySession.get(row.sessionId) ?? defaultReview(row)
    }))
    .sort((a, b) => b.costUsd - a.costUsd)
    .map((row) => ({
      ...row,
      skills: row.skills.length ? row.skills : [{ skill: "sin skill detectada", confidence: "sin skill detectada" as const }]
    }));
}

function makeBySkill(sessions: ReturnType<typeof makeSessions>) {
  const map = new Map<
    string,
    {
      skill: string;
      confidence: SkillMention["confidence"];
      costUsd: number;
      tokens: number;
      sessions: Set<string>;
      models: Set<string>;
      ratings: number[];
    }
  >();
  for (const session of sessions) {
    for (const skill of session.skills) {
      const row =
        map.get(skill.skill) ??
        {
          skill: skill.skill,
          confidence: skill.confidence,
          costUsd: 0,
          tokens: 0,
          sessions: new Set<string>(),
          models: new Set<string>(),
          ratings: [] as number[]
        };
      row.confidence = row.confidence === "detectada" || skill.confidence === "detectada" ? "detectada" : skill.confidence;
      row.costUsd += session.costUsd;
      row.tokens += session.tokens;
      row.sessions.add(session.sessionId);
      row.models.add(session.model);
      if (session.review.rating > 0) row.ratings.push(session.review.rating);
      map.set(skill.skill, row);
    }
  }

  return [...map.values()]
    .map((row) => ({
      skill: row.skill,
      confidence: row.confidence,
      costUsd: round(row.costUsd),
      tokens: row.tokens,
      sessions: row.sessions.size,
      models: [...row.models].sort().slice(0, 4),
      avgRating: row.ratings.length ? round(row.ratings.reduce((sum, value) => sum + value, 0) / row.ratings.length) : null,
      reviewedSessions: row.ratings.length
    }))
    .sort((a, b) => b.costUsd - a.costUsd)
    .slice(0, 20);
}

function makeTaskModelPerformance(sessions: ReturnType<typeof makeSessions>) {
  const map = new Map<
    string,
    {
      task: TaskCategory;
      model: string;
      provider: Provider;
      sessions: number;
      reviewedSessions: number;
      ratings: number[];
      costUsd: number;
      tokens: number;
    }
  >();
  for (const session of sessions) {
    const task = session.review.task;
    const key = `${task}:${session.model}`;
    const row =
      map.get(key) ??
      {
        task,
        model: session.model,
        provider: session.provider,
        sessions: 0,
        reviewedSessions: 0,
        ratings: [] as number[],
        costUsd: 0,
        tokens: 0
      };
    row.sessions++;
    row.costUsd += session.costUsd;
    row.tokens += session.tokens;
    if (session.review.rating > 0) {
      row.reviewedSessions++;
      row.ratings.push(session.review.rating);
    }
    map.set(key, row);
  }

  return [...map.values()]
    .map((row) => {
      const avgRating = row.ratings.length ? row.ratings.reduce((sum, value) => sum + value, 0) / row.ratings.length : null;
      const avgCostUsd = row.sessions ? row.costUsd / row.sessions : 0;
      return {
        task: row.task,
        model: row.model,
        provider: row.provider,
        sessions: row.sessions,
        reviewedSessions: row.reviewedSessions,
        avgRating: avgRating === null ? null : round(avgRating),
        avgCostUsd: round(avgCostUsd),
        avgTokens: Math.round(row.tokens / Math.max(1, row.sessions)),
        costPerRatingPointUsd: avgRating ? round(avgCostUsd / avgRating) : null
      };
    })
    .sort((a, b) => (b.avgRating ?? 0) - (a.avgRating ?? 0) || a.avgCostUsd - b.avgCostUsd)
    .slice(0, 40);
}

function makeRecommendations(rows: ReturnType<typeof makeTaskModelPerformance>) {
  const byTask = new Map<TaskCategory, typeof rows>();
  for (const row of rows) byTask.set(row.task, [...(byTask.get(row.task) ?? []), row]);
  return [...byTask.entries()].map(([task, taskRows]) => {
    const reviewed = taskRows.filter((row) => row.reviewedSessions > 0 && row.avgRating !== null);
    if (reviewed.length === 0) {
      const fallback = taskRows[0];
      return {
        task,
        model: fallback?.model ?? "Sin datos",
        provider: fallback?.provider ?? ("openai" as Provider),
        reason: "Faltan valoraciones manuales para recomendar con fiabilidad.",
        confidence: "faltan datos" as const,
        avgRating: null,
        avgCostUsd: fallback?.avgCostUsd ?? 0,
        sessions: fallback?.sessions ?? 0
      };
    }
    const winner = reviewed.sort((a, b) => {
      const scoreA = (a.avgRating ?? 0) * 2 - a.avgCostUsd;
      const scoreB = (b.avgRating ?? 0) * 2 - b.avgCostUsd;
      return scoreB - scoreA;
    })[0];
    const confidence: "alta" | "media" | "baja" = winner.reviewedSessions >= 5 ? "alta" : winner.reviewedSessions >= 2 ? "media" : "baja";
    return {
      task,
      model: winner.model,
      provider: winner.provider,
      reason: `${winner.reviewedSessions} valoracion(es), media ${winner.avgRating}/5 y coste medio ${round(winner.avgCostUsd)} USD base.`,
      confidence,
      avgRating: winner.avgRating,
      avgCostUsd: winner.avgCostUsd,
      sessions: winner.sessions
    };
  });
}

function makeReviewCoverage(sessions: ReturnType<typeof makeSessions>) {
  const reviewed = sessions.filter((session) => session.review.rating > 0).length;
  return {
    sessions: sessions.length,
    reviewed,
    percent: sessions.length ? round((reviewed / sessions.length) * 100) : 0
  };
}

function defaultReview(session: { sessionId: string; project: string; model: string }): SessionReview {
  return {
    sessionId: session.sessionId,
    task: inferTask(`${session.project} ${session.model}`),
    rating: 0,
    note: "",
    outcome: "",
    updatedAt: ""
  };
}

function inferTask(value: string): TaskCategory {
  const text = value.toLowerCase();
  if (/(debug|fix|bug|error|corrige|arregla|qa|test)/.test(text)) return "debugging";
  if (/(ui|frontend|diseño|design|css|responsive|web|dashboard|panel)/.test(text)) return "diseno-ui";
  if (/(doc|pdf|word|ppt|presentacion|slides|documento)/.test(text)) return "documentos";
  if (/(research|investiga|verifica|busca|analiza)/.test(text)) return "investigacion";
  if (/(data|csv|xlsx|sheet|sql|db|supabase|datos)/.test(text)) return "datos";
  if (/(automat|worker|cron|pipeline|script)/.test(text)) return "automatizacion";
  if (/(plan|estrateg|negocio|comercial|arquitect)/.test(text)) return "estrategia";
  if (/(code|codigo|next|react|flutter|swift|python|typescript|api)/.test(text)) return "codigo";
  return "otro";
}

function makeCalendar(events: ReturnType<typeof priceEvent>[]) {
  const map = new Map<string, { date: string; costUsd: number; tokens: number; level: number }>();
  for (const event of events) {
    const date = event.ts.slice(0, 10);
    const row = map.get(date) ?? { date, costUsd: 0, tokens: 0, level: 0 };
    row.costUsd += event.costUsd;
    row.tokens += event.inputTokens + event.outputTokens + event.cacheReadTokens + event.cacheWriteTokens + event.reasoningTokens;
    map.set(date, row);
  }
  const rows = [...map.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-84);
  const max = Math.max(1, ...rows.map((row) => row.costUsd));
  return rows.map((row) => ({ ...row, costUsd: round(row.costUsd), level: row.costUsd === 0 ? 0 : Math.min(4, Math.ceil((row.costUsd / max) * 4)) }));
}

function makeComparisons(events: ReturnType<typeof priceEvent>[]) {
  const projects = makeByProject(events);
  return projects.map((project) => {
    const winner: Provider = project.anthropic >= project.openai ? "anthropic" : "openai";
    return {
      project: project.project,
      winner,
      anthropic: project.anthropic,
      openai: project.openai,
      deltaUsd: round(Math.abs(project.anthropic - project.openai))
    };
  });
}

function makeHeatmap(events: ReturnType<typeof priceEvent>[]) {
  const map = new Map<string, { day: number; hour: number; costUsd: number; tokens: number }>();
  for (const event of events) {
    const date = new Date(event.ts);
    if (Number.isNaN(date.getTime())) continue;
    const day = date.getDay();
    const hour = date.getHours();
    const key = `${day}-${hour}`;
    const row = map.get(key) ?? { day, hour, costUsd: 0, tokens: 0 };
    row.costUsd += event.costUsd;
    row.tokens += event.inputTokens + event.outputTokens + event.cacheReadTokens + event.cacheWriteTokens + event.reasoningTokens;
    map.set(key, row);
  }
  return [...map.values()].map((row) => ({ ...row, costUsd: round(row.costUsd) }));
}

function makeProviderSplit(events: ReturnType<typeof priceEvent>[]) {
  const providers: Provider[] = ["anthropic", "openai"];
  return providers.map((provider) => {
    const rows = events.filter((event) => event.provider === provider);
    return {
      provider,
      costUsd: round(rows.reduce((sum, event) => sum + event.costUsd, 0)),
      tokens: rows.reduce((sum, event) => sum + event.inputTokens + event.outputTokens + event.cacheReadTokens + event.cacheWriteTokens + event.reasoningTokens, 0)
    };
  });
}

function round(value: number) {
  return Math.round(value * 100) / 100;
}
