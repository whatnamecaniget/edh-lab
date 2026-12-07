import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./publish-status.sh", import.meta.url));
const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: "utf8", ...opts });
const posix = (p) => p.replace(/\\/g, "/");

function setup() {
  const root = mkdtempSync(join(tmpdir(), "pub-"));
  const bare = join(root, "remote.git");
  sh("git", ["init", "-q", "--bare", "-b", "ci-status", bare]);
  const out = join(root, "out");
  mkdirSync(join(out, "screens"), { recursive: true });
  writeFileSync(join(out, "latest.json"), '{"v":2}');
  writeFileSync(join(out, "screens", "a.png"), "x");
  return { root, bare, out };
}

const publish = (out, bare) =>
  sh("bash", [posix(script)], {
    env: {
      ...process.env,
      CI_OUT_DIR: posix(out),
      CI_STATUS_REMOTE: posix(bare),
      GH_TOKEN: "t",
      GITHUB_REPOSITORY: "o/r",
      GITHUB_SHA: "abc",
    },
  });

function show(root, bare, file) {
  const c = join(root, `clone-${Math.random().toString(36).slice(2)}`);
  sh("git", ["clone", "-q", "--branch", "ci-status", posix(bare), c]);
  return existsSync(join(c, file)) ? readFileSync(join(c, file), "utf8") : null;
}

test("first publish works with no ci-status branch", () => {
  const { root, bare, out } = setup();
  publish(out, bare);
  assert.equal(show(root, bare, "latest.json"), '{"v":2}');
  assert.equal(show(root, bare, "audit.json"), null);
});

test("republish keeps audit.json already on ci-status", () => {
  const { root, bare, out } = setup();
  // Seed the branch with an audit.json, as audit-weekly.yml would.
  const seed = join(root, "seed");
  sh("git", ["init", "-q", "-b", "ci-status", seed]);
  writeFileSync(join(seed, "audit.json"), '{"audit":1}');
  writeFileSync(join(seed, "latest.json"), '{"v":1}');
  sh("git", ["-C", seed, "add", "-A"]);
  sh("git", ["-C", seed, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "seed"]);
  sh("git", ["-C", seed, "push", "-q", posix(bare), "ci-status"]);
  publish(out, bare);
  assert.equal(show(root, bare, "audit.json"), '{"audit":1}');
  assert.equal(show(root, bare, "latest.json"), '{"v":2}');
  assert.equal(show(root, bare, "screens/a.png"), "x");
});
