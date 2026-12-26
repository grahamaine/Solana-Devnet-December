// Turns the Anchor IDLs into typed Solana Kit clients (Codama). Run: npm run generate
import { readFileSync } from "node:fs";
import { createFromRoot } from "codama";
import { rootNodeFromAnchor } from "@codama/nodes-from-anchor";
import { renderVisitor } from "@codama/renderers-js";

for (const name of ["credits", "pay_receivers", "savings_group"]) {
  const idl = JSON.parse(readFileSync(new URL(`../src/idl/${name}.json`, import.meta.url), "utf8"));
  const codama = createFromRoot(rootNodeFromAnchor(idl));
  await codama.accept(renderVisitor(`src/generated/${name}`, { generatedFolder: ".", syncPackageJson: false }));
  console.log("generated", name);
}
