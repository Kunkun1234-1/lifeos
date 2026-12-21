export const thinkingModes = ["auto", "deep", "fast"] as const;
export type ThinkingMode = typeof thinkingModes[number];
export type AiRun = {
  model: string;
  mode: "deep" | "fast" | "provider";
  desktop?: boolean;
  reasoningTokens?: number;
  verified?: boolean;
};

export type AiEndpoint = { url: string; label: string; model: string };

export type AiSettings = {
  endpoints: AiEndpoint[];
  thinkingMode: ThinkingMode;
  serverProvider: "deepseek" | "openai" | "other";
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
  linked?: Record<string, string>;
  noteVersion?: string;
  rewardVersion?: string;
  transactionVersion?: string;
  steps?: CatAction[];
  warning?: string;
  status: "pending" | "running" | "done" | "cancelled" | "failed";
  result?: string;
  record?: CatRecord;
  deletedNoteIds?: string[];
};

// The server creates every reference from a scoped read or a saved receipt.
// Links are resolved using a fixed route table, never model output.
export type CatRecord = {
  module: string;
  id: string;
  title: string;
  detail?: string;
  trash?: boolean;
  folder?: boolean;
  quickAction?: "complete" | "tick";
};
export const libraryScopes = ["library", "folders", "archive", "trash"] as const;
export type LibraryQuery = { scope: typeof libraryScopes[number]; q: string };
export type CatSearch = {
  q?: string;
  tag?: string;
  kind?: string;
  pagesOnly?: boolean;
  allWords?: boolean;
  parentId?: string | null;
  archived?: boolean;
  trash?: boolean;
  offset: number;
  total: number;
};

export type CatTurn = {
  question: string;
  answer: string;
  personal?: boolean;
  aiRun?: AiRun;
  modelError?: boolean;
  sources?: string[];
  records?: CatRecord[];
  search?: CatSearch;
  reading?: { offset: number; more: boolean; version: string };
  listing?: { offset: number; total: number; query: string };
  destination?: string;
  needsTitle?: "笔记" | "文档" | "文件夹" | "任务" | "待办" | "习惯" | "项目";
  revisionPrompt?: string;
  chooseTarget?: string;
  clarification?: { request: string; focus?: CatRecord };
  localFact?: boolean;
  balancePools?: import("./finance").WalletPoolKey[];
  remembered?: string[];
  memoryFull?: boolean;
  action?: CatAction;
};

export type CatConversation = CatThread & { turns: CatTurn[] };

// No credentials, endpoints or executable actions cross the desktop bridge.
export const localModelId = "qwen3-4b-instruct-2507" as const;
export type DeviceModel = { model: "deepseek-flash" | "deepseek-v4-pro" | typeof localModelId; thinkingMode: ThinkingMode };
export type DevicePrompt = {
  observedAt?: number;
  tag: string;
  model: DeviceModel["model"];
  messages: { role: "system" | "user" | "assistant"; content: string }[];
  json: boolean;
  deep: boolean;
  limit: number;
};
export type DeviceAnswer = { tag: string; content: string; observedAt?: number };

export type CatContext = {
  energy: string;
  time: string;
  tasks: { id: string; title: string; detail: string }[];
  schedule: string[];
  progress: string;
};
