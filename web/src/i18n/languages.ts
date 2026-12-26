/** The languages people can choose. English is the source, and shows wherever a translation is missing. */
export const LANGUAGES = {
  en: { name: "English", short: "EN", locale: undefined },
  lg: { name: "Luganda", short: "LG", locale: "en-GB" }, // browsers don't know Luganda month names
  sw: { name: "Kiswahili", short: "SW", locale: "sw" },
} as const;
export type Lang = keyof typeof LANGUAGES;
export const isLang = (l: unknown): l is Lang => typeof l === "string" && Object.hasOwn(LANGUAGES, l);

/** next.config.mjs reads this cookie to serve the right copy of a page. */
export const LANG_COOKIE = "lang";

/** The address as people see it. While a page is being built its path still starts with the language. */
export const plainPath = (path: string) => path.replace(/^\/(en|lg|sw)(?=\/|$)/, "") || "/";
