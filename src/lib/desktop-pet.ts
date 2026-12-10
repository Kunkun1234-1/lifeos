export type DesktopPetConfig = {
  size: number;
  alwaysOnTop: boolean;
  allWorkspaces: boolean;
  clickThrough: boolean;
  workMinutes: number;
  restMinutes: number;
};
export const DEFAULT_DESKTOP_PET: DesktopPetConfig = {
  size: 560, alwaysOnTop: true, allWorkspaces: true, clickThrough: true,
  workMinutes: 25, restMinutes: 5,
};
const STORAGE_KEY = "lifeos.desktop-pet.preferences.v1";
export function loadDesktopPetConfig(): DesktopPetConfig {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    const result = { ...DEFAULT_DESKTOP_PET };
    if (!saved || typeof saved !== "object") return result;
    for (const key of ["alwaysOnTop", "allWorkspaces", "clickThrough"] as const) {
      if (typeof saved[key] === "boolean") result[key] = saved[key];
    }
    for (const key of ["size", "workMinutes", "restMinutes"] as const) {
      const min = key === "size" ? 320 : 1, max = key === "size" ? 800 : 180;
      if (Number.isInteger(saved[key]) && saved[key] >= min && saved[key] <= max) result[key] = saved[key];
    }
    return result;
  } catch { return { ...DEFAULT_DESKTOP_PET }; }
}
export function saveDesktopPetConfig(config: DesktopPetConfig) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}
export function desktopPetLink(config?: DesktopPetConfig) {
  const url = new URL("lifeos-pet://companion");
  url.searchParams.set("action", config ? "configure" : "show");
  if (config) url.searchParams.set("config", JSON.stringify(config));
  return url.href;
}
