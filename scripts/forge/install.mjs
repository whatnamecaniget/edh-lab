// Installs the pinned Forge release (packages/forge-runner/forge-version.json) into <dir>.
// Usage: node scripts/forge/install.mjs <dir> [--keep-archive]
// Downloads the official release archive (.tar.bz2) unless <dir> already holds one with the pinned sha256,
// verifies the sha256, extracts it into <dir> (bsdtar on Windows, tar -xjf elsewhere), writes
// forge.profile.properties so Forge keeps its user data inside <dir>, and checks the desktop jar exists.
// Idempotent: if <dir>/.forge-version already names the pinned version and the jar exists, it does nothing.
// The archive is deleted after extraction unless --keep-archive is given.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { rename, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { PROFILE_PROPERTIES } from "../../packages/forge-runner/src/forge.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const pin = JSON.parse(readFileSync(join(root, "packages/forge-runner/forge-version.json"), "utf8"));

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h") || !args.some((a) => !a.startsWith("--"))) {
  console.log(`Usage: node scripts/forge/install.mjs <dir> [--keep-archive]
Installs Forge ${pin.version} (${pin.asset}, sha256 ${pin.sha256.slice(0, 12)}...) into <dir>.`);
  process.exit(args.includes("--help") || args.includes("-h") ? 0 : 2);
}
const dir = resolve(args.find((a) => !a.startsWith("--")));
const keepArchive = args.includes("--keep-archive");
const jarPath = join(dir, pin.jar);
const marker = join(dir, ".forge-version");

if (existsSync(jarPath) && existsSync(marker) && readFileSync(marker, "utf8").trim() === pin.version) {
  console.log(`Forge ${pin.version} already installed in ${dir}`);
  process.exit(0);
}
mkdirSync(dir, { recursive: true });

const sha256 = async (file) => {
  const hash = createHash("sha256");
  await pipeline(createReadStream(file), hash);
  return hash.digest("hex");
};

const archive = join(dir, pin.asset);
if (existsSync(archive) && (await sha256(archive)) === pin.sha256) {
  console.log(`Using the archive already in ${dir}`);
} else {
  console.log(`Downloading ${pin.url}`);
  const t0 = Date.now();
  const res = await fetch(pin.url, {
    redirect: "follow",
    headers: { "User-Agent": "edh-lab-forge-install" },
  });
  if (!res.ok || !res.body) {
    console.error(`download failed: HTTP ${res.status}`);
    process.exit(1);
  }
  const part = `${archive}.part`;
  await pipeline(Readable.fromWeb(res.body), createWriteStream(part));
  const got = await sha256(part);
  if (got !== pin.sha256) {
    rmSync(part, { force: true });
    console.error(`sha256 mismatch: expected ${pin.sha256}, got ${got}`);
    process.exit(1);
  }
  await rename(part, archive);
  console.log(`Downloaded in ${((Date.now() - t0) / 1000).toFixed(1)} s, sha256 ok`);
}

// GNU tar (Git Bash) reads "D:/..." as a remote host and needs an external bzip2; Windows' bsdtar does not.
const tar =
  process.platform === "win32" ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";
const t1 = Date.now();
const x = spawnSync(tar, ["-xjf", archive, "-C", dir], { stdio: "inherit" });
if (x.status !== 0) {
  console.error(`extract failed (${tar} exit ${x.status ?? x.error?.message})`);
  process.exit(1);
}
console.log(`Extracted in ${((Date.now() - t1) / 1000).toFixed(1)} s`);
if (!existsSync(jarPath)) {
  console.error(`expected jar not found after extract: ${jarPath}`);
  process.exit(1);
}
await writeFile(join(dir, "forge.profile.properties"), PROFILE_PROPERTIES);
await writeFile(marker, `${pin.version}\n`);
if (!keepArchive) rmSync(archive, { force: true });
console.log(`Forge ${pin.version} installed: ${jarPath}`);
