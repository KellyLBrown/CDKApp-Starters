#!/usr/bin/env node
/**
 * Regenerates index.json by reading every starters/*/cdkapp.json file.
 * Run after adding or modifying a starter:
 *   node scripts/build-index.js
 */

import { readdirSync, readFileSync, writeFileSync, statSync } from "fs";
import { join, resolve } from "path";
import { fileURLToPath } from "url";

const root = resolve(fileURLToPath(import.meta.url), "../..");
const startersDir = join(root, "starters");
const outputPath = join(root, "index.json");

const dirs = readdirSync(startersDir).filter((name) => {
  const p = join(startersDir, name);
  return statSync(p).isDirectory();
});

const starters = [];

for (const dir of dirs) {
  const metaPath = join(startersDir, dir, "cdkapp.json");
  try {
    const raw = readFileSync(metaPath, "utf8");
    const meta = JSON.parse(raw);
    starters.push(meta);
  } catch {
    console.warn(`  ⚠ Skipping "${dir}" — missing or invalid cdkapp.json`);
  }
}

const output = {
  updatedAt: new Date().toISOString(),
  starters,
};

writeFileSync(outputPath, JSON.stringify(output, null, 2) + "\n");
console.log(`✔ index.json updated with ${starters.length} starters`);
