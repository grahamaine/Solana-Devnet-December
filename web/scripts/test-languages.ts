// Checks the Luganda and Swahili text against the pages. Needs nothing running: npm run test:languages
// Fails when an amount or name would go missing, or when a translation no longer matches any English on the site.
// Text with no translation yet is only listed, because the site shows the English instead.
import { readFileSync, readdirSync } from "node:fs";
import ts from "typescript";
import { lg } from "../src/i18n/lg";
import { sw } from "../src/i18n/sw";
import { CHECK_FIRST } from "../src/i18n/check-first";
import { makeText } from "../src/i18n/text";

const files = readdirSync("src", { recursive: true, encoding: "utf8" }).map((f) => `src/${f.replaceAll("\\", "/")}`)
  .filter((f) => /\.tsx?$/.test(f) && !/^src\/(i18n|generated|idl)\//.test(f));

/** Every string in the code, and the ones that are certainly shown to people. Server messages have their values as {*}. */
const all = new Set<string>();
const shown = new Map<string, string>();
const unfilled: string[] = [];
const textOf = (n: ts.Node): string | null =>
  ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) ? n.text
  : ts.isTemplateExpression(n) ? n.head.text + n.templateSpans.map((s) => `{*}${s.literal.text}`).join("") : null;
for (const file of files) {
  const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const show = (n: ts.Node): void => {
    if (ts.isConditionalExpression(n)) { show(n.whenTrue); show(n.whenFalse); return; }
    const s = textOf(n);
    if (s && /[a-z]{2}/i.test(s.replaceAll("{*}", ""))) shown.set(s, file);
  };
  (function walk(n: ts.Node) {
    const s = textOf(n);
    if (s) all.add(s);
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && ["t", "rich"].includes(n.expression.text) && n.arguments[0]) {
      show(n.arguments[0]);
      // Every {name} in the sentence must be given a value, or people would see the braces.
      const values = n.arguments[n.arguments.length - 1];
      const given = values && ts.isObjectLiteralExpression(values) ? values.properties.map((p) => p.name?.getText()) : [];
      const says = ts.isStringLiteral(n.arguments[0]) ? n.arguments[0].text : "";
      for (const [, name] of says.matchAll(/\{(\w+)\}/g)) if (!given.includes(name)) unfilled.push(`${file}: "${says}" is never given {${name}}`);
    }
    if (ts.isPropertyAssignment(n) && ["message", "problem"].includes(n.name.getText()) && !file.includes("x402")) show(n.initializer);
    if (ts.isPropertyAssignment(n) && ["label", "short"].includes(n.name.getText()) && file.endsWith("Shell.tsx")) show(n.initializer); // the menu
    ts.forEachChild(n, walk);
  })(sf);
}
const wild = (s: string) => s.replace(/\{[\w*]+\}/g, "{*}");
const bare = (s: string) => wild(s).replace(/\.$/, "");
const marks = (s: string) => [...s.matchAll(/\{\w+\}|<\/?\w+>/g)].map((m) => m[0]).sort().join(" ");

let bad = 0;
const fail = (m: string) => { bad++; console.error(`✗ ${m}`); };
unfilled.forEach(fail);
const known = new Set([...all].map(bare));
for (const [name, pack] of Object.entries({ Luganda: lg, Swahili: sw })) {
  const have = new Set(Object.keys(pack).map(bare));
  for (const [en, own] of Object.entries(pack)) {
    if (!known.has(bare(en))) fail(`${name}: nothing on the site says "${en}" any more. Update or remove it.`);
    if (marks(en) !== marks(own)) fail(`${name}: "${en}" needs ${marks(en) || "no marks"}, but its translation has ${marks(own) || "none"}.`);
    if (!own.trim()) fail(`${name}: "${en}" is empty.`);
  }
  for (const en of CHECK_FIRST) if (!Object.hasOwn(pack, en)) fail(`${name}: "${en}" is on the check-first list but has no translation.`);
  const missing = [...shown].filter(([s]) => !have.has(bare(s)) && s !== "Bad request");
  console.log(`${name}: ${Object.keys(pack).length} translated, ${missing.length} still in English`);
  for (const [s, file] of missing) console.log(`  - ${s}  (${file})`);
}

// Answers from the server arrive as finished English.
const say = makeText("sw", { "Add at least one person": "A", "From {low} to {high}.": "Kati ya {low} na {high}.", "Hi <b>{name}</b>": "Hujambo <b>{name}</b>" });
const same = (got: unknown, want: string) => { if (got !== want) fail(`expected "${want}", got "${got}"`); };
same(say.tr("Add at least one person."), "A.");
same(say.tr("From UGX 1,000 to UGX 5.000."), "Kati ya UGX 1,000 na UGX 5.000.");
same(say.tr("Never translated"), "Never translated");
same(say.t("From {low} to {high}.", { low: "{high}", high: "$&" }), "Kati ya {high} na $&.");

if (bad) { console.error(`${bad} problem(s)`); process.exit(1); }
console.log("✓ languages");
