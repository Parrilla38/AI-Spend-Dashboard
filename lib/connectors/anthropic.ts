import type { UsageConnector } from "./index";

export const anthropicConnector: UsageConnector = {
  name: "anthropic-api",
  enabled: Boolean(process.env.ANTHROPIC_API_KEY),
  async sync() {
    return { insertedEvents: 0 };
  }
};
