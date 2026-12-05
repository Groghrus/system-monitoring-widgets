// Сборка страниц рендерера: esbuild бандлит TS каждой страницы в IIFE,
// затем html/css копируются в dist/renderer.
import { build } from "esbuild";
import { cpSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const pages = ["system", "network", "disks"];

for (const page of pages) {
  await build({
    entryPoints: [join("src", "renderer", page, `${page}.ts`)],
    bundle: true,
    format: "iife",
    target: "es2022",
    outfile: join("dist", "renderer", page, `${page}.js`),
    sourcemap: false,
    logLevel: "warning",
  });
  console.log(`built: dist/renderer/${page}/${page}.js`);
}

const src = join(root, "src", "renderer");
const dest = join(root, "dist", "renderer");
mkdirSync(dest, { recursive: true });
cpSync(src, dest, { recursive: true, filter: (p) => !p.endsWith(".ts") });
console.log("renderer assets copied");
