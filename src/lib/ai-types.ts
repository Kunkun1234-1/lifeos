export type AiEndpoint = { url: string; label: string; model: string };

export type AiSettings = {
  endpoints: AiEndpoint[];
  serverModel: string | null;
  endpoint: string | null;
  model: string;
  enabled: boolean;
  configured: boolean;
  hasKey: boolean;
};

export type CatThread = {
  id: string;
  title: string;
  updatedAt: string;
  revision: number;
};
export type CatAction = {
  id: string;
  tool: string;
  title: string;
  args: Record<string, unknown>;
  target?: string;
  warning?: string;
  status: "pending" | "running" | "done" | "cancelled" | "failed";
  result?: string;
};

export type CatTurn = {
  question: string;
  answer: string;
  personal?: boolean;
  sources?: string[];
  localFact?: boolean;
  balancePools?: import("./finance").WalletPoolKey[];
  remembered?: string[];
  memoryFull?: boolean;
  action?: CatAction;
};

export type CatConversation = CatThread & { turns: CatTurn[] };

export type CatContext = {
  energy: string;
  time: string;
  tasks: { id: string; title: string; detail: string }[];
  schedule: string[];
  progress: string;
};
