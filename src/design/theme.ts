export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "float-theme";

/** Light until further notice (2026-11-15). Set to "system" to follow the operating system again. */
export const DEFAULT_PREFERENCE: ThemePreference = "light";

export function parsePreference(value: string | null | undefined): ThemePreference {
  return value === "light" || value === "dark" || value === "system" ? value : DEFAULT_PREFERENCE;
}

export function resolveTheme(preference: ThemePreference, systemPrefersDark: boolean): ResolvedTheme {
  if (preference === "system") return systemPrefersDark ? "dark" : "light";
  return preference;
}

// Runs inline in <head> before first paint so there is no flash of the wrong theme.
// Storage can throw in private windows, so the read is wrapped and falls back to the system choice.
export const themeInitScript = `(function(){var p="${DEFAULT_PREFERENCE}";try{p=localStorage.getItem("${THEME_STORAGE_KEY}")||"${DEFAULT_PREFERENCE}"}catch(e){}var d=window.matchMedia("(prefers-color-scheme: dark)").matches;var t=p==="light"||p==="dark"?p:d?"dark":"light";document.documentElement.setAttribute("data-theme",t)})();`;
