import { cp, mkdir, readdir, rm, stat } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("../", import.meta.url)));
const distDir = join(root, "dist");
const allowlistedFiles = ["analytics-transport.js", "index.html", "privacy.html", "robots.txt", "sitemap.xml"];
const allowlistedDirs = ["assets"];
const forbiddenNames = new Set(["PRIVACY-NOTICE-DRAFT.md", "README.md", "tests", "references", "scripts", "vercel.json"]);

async function listFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  const files = [];
  for (const entry of entries) {
    if (forbiddenNames.has(entry.name)) {
      throw new Error(`Forbidden entry found in dist: ${entry.name}`);
    }
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...await listFiles(full));
    } else if (entry.isFile()) {
      files.push(relative(distDir, full).replace(/\\/g, "/"));
    }
  }
  return files;
}

await rm(distDir, { recursive: true, force: true });
await mkdir(distDir, { recursive: true });

for (const name of allowlistedFiles) {
  await cp(join(root, name), join(distDir, name));
}
for (const dir of allowlistedDirs) {
  await cp(join(root, dir), join(distDir, dir), { recursive: true });
}

const workerInfo = await stat(join(distDir, "analytics-transport.js"));
if (!workerInfo.isFile()) {
  throw new Error("Root analytics-transport.js missing from dist");
}

const distFiles = await listFiles(distDir);
for (const required of allowlistedFiles) {
  if (!distFiles.includes(required)) {
    throw new Error(`Required production file missing from dist: ${required}`);
  }
}

console.log(`Built deterministic dist/ with ${distFiles.length} allowlisted files.`);
