"use client";

import { useEffect, useState } from "react";

/*
 * Per-browser appearance: mode (light | dark | system), applied as html[data-mode].
 * One brand accent (blue) for everyone; globals.css maps the tokens.
 * The public landing page ("/") has its own visual world and stays untouched.
 */
export const THEME_KEY = "crm-theme";
export const DEFAULT_THEME = { mode: "light" };

// The landing page and the public onboarding portal always stay light.
export const themedPath = (p = "") => p !== "/" && !p.startsWith("/onboarding/");

export function readTheme() {
  try {
    return { ...DEFAULT_THEME, ...JSON.parse(localStorage.getItem(THEME_KEY) || "{}") };
  } catch {
    return DEFAULT_THEME;
  }
}

export function applyTheme(t = readTheme()) {
  const el = document.documentElement;
  const dark = t.mode === "dark" || (t.mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  if (dark) el.dataset.mode = "dark";
  else delete el.dataset.mode;
  window.dispatchEvent(new Event("crm-theme"));
}

export function clearTheme() {
  const el = document.documentElement;
  delete el.dataset.mode;
  window.dispatchEvent(new Event("crm-theme"));
}

export function saveTheme(t) {
  try {
    localStorage.setItem(THEME_KEY, JSON.stringify(t));
  } catch {}
  applyTheme(t);
}

const readChart = () => {
  if (typeof window === "undefined") return { in: "#2563eb", out: "#d97706" };
  const cs = getComputedStyle(document.documentElement);
  return {
    in: cs.getPropertyValue("--chart-in").trim() || "#2563eb",
    out: cs.getPropertyValue("--chart-out").trim() || "#d97706",
  };
};

// Chart series colours come from the tokens (they differ per mode). recharts takes plain colour strings, so read the tokens.
export function useChartColors() {
  const [c, setC] = useState({ in: "#2563eb", out: "#d97706" });
  useEffect(() => {
    const update = () => setC(readChart());
    update();
    window.addEventListener("crm-theme", update);
    return () => window.removeEventListener("crm-theme", update);
  }, []);
  return c;
}
