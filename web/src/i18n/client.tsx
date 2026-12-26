"use client";
import dynamic from "next/dynamic";
import { type ReactNode, createContext, useContext } from "react";
import { type Lang, LANG_COOKIE } from "./languages";
import { type Text, makeText } from "./text";

const english = makeText("en", {});
export const TextContext = createContext<Text>(english);
export const useText = () => useContext(TextContext);

// Each language is its own download, so nobody pays for the ones they don't read.
const PACKS = { lg: dynamic(() => import("./packs/lg")), sw: dynamic(() => import("./packs/sw")) };

export function TextProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  if (lang === "en") return <>{children}</>;
  const Pack = PACKS[lang];
  return <Pack>{children}</Pack>;
}

/** Remembers the choice for a year and loads this page again in that language. */
export function chooseLanguage(lang: Lang) {
  document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=31536000; samesite=lax`;
  location.reload();
}

/**
 * The English under a translation, for the few words where a wrong one could cost money: approvals and warnings.
 * Take it away once a native speaker has checked them (docs/LANGUAGES.md).
 */
export function InEnglish({ k, vars }: { k: string; vars?: Record<string, string | number> }) {
  const { lang } = useText();
  return lang === "en" ? null : <span lang="en" className="mt-1 block text-xs font-normal opacity-75">{english.t(k, vars)}</span>;
}
