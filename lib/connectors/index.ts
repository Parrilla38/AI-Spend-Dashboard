export type UsageConnector = {
  name: string;
  enabled: boolean;
  sync(): Promise<{ insertedEvents: number }>;
};

export const connectors: UsageConnector[] = [];
