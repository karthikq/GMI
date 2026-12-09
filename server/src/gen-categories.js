// Regenerates ./categories.js from the canonical tree in
// ../news/src/lib/data.ts so the API and the app can never drift.
//
//   node src/gen-categories.js
//
// data.ts is plain data plus one exported type; we strip the type syntax,
// evaluate the literals, and write the tree back as the same JSON shape the
// file has always carried.

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const sourcePath = path.resolve(here, "../../news/src/lib/data.ts");
const outPath = path.join(here, "categories.js");

const source = await readFile(sourcePath, "utf8");

// Remove the `export type SubsectionSeed = {...};` block and the
// `Record<string, SubsectionSeed[]>` annotation — the only TypeScript the
// file contains.
const js = source
  .replace(/export type SubsectionSeed = \{[\s\S]*?\};\n/, "")
  .replace(/export const subsections:\s*Record<string, SubsectionSeed\[\]>/, "export const subsections");

const mod = await import(
  `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`
);
const { sections, subsections } = mod;

if (!Array.isArray(sections) || !sections.length) {
  throw new Error("data.ts did not yield a section list — aborting without writing.");
}

const header =
  "// Canonical section/subsection tree — generated from news/src/lib/data.ts.\n" +
  "// Keep in sync when the editorial desk list changes.\n\n";

const body =
  header +
  `export const sections = ${JSON.stringify(sections, null, 2)};\n\n` +
  `export const subsections = ${JSON.stringify(subsections, null, 2)};\n`;

await writeFile(outPath, body);
const count = Object.values(subsections).reduce((sum, list) => sum + list.length, 0);
console.log(`categories.js regenerated: ${sections.length} sections, ${count} subsections.`);
