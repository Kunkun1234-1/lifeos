"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/fetcher";
import type { MemoryState } from "@/lib/cat-memory";

export const memoryPath = "/api/ai/memory";
export const memoryKey = (userId?: string) => ["cat", userId, "memory"] as const;
type Change = { action: "save"; text: string; id?: string } | { action: "toggle"; enabled: boolean }
  | { action: "remove"; id: string } | { action: "clear" };

export function useCatMemory(userId?: string, active = true) {
  const cache = useQueryClient();
  const key = memoryKey(userId);
  const query = useQuery({
    queryKey: key, enabled: !!userId && active, retry: 1, staleTime: 0,
    queryFn: () => api<MemoryState>(memoryPath, { cache: "no-store" }),
  });
  const change = useMutation({
    mutationFn: (input: Change) => api<MemoryState>(memoryPath, {
      method: "PATCH", json: { ...input, revision: query.data?.revision },
    }),
    onSuccess: state => cache.setQueryData(key, state),
    onError: () => { void cache.invalidateQueries({ queryKey: key }); },
  });
  return { query, change };
}
