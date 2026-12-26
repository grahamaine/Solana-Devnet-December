# Languages and low data

The site is in English, Luganda and Swahili. People choose with the globe at the top of every page, and the choice is remembered on that device.

**The Luganda and Swahili were drafted by Claude, an AI, and no native speaker has checked them yet.** Luganda is the less certain of the two. Until they are checked:

- A line at the bottom of every page says the translation is new and how to go back to English.
- The final approval buttons for bills, worker lists, sending and savings groups, and the main money warnings, show the English under the translation (`InEnglish`).
- [`check-first.ts`](../web/src/i18n/check-first.ts) lists the sentences where a wrong word could cost someone money. Check those first.

The "How it works" and "For crypto users" pages are in English only. So are pop-ups from Privy and from wallets.

## Changing or adding text

The English sentence is the key, so pages read normally:

```tsx
const { t, rich, tr } = useText();                         // pages in the browser; textFor(lang) on the server
t("Pay {amount}", { amount })                              // plain text
rich("You have <b>{dollars}</b>", { b: (c) => <strong>{c}</strong> }, { dollars })
tr(problem.message)                                        // a finished sentence, such as an answer from the server
```

1. Correct a translation in [`lg.ts`](../web/src/i18n/lg.ts) or [`sw.ts`](../web/src/i18n/sw.ts), on the right-hand side. Keep `{names}` and `<b>marks</b>`.
2. If you change an English sentence on a page, change it in both files too.
3. Run `npm run test:languages` in `web/`. It fails when an amount or name would go missing, or when a translation no longer matches any English. Text with no translation is listed, and shows in English.

Once a native speaker has checked a language, remove the line in `Shell.tsx` and the `InEnglish` lines.

## How the right language is served

Every page is built once per language, under `/en`, `/lg` and `/sw`. The `lang` cookie picks the copy, using the rewrites in [`next.config.mjs`](../web/next.config.mjs), so the address people see and share never changes. Someone who opens a shared link sees their own language, not the sender's. Each language is a separate download of about 19 KB.

New pages go in `web/src/app/[lang]/`.

## Low data

First visit to the home page on a phone, compressed, measured on 26 December 2026 on a local copy of the site:

| | Before | Now | With "Use less data" |
|---|---|---|---|
| Total | 842 KB | 444 KB | 240 KB |

Luganda and Swahili add about 19 KB. "Before" is the site just before this change, without savings groups or the Pay tab.

- **For everyone:** the email sign-in code (382 KB) now loads when someone taps the email box, or at once for someone who signed in by email before. The logo is smaller.
- **"Use less data"**, at the bottom of every page, also leaves out the background art, the special fonts, the glow and the early loading of other pages. It turns itself on when the phone is set to save data or the signal is very weak, unless the person has chosen otherwise.

Signing in by email still needs its 382 KB the first time. After that the browser keeps it.
