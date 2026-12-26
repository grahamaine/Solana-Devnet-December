// The English text is the key, so pages stay readable and nothing breaks when a translation is missing.
import { Fragment, type ReactNode } from "react";
import { type Lang, LANGUAGES } from "./languages";

export type Pack = Record<string, string>;
type Vars = Record<string, string | number>;
type Tags = Record<string, (children: ReactNode) => ReactNode>;

const fill = (text: string, vars?: Vars) => (vars ? text.replace(/\{(\w+)\}/g, (all, k) => String(vars[k] ?? all)) : text);

export function makeText(lang: Lang, pack: Pack) {
  const find = (en: string) => (Object.hasOwn(pack, en) ? pack[en] : en);
  /** t("Pay {amount}", { amount }) */
  const t = (en: string, vars?: Vars) => fill(find(en), vars);

  /** The same, with <b>marked</b> parts turned into elements. Marks are read before names are filled in, so a name can't add one. */
  const rich = (en: string, tags: Tags, vars?: Vars): ReactNode =>
    find(en).split(/(<(\w+)>.*?<\/\2>)/g).map((part, i, all) => {
      if (i % 3 === 2) return null; // the tag's name, captured by the split
      const m = i % 3 === 1 ? /^<(\w+)>(.*)<\/\1>$/.exec(part) : null;
      return <Fragment key={i}>{m && tags[m[1]] ? tags[m[1]](fill(m[2], vars)) : fill(part, vars)}</Fragment>;
    });

  /** For a finished English sentence, such as an answer from our server: finds the entry it was made from. */
  let shapes: [RegExp, string[], string][] | null = null;
  const tr = (en: string): string => {
    if (lang === "en") return en;
    if (Object.hasOwn(pack, en)) return pack[en];
    const bare = en.replace(/\.$/, "");
    if (bare !== en && Object.hasOwn(pack, bare)) return `${pack[bare]}.`;
    shapes ??= Object.keys(pack).filter((k) => k.includes("{") && !k.includes("<")).sort((a, b) => b.length - a.length).map((k) => {
      const names: string[] = [];
      const source = k.split(/(\{\w+\})/).map((p) => {
        if (/^\{\w+\}$/.test(p)) { names.push(p.slice(1, -1)); return "(.+?)"; }
        return p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      }).join("");
      return [new RegExp(`^${source}$`), names, k];
    });
    for (const text of bare === en ? [en] : [en, bare])
      for (const [shape, names, key] of shapes) {
        const m = shape.exec(text);
        if (m) return fill(pack[key], Object.fromEntries(names.map((n, i) => [n, m[i + 1]]))) + (text === en ? "" : ".");
      }
    return en;
  };

  const when = (seconds: number) => new Date(seconds * 1000).toLocaleString(LANGUAGES[lang].locale, { dateStyle: "medium", timeStyle: "short" });
  return { lang, t, rich, tr, when };
}
export type Text = ReturnType<typeof makeText>;
