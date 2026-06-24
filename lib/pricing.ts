import pricingData from "@/data/pricing.json";
import type { PricedUsageEvent, UsageEvent } from "./types";

type PriceRow = {
  provider: string;
  input: number;
  output: number;
  cacheWrite?: number;
  cacheRead?: number;
};

const pricing = pricingData as Record<string, PriceRow>;

export function findPrice(model: string): PriceRow | undefined {
  if (pricing[model]) return pricing[model];

  const lower = model.toLowerCase();
  for (const [pattern, value] of Object.entries(pricing)) {
    if (!pattern.endsWith("*")) continue;
    const prefix = pattern.slice(0, -1).toLowerCase();
    if (lower.startsWith(prefix)) return value;
  }

  if (lower.includes("sonnet")) return pricing["claude-sonnet-*"];
  if (lower.includes("opus")) return pricing["claude-opus-*"];
  if (lower.includes("haiku")) return pricing["claude-haiku-*"];
  if (lower.includes("gpt-5")) return pricing["gpt-5"];
  return undefined;
}

export function priceEvent(event: UsageEvent): PricedUsageEvent {
  const price = findPrice(event.model);
  if (!price) {
    return { ...event, costUsd: 0, cacheSavingsUsd: 0, priced: false };
  }

  const inputCost = (event.inputTokens * price.input) / 1_000_000;
  const outputCost = (event.outputTokens * price.output) / 1_000_000;
  const cacheWriteCost = (event.cacheWriteTokens * (price.cacheWrite ?? price.input)) / 1_000_000;
  const cacheReadCost = (event.cacheReadTokens * (price.cacheRead ?? price.input)) / 1_000_000;
  const cacheSavingsUsd = Math.max(0, (event.cacheReadTokens * price.input) / 1_000_000 - cacheReadCost);

  return {
    ...event,
    costUsd: inputCost + outputCost + cacheWriteCost + cacheReadCost,
    cacheSavingsUsd,
    priced: true
  };
}
