import { brand } from "@pkg/shared/src/brand";
export type ThemePref = "dark" | "light" | "system";
const TK = "brand.theme";
export const getTheme = (): ThemePref => (localStorage.getItem(TK) as ThemePref) ?? brand.defaultTheme;
export function resolvedTheme(p = getTheme()): "dark" | "light" {
  return p === "system" ? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : p;
}
export function applyTheme(p = getTheme()) {
  const t = resolvedTheme(p);
  const vars = brand.themes[t];
  const root = document.documentElement;
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(`--${k}`, v);
  root.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", vars.bg);
}
export function setTheme(p: ThemePref) { localStorage.setItem(TK, p); applyTheme(p); }
