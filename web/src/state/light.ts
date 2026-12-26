"use client";
// "Use less data": no background art, web fonts, glow or early page loading. Remembered on this device.
import { useSyncExternalStore } from "react";
import { LIGHT_KEY } from "./light-script";

const CHANGED = "light-changed";

const subscribe = (fn: () => void) => { window.addEventListener(CHANGED, fn); return () => window.removeEventListener(CHANGED, fn); };
export const useLight = () => useSyncExternalStore(subscribe, () => document.documentElement.hasAttribute("data-light"), () => false);

export function setLight(on: boolean) {
  try { localStorage.setItem(LIGHT_KEY, on ? "1" : "0"); } catch {}
  document.documentElement.toggleAttribute("data-light", on);
  window.dispatchEvent(new Event(CHANGED));
}
