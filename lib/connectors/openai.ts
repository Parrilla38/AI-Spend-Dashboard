import type { UsageConnector } from "./index";

export const openaiConnector: UsageConnector = {
  name: "openai-api",
  enabled: Boolean(process.env.OPENAI_API_KEY),
  async sync() {
    return { insertedEvents: 0 };
  }
};
