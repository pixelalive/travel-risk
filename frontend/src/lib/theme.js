// Light / dark theme. The choice lives on <html data-theme="..."> (set before paint by index.html)
// and in localStorage. Components read it with useTheme(); maps and the globe redraw when it changes.
import { useSyncExternalStore } from "react";

const KEY = "tp-theme";
const listeners = new Set();

export const getTheme = () => (document.documentElement.dataset.theme === "light" ? "light" : "dark");

export function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "light" ? "#f3f1ec" : "#0a0a09");
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // private mode: the choice just isn't remembered
  }
  listeners.forEach((fn) => fn());
}

const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const useTheme = () => useSyncExternalStore(subscribe, getTheme, () => "dark");

// Colours that canvas/WebGL code needs as real values (CSS variables don't reach MapLibre or three.js).
export const MAP_COLORS = {
  dark: {
    style: "https://tiles.openfreemap.org/styles/dark",
    route: { shortest: "#d6d3d1", safest: "#34d399", recommended: "#fbbf24" },
    accent: "#34d399",
    accentRgb: "52,211,153",
    pinB: ["#ffffff", "#0a0a09"],
    buildings: ["#1a1a18", "#262522", "#34322e"],
    casing: "#0a0a09",
    placeFill: "#fde68a",
    placeRing: "rgba(251,191,36,0.45)",
    endStroke: "rgba(10,10,9,0.9)",
  },
  light: {
    style: "https://tiles.openfreemap.org/styles/positron",
    route: { shortest: "#57534e", safest: "#059669", recommended: "#d97706" },
    accent: "#059669",
    accentRgb: "5,150,105",
    pinB: ["#1c1917", "#ffffff"],
    buildings: ["#e7e5e4", "#d6d3d1", "#c4c0bb"],
    casing: "#ffffff",
    placeFill: "#f59e0b",
    placeRing: "rgba(217,119,6,0.35)",
    endStroke: "rgba(255,255,255,0.95)",
  },
};
