import { resolvedTheme, useThemeStore } from "@/lib/theme";

/** True when the admin is painted dark (forced, or following a dark OS). */
export function useThemeDark(): boolean {
  return useThemeStore((state) => resolvedTheme(state.theme) === "dark");
}
