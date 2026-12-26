"use client";
import { chooseLanguage, useText } from "@/i18n/client";
import { LANGUAGES, type Lang } from "@/i18n/languages";
import { setLight, useLight } from "@/state/light";

/** In the header of every page, so someone who can't read this language still finds it. */
export function LanguagePicker() {
  const { lang } = useText();
  return (
    <label className="relative flex h-10 items-center gap-1 rounded-xl border border-[#23264a] bg-[#0b0c1e] px-2 text-xs font-semibold text-white focus-within:border-[#0af0f5]">
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18z" /></svg>
      <span aria-hidden>{LANGUAGES[lang].short}</span>
      <select aria-label="Language / Olulimi / Lugha" value={lang} onChange={(e) => chooseLanguage(e.target.value as Lang)}
        className="absolute inset-0 w-full cursor-pointer bg-[#0b0c1e] text-base text-white opacity-0">
        {Object.entries(LANGUAGES).map(([code, l]) => <option key={code} value={code} lang={code}>{l.name}</option>)}
      </select>
    </label>
  );
}

export function LightSwitch() {
  const { t } = useText();
  const light = useLight();
  return (
    <button type="button" role="switch" aria-checked={light} onClick={() => setLight(!light)}
      className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-medium text-[#d5dde2] hover:text-[#0af0f5]">
      {t("Use less data")}
      <span className={`flex h-5 w-9 items-center rounded-full p-0.5 transition ${light ? "justify-end bg-[#0af0f5]" : "bg-[#3a3f66]"}`} aria-hidden><span className="h-4 w-4 rounded-full bg-white" /></span>
    </button>
  );
}
