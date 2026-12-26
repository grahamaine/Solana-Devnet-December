import "server-only";
import { type Lang, isLang } from "./languages";
import { lg } from "./lg";
import { sw } from "./sw";
import { makeText } from "./text";

const TEXT = { en: makeText("en", {}), lg: makeText("lg", lg), sw: makeText("sw", sw) };
export type LangParams = { params: Promise<{ lang: string }> };
/** For pages made on the server. Pages in the browser use useText(). */
export const textFor = (lang: Lang | string) => TEXT[isLang(lang) ? lang : "en"];
