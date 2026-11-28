/**
 * The interface is English-only (no test runner):
 *   node --experimental-strip-types --no-warnings --import ./scripts/register-ts.mjs scripts/check-i18n.mts
 * Fails when Cyrillic appears in the frontend sources or when a dictionary key has no text.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { en } from "@/lib/i18n/en";

const ROOT = new URL("..", import.meta.url).pathname.replace(/^\/(\w:)/, "$1");
const CYRILLIC = new RegExp(`[${String.fromCharCode(0x400)}-${String.fromCharCode(0x4ff)}]`);
const problems: string[] = [];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(ts|tsx|mts|mjs|js|css)$/.test(name) ? [path] : [];
  });
}

for (const path of [...files(join(ROOT, "src")), ...files(join(ROOT, "scripts"))]) {
  readFileSync(path, "utf8")
    .split("\n")
    .forEach((line, i) => {
      if (CYRILLIC.test(line)) problems.push(`Cyrillic in the interface sources: ${relative(ROOT, path)}:${i + 1}: ${line.trim()}`);
    });
}

type Tree = { readonly [key: string]: string | Tree };

function leaves(tree: Tree, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    if (typeof value === "string") out.set(prefix + key, value);
    else for (const [k, v] of leaves(value, `${prefix}${key}.`)) out.set(k, v);
  }
  return out;
}

const english = leaves(en as Tree);
for (const [key, text] of english) if (!text.trim()) problems.push(`Empty text for ${key}`);

if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\ncheck:i18n failed: ${problems.length} problem(s)`);
  process.exit(1);
}
console.log(`ok  ${english.size} English keys; no Cyrillic in the interface sources`);
