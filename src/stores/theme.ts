"use client";

import { create } from "zustand";
import { useEffect, useRef } from "react";
import { api } from "@/lib/fetcher";
import { useUser } from "@/hooks/queries";
import { loadSettingsPrefs } from "@/lib/settings-prefs";
import {
  applyTheme,
  defaultThemeConfig,
  loadLocalTheme,
  saveLocalTheme,
  DEFAULT_PORTRAIT_URL,
  type ThemeConfig,
} from "@/lib/theme";

type ThemePatch = Partial<
  Omit<ThemeConfig, "version" | "updatedAt" | "wallpaper" | "palette" | "surface">
> & {
  wallpaper?: Partial<ThemeConfig["wallpaper"]>;
  palette?: Partial<ThemeConfig["palette"]>;
  surface?: Partial<ThemeConfig["surface"]>;
};

let syncTimer: ReturnType<typeof setTimeout> | null = null;

function pushThemeToServer(config: ThemeConfig) {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    void api("/api/user", {
      method: "PATCH",
      json: { preferences: { theme: config } },
    }).catch(() => {});
  }, 600);
}

type ThemeState = {
  config: ThemeConfig;
  hydrated: boolean;
  hydrateLocal: () => void;
  updateTheme: (patch: ThemePatch) => void;
  applyRemote: (config: ThemeConfig) => void;
};

export const useThemeStore = create<ThemeState>((set, get) => ({
  config: defaultThemeConfig(),
  hydrated: false,
  hydrateLocal: () => {
    if (get().hydrated) return;
    const stored = loadLocalTheme();
    const config =
      stored ?? defaultThemeConfig(loadSettingsPrefs().appearance.color);
    applyTheme(config);
    set({ config, hydrated: true });
    if (!stored) saveLocalTheme(config);
  },
  updateTheme: (patch) => {
    const prev = get().config;
    const next: ThemeConfig = {
      ...prev,
      ...patch,
      version: 1,
      updatedAt: Date.now(),
      wallpaper: { ...prev.wallpaper, ...patch.wallpaper },
      palette: { ...prev.palette, ...patch.palette },
      surface: { ...prev.surface, ...patch.surface },
    };
    applyTheme(next);
    saveLocalTheme(next);
    set({ config: next });
    pushThemeToServer(next);
  },
  applyRemote: (config) => {
    applyTheme(config);
    saveLocalTheme(config);
    set({ config });
  },
}));

export function useThemePortrait(): {
  src: string;
  objectPosition: string | undefined;
} {
  const url = useThemeStore((s) => s.config.portraitUrl);
  const fx = useThemeStore((s) => s.config.portraitFocalX);
  const fy = useThemeStore((s) => s.config.portraitFocalY);
  return {
    src: url || DEFAULT_PORTRAIT_URL,
    objectPosition:
      fx == null || fy == null ? undefined : `${fx}% ${fy}%`,
  };
}

/** Mount once in the shell: applies local theme, then reconciles with the server. */
export function useThemeSync() {
  const hydrateLocal = useThemeStore((s) => s.hydrateLocal);
  const { data: user } = useUser();
  const syncedRef = useRef(false);

  useEffect(() => {
    hydrateLocal();
  }, [hydrateLocal]);

  useEffect(() => {
    if (syncedRef.current || !user) return;
    syncedRef.current = true;
    const remote = (user.preferences as { theme?: ThemeConfig } | undefined)?.theme;
    const local = useThemeStore.getState().config;
    if (remote && remote.updatedAt > local.updatedAt) {
      useThemeStore.getState().applyRemote(remote);
      return;
    }
    if (
      !remote ||
      local.updatedAt > remote.updatedAt
    ) {
      if (local.updatedAt > 0) pushThemeToServer(local);
    }
  }, [user]);
}
