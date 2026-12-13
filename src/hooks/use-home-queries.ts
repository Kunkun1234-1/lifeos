"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  BuyHomeItemInput,
  HomeSnapshotDTO,
  OwnedHomeItemDTO,
  SaveHomeLayoutInput,
} from "@lifeos/contracts";
import type { UserSnapshot } from "@/lib/types";
import { qk } from "@/hooks/queries";
import { api } from "@/lib/fetcher";

export const homeQueryKeys = {
  home: ["home"] as const,
};

export interface BuyHomeItemResponse {
  item: OwnedHomeItemDTO;
  gold: number;
  spentGold: number;
}

type UseHomeOptions = {
  enabled?: boolean;
};

export function useHome(options: UseHomeOptions = {}) {
  return useQuery({
    queryKey: homeQueryKeys.home,
    queryFn: () => api<HomeSnapshotDTO>("/api/home", { backend: true }),
    enabled: options.enabled,
    retry: 0,
    staleTime: 30_000,
  });
}

export function useSaveHomeLayout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SaveHomeLayoutInput) =>
      api<HomeSnapshotDTO>("/api/home/layout", {
        method: "PUT",
        json: input,
        backend: true,
      }),
    onSuccess: (data) => {
      if (
        data &&
        Array.isArray(data.items) &&
        Array.isArray(data.placements)
      ) {
        qc.setQueryData<HomeSnapshotDTO>(homeQueryKeys.home, data);
      }
      qc.invalidateQueries({ queryKey: homeQueryKeys.home });
      qc.invalidateQueries({ queryKey: qk.user });
      qc.invalidateQueries({ queryKey: qk.dashboard });
    },
  });
}

export function useBuyHomeItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: BuyHomeItemInput) =>
      api<BuyHomeItemResponse>("/api/home/shop/buy", {
        method: "POST",
        json: input,
        backend: true,
      }),
    onSuccess: (data) => {
      if (data?.item) {
        qc.setQueryData<UserSnapshot>(qk.user,prev=>prev?.currency
          ? {...prev,currency:{...prev.currency,gold:data.gold}} : prev);
        qc.setQueryData<HomeSnapshotDTO>(homeQueryKeys.home, (prev) => {
          if (!prev) return prev;
          const exists = prev.items.some(
            (item) => item.itemKey === data.item.itemKey,
          );
          const nextItems = exists
            ? prev.items.map((item) =>
                item.itemKey === data.item.itemKey ? data.item : item,
              )
            : [...prev.items, data.item];
          return {
            ...prev,
            items: nextItems,
            gold: data.gold,
          };
        });
      }
      qc.invalidateQueries({ queryKey: homeQueryKeys.home });
      qc.invalidateQueries({ queryKey: qk.user });
      qc.invalidateQueries({ queryKey: qk.dashboard });
    },
  });
}
