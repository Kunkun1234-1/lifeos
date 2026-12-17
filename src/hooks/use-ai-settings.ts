"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/fetcher";
import type { AiSettings } from "@/lib/ai-types";
import { useUser } from "./queries";

export function useAiSettings(active = true) {
  const userId = useUser().data?.id;
  const key = ["ai-settings", userId] as const;
  const query = useQuery({
    queryKey: key, enabled: active && !!userId, retry: 1,
    queryFn: () => api<AiSettings>("/api/ai/settings", { cache: "no-store" }),
  });
  return { query, key, userId };
}
